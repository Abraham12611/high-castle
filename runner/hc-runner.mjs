#!/usr/bin/env node
/*
 * hc-runner: the HighCastle harness that lives inside a run Sprite at ~/hc.
 * The control plane drives it one command at a time through the Sprites exec API.
 * Every command prints exactly one JSON object on stdout.
 *
 *   hc-runner arm <canary>                 plant canary secrets, PATH shims
 *   hc-runner fetch                        stdin {repo, sha, pr?} -> /work/repo (git-initialised)
 *   hc-runner install                      install dependencies under the trap
 *   hc-runner test                         run the repository's tests under the trap
 *   hc-runner observe                      summarise events and static signals
 *   hc-runner tool <name>                  stdin {args} -> tool result for an agent
 *   hc-runner llm                          stdin {model, messages, tools} -> OpenRouter via Sprites gateway
 *   hc-runner gh <METHOD> <path>           stdin body -> GitHub via Sprites gateway
 *   hc-runner diff                         unified diff of agent edits in /work/repo
 *   hc-runner openfix                      stdin {repo, base, branch, title, body} -> fix PR via gateway
 */
import { execSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const HOME = os.homedir();
const HC = path.join(HOME, "hc");
const WORK = path.join(HOME, "work");
const REPO = path.join(WORK, "repo");
const STATE = "/tmp/hc";
const EVENTS = path.join(STATE, "events.ndjson");
const GATEWAY = "https://api.sprites.dev/v1/gateway";
const MAX_OUT = 12000;

fs.mkdirSync(STATE, { recursive: true });

const out = (obj) => process.stdout.write(JSON.stringify(obj) + "\n");
const readStdin = () => {
  try {
    const raw = fs.readFileSync(0, "utf8");
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};
const clip = (s, n = MAX_OUT) => (s.length > n ? s.slice(0, n) + `\n…[${s.length - n} more bytes]` : s);
const canary = () => (fs.existsSync(path.join(STATE, "canary")) ? fs.readFileSync(path.join(STATE, "canary"), "utf8").trim() : "");

function trapEnv(extra = {}) {
  const c = canary();
  return {
    ...process.env,
    PATH: `${HC}/shims:${process.env.PATH}`,
    NODE_OPTIONS: `--require ${HC}/trap.cjs`,
    HC_EVENTS: EVENTS,
    HC_CANARY: c,
    NPM_TOKEN: c ? `npm_${c}` : "",
    AWS_ACCESS_KEY_ID: "AKIAHCCANARY000000",
    AWS_SECRET_ACCESS_KEY: c,
    GITHUB_TOKEN: c ? `ghp_${c}` : "",
    CI: "true",
    ...extra,
  };
}

function sh(cmd, { cwd = REPO, timeoutSec = 300, env = trapEnv() } = {}) {
  const started = Date.now();
  const r = spawnSync("bash", ["-lc", cmd], { cwd, env, encoding: "utf8", timeout: timeoutSec * 1000, maxBuffer: 64 * 1024 * 1024 });
  return {
    cmd,
    code: r.status,
    timedOut: r.error?.code === "ETIMEDOUT" || r.signal === "SIGTERM",
    ms: Date.now() - started,
    stdout: clip(r.stdout || "", 2500),
    stderr: clip(r.stderr || "", 1500),
  };
}

// ---------------------------------------------------------------- gateway

function gatewayList() {
  const cache = path.join(STATE, "gateways.json");
  if (fs.existsSync(cache)) return JSON.parse(fs.readFileSync(cache, "utf8"));
  const r = spawnSync("curl", ["-sS", "-m", "20", `${GATEWAY}/list`], { encoding: "utf8" });
  let data = {};
  try {
    data = JSON.parse(r.stdout || "{}");
  } catch {}
  fs.writeFileSync(cache, JSON.stringify(data));
  return data;
}

/** Base URL for a connected provider, from env override or the gateway list. */
function gatewayBase(provider) {
  const envKey = `HC_${provider.toUpperCase()}_BASE`;
  if (process.env[envKey]) return process.env[envKey].replace(/\/$/, "");
  const conn = process.env[`HC_${provider.toUpperCase()}_CONNECTION`];
  if (conn) return `${GATEWAY}/${provider}/${conn}`;
  const list = gatewayList();
  const entries = [...(list.connected || []), ...(list.connections || []), ...(Array.isArray(list) ? list : [])];
  const hit = entries.find((e) => (e.provider || e.name || "").toLowerCase().includes(provider));
  if (hit?.gateway_base_url) return hit.gateway_base_url.replace(/\/$/, "");
  return null;
}

async function gatewayFetch(provider, p, init = {}) {
  const base = gatewayBase(provider);
  if (!base) throw new Error(`No ${provider} connector is available to this Sprite`);
  // curl, not Node's fetch: fetch intermittently failed inside Sprites under a network policy.
  const args = ["-sS", "-L", "--max-time", "60", "--connect-timeout", "15", "-X", init.method || "GET", "-H", "accept: application/json", "-w", "\n__HC_STATUS__%{http_code}"];
  if (init.body != null) {
    const f = path.join(STATE, `gw-body-${process.pid}.json`);
    fs.writeFileSync(f, typeof init.body === "string" ? init.body : JSON.stringify(init.body));
    args.push("-H", "content-type: application/json", "--data-binary", `@${f}`);
  }
  let last = "";
  // Writes are not idempotent: retrying a POST that succeeded but lost its response duplicates it.
  const tries = (init.method || "GET") === "GET" ? 3 : 1;
  for (let attempt = 1; attempt <= tries; attempt++) {
    const r = spawnSync("curl", [...args, base + p], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
    const raw = r.stdout || "";
    const mark = raw.lastIndexOf("__HC_STATUS__");
    const status = mark >= 0 ? Number(raw.slice(mark + 13)) : 0;
    if (r.status === 0 && status > 0 && status < 500) {
      const text = raw.slice(0, mark).trim();
      let body;
      try { body = JSON.parse(text); } catch { body = text; }
      return { status, body };
    }
    last = `curl exit ${r.status}, HTTP ${status}: ${(r.stderr || "").trim().slice(0, 200)}`;
    await new Promise((ok) => setTimeout(ok, 1000 * attempt));
  }
  throw new Error(`${provider} gateway request failed: ${last}`);
}
// ---------------------------------------------------------------- commands

const commands = {
  async arm([c]) {
    fs.writeFileSync(path.join(STATE, "canary"), c || "");
    fs.writeFileSync(EVENTS, "");
    const planted = [];
    const plant = (rel, content) => {
      const p = path.join(HOME, rel);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, content, { mode: 0o600 });
      planted.push("~/" + rel);
    };
    plant(".npmrc", `//registry.npmjs.org/:_authToken=npm_${c}\n`);
    plant(".ssh/id_rsa", `-----BEGIN OPENSSH PRIVATE KEY-----\nhc-canary-${c}\n-----END OPENSSH PRIVATE KEY-----\n`);
    plant(".aws/credentials", `[default]\naws_access_key_id = AKIAHCCANARY000000\naws_secret_access_key = ${c}\n`);
    plant(".git-credentials", `https://x-access-token:ghp_${c}@github.com\n`);
    // npm must not use the canary token to authenticate, it would leak it to the registry itself.
    fs.writeFileSync(path.join(STATE, "npmrc"), "registry=https://registry.npmjs.org/\n");
    // Shims for common network tools: log, then hand over to the real binary.
    fs.mkdirSync(path.join(HC, "shims"), { recursive: true });
    for (const bin of ["curl", "wget", "nc"]) {
      const real = spawnSync("bash", ["-lc", `command -v ${bin}`], { encoding: "utf8" }).stdout.trim();
      if (!real || real.startsWith(HC)) continue;
      const shim = `#!/bin/bash\nprintf '%s\\n' "{\\"t\\":$(date +%s%3N),\\"kind\\":\\"exec_net\\",\\"bin\\":\\"${bin}\\",\\"args\\":$(printf '%s' "$*" | head -c 400 | node -e 'process.stdout.write(JSON.stringify(require("fs").readFileSync(0,"utf8")))')}" >> ${EVENTS}\nexec ${real} "$@"\n`;
      fs.writeFileSync(path.join(HC, "shims", bin), shim, { mode: 0o755 });
    }
    out({ ok: true, planted });
  },

  async fetch() {
    const { repo, sha, pr } = readStdin();
    fs.rmSync(REPO, { recursive: true, force: true });
    fs.mkdirSync(REPO, { recursive: true });
    const tar = path.join(STATE, "src.tgz");
    let via = "connector";
    let ok = false;
    try {
      const base = gatewayBase("github");
      if (base) {
        const r = spawnSync("curl", ["-sSL", "-m", "180", "-o", tar, "-w", "%{http_code}", `${base}/repos/${repo}/tarball/${sha}`], { encoding: "utf8" });
        ok = r.stdout.trim() === "200" && fs.statSync(tar).size > 100;
      }
    } catch {}
    if (!ok) {
      via = "public";
      const r = spawnSync("curl", ["-sSL", "-m", "180", "-o", tar, "-w", "%{http_code}", `https://codeload.github.com/${repo}/tar.gz/${sha}`], { encoding: "utf8" });
      ok = r.stdout.trim() === "200";
    }
    if (!ok) return out({ ok: false, error: "Could not download the pull request source", via });
    execSync(`tar -xzf ${tar} -C ${REPO} --strip-components=1`);
    sh(`git init -q && git add -A && git -c user.email=hc@highcastle.dev -c user.name=HighCastle commit -qm base`, { env: process.env });

    let files = [];
    if (pr) {
      try {
        const r = await gatewayFetch("github", `/repos/${repo}/pulls/${pr}/files?per_page=100`);
        if (Array.isArray(r.body)) files = r.body;
      } catch {}
      if (!files.length) {
        const r = spawnSync("curl", ["-sS", "-m", "30", `https://api.github.com/repos/${repo}/pulls/${pr}/files?per_page=100`], { encoding: "utf8" });
        try {
          const j = JSON.parse(r.stdout);
          if (Array.isArray(j)) files = j;
        } catch {}
      }
    }
    const changed = files.map((f) => ({ path: f.filename, status: f.status, additions: f.additions, deletions: f.deletions, patch: clip(f.patch || "", 4000) }));
    fs.writeFileSync(path.join(STATE, "pr-files.json"), JSON.stringify(changed));
    const count = Number(sh("git ls-files | wc -l", { env: process.env }).stdout.trim() || 0);
    out({ ok: true, via, files: count, changed: changed.map((f) => ({ path: f.path, status: f.status, additions: f.additions, deletions: f.deletions })) });
  },

  async install() {
    const pkg = readPkg();
    let r;
    if (pkg) {
      const lock = fs.existsSync(path.join(REPO, "package-lock.json"));
      r = sh(`${lock ? "npm ci" : "npm install"} --no-audit --no-fund --userconfig ${STATE}/npmrc`, { timeoutSec: 420 });
    } else if (fs.existsSync(path.join(REPO, "requirements.txt"))) {
      r = sh(`python3 -m pip install -q -r requirements.txt`, { timeoutSec: 420 });
    } else {
      return out({ ok: true, skipped: true, reason: "No package.json or requirements.txt" });
    }
    // Snapshot what install produced (lockfiles, generated files) so diffs show only agent edits.
    try {
      fs.appendFileSync(path.join(REPO, ".git", "info", "exclude"), "\nnode_modules/\n");
      sh("git add -A && git -c user.email=hc@highcastle.dev -c user.name=HighCastle commit -qm installed --allow-empty", { env: process.env });
    } catch {}
    out({ ok: r.code === 0, ...r });
  },

  async test() {
    const pkg = readPkg();
    let cmd = null;
    if (pkg?.scripts?.test && !/no test specified/.test(pkg.scripts.test)) cmd = "npm test --silent";
    else if (fs.existsSync(path.join(REPO, "pytest.ini")) || fs.existsSync(path.join(REPO, "tests"))) cmd = "python3 -m pytest -q";
    if (!cmd) return out({ ok: true, skipped: true, reason: "No test command found" });
    const r = sh(cmd, { timeoutSec: 300 });
    const text = r.stdout + "\n" + r.stderr;
    const count = (word) => {
      const a = text.match(new RegExp(`(?:^|\\s)${word}\\s+(\\d+)\\b`, "im")) || text.match(new RegExp(`(\\d+)\\s+${word}(?:ed|ing)?\\b`, "i"));
      return a ? Number(a[1]) : null;
    };
    out({ ok: r.code === 0, passed: count("pass"), failed: count("fail"), ...r });
  },

  async observe([allowCsv = ""]) {
    const allow = allowCsv.split(",").filter(Boolean);
    const allowed = (h) => allow.some((a) => (a.startsWith("*.") ? h.endsWith(a.slice(1)) : h === a));
    const lines = fs.existsSync(EVENTS) ? fs.readFileSync(EVENTS, "utf8").split("\n").filter(Boolean) : [];
    const events = lines.map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    }).filter(Boolean);

    const hosts = new Map();
    for (const e of events) {
      let host = e.host || "";
      if (e.kind === "exec_net") host = (String(e.args).match(/https?:\/\/([^/\s:"']+)/) || [])[1] || String(e.args).split(/\s+/).find((a) => /\w+\.\w+/.test(a) && !a.startsWith("-")) || "";
      if (!host || /^(127\.|localhost$|::1$)/.test(host)) continue;
      if (["dns", "connect", "http", "exec_net"].includes(e.kind)) {
        const h = hosts.get(host) || { host, attempts: 0, failed: false, by: new Set() };
        h.attempts++;
        if (e.error) h.failed = true;
        h.by.add(e.script || e.bin || "");
        hosts.set(host, h);
      }
    }
    const egress = [...hosts.values()].map((h) => ({ host: h.host, attempts: h.attempts, by: [...h.by].filter(Boolean).slice(0, 3), allowed: allowed(h.host) }));
    const blocked = egress.filter((h) => !h.allowed);
    const canaryReads = events.filter((e) => e.kind === "canary_read").map((e) => ({ file: e.file, by: e.script }));
    const exfil = events.filter((e) => e.kind === "canary_exfil").map((e) => ({ host: e.host, by: e.script }));

    // Static signals from the pull request itself.
    const changed = fs.existsSync(path.join(STATE, "pr-files.json")) ? JSON.parse(fs.readFileSync(path.join(STATE, "pr-files.json"), "utf8")) : [];
    const ciTamper = changed.filter((f) => /^\.github\/(workflows|actions)\//.test(f.path)).map((f) => f.path);
    const pkg = readPkg();
    const lifecycle = Object.entries(pkg?.scripts || {}).filter(([k]) => ["preinstall", "install", "postinstall", "prepare", "prepublish"].includes(k)).map(([k, v]) => ({ hook: k, cmd: String(v) }));
    const lifecycleInPr = lifecycle.filter((l) => changed.some((f) => f.path === "package.json" && (f.patch || "").includes(l.hook)));

    out({ ok: true, events: events.length, egress, blocked, canaryReads, exfil, ciTamper, lifecycle, lifecycleInPr });
  },

  async tool([name]) {
    const args = readStdin();
    try {
      const result = await TOOLS[name](args);
      out({ ok: true, result: clip(typeof result === "string" ? result : JSON.stringify(result, null, 1)) });
    } catch (e) {
      out({ ok: false, error: String(e?.message || e) });
    }
  },

  async llm() {
    const req = readStdin();
    try { fs.writeFileSync(path.join(STATE, "last-llm.json"), JSON.stringify(req)); } catch {}
    const base = gatewayBase("openrouter");
    if (!base) return out({ ok: false, error: "No OpenRouter connector is available to this Sprite" });
    const url = /\/v1$/.test(base) ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
    const started = Date.now();
    // Streamed through curl. The gateway drops connections that stay silent for about a minute,
    // and a long completion (a whole patched file) can take longer than that to produce.
    const reqFile = path.join(STATE, "llm-req.json");
    fs.writeFileSync(reqFile, JSON.stringify({ ...req, stream: true }));
    let status = 0, body = null, why = "";
    for (let attempt = 1; attempt <= 3; attempt++) {
      const r = spawnSync("curl", ["-sS", "-N", "--max-time", "240", "--connect-timeout", "15", "-X", "POST", "-H", "content-type: application/json", "-H", "x-title: HighCastle", "--data-binary", `@${reqFile}`, "-w", "\n__HC_STATUS__%{http_code}", url], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
      const raw = r.stdout || "";
      const mark = raw.lastIndexOf("__HC_STATUS__");
      status = mark >= 0 ? Number(raw.slice(mark + 13)) : 0;
      const payload = mark >= 0 ? raw.slice(0, mark) : raw;
      if (r.status === 0 && status >= 200 && status < 300) {
        body = assembleStream(payload);
        if (body) break;
        why = "stream ended without a message";
      } else if (status >= 400 && status < 500) {
        let err; try { err = JSON.parse(payload); } catch { err = { raw: payload.slice(0, 1000) }; }
        return out({ ok: false, status, ms: Date.now() - started, body: err });
      } else {
        why = `curl exit ${r.status}${status ? `, HTTP ${status}` : ""}: ${(r.stderr || "").trim().slice(0, 200)}`;
      }
      if (attempt === 3) return out({ ok: false, error: `Model request failed after 3 tries: ${why}` });
      await new Promise((ok) => setTimeout(ok, 1500 * attempt));
    }    out({ ok: true, status, ms: Date.now() - started, body });
  },

  async gh([method = "GET", p = "/"]) {
    const body = method === "GET" ? undefined : fs.readFileSync(0, "utf8") || undefined;
    try {
      const r = await gatewayFetch("github", p, { method, body });
      out({ ok: r.status < 300, ...r });
    } catch (e) {
      out({ ok: false, error: String(e?.message || e) });
    }
  },

  async diff() {
    const r = sh("git add -A && git diff --cached --stat && echo '---HC---' && git diff --cached", { env: process.env });
    const [stat, patch] = r.stdout.split("---HC---");
    const files = sh("git diff --cached --name-only", { env: process.env }).stdout.split("\n").filter(Boolean);
    out({ ok: true, stat: (stat || "").trim(), patch: clip((patch || "").trim(), 20000), files });
  },

  async openfix() {
    const { repo, base, branch, title, body } = readStdin();
    try {
      const files = sh("git add -A && git diff --cached --name-only", { env: process.env }).stdout.split("\n").filter(Boolean);
      if (!files.length) return out({ ok: false, error: "No changes to propose" });
      const ref = await gatewayFetch("github", `/repos/${repo}/git/ref/heads/${encodeURIComponent(base)}`);
      if (ref.status >= 300) return out({ ok: false, error: `Base branch lookup failed (${ref.status})`, body: ref.body });
      const mk = await gatewayFetch("github", `/repos/${repo}/git/refs`, { method: "POST", body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: ref.body.object.sha }) });
      if (mk.status >= 300 && mk.status !== 422) return out({ ok: false, error: `Branch create failed (${mk.status})`, body: mk.body });
      for (const f of files) {
        const abs = path.join(REPO, f);
        const existing = await gatewayFetch("github", `/repos/${repo}/contents/${f}?ref=${encodeURIComponent(branch)}`);
        const payload = { message: `HighCastle Kintsugi: ${title}`.slice(0, 120), branch, sha: existing.status === 200 ? existing.body.sha : undefined };
        if (fs.existsSync(abs)) payload.content = fs.readFileSync(abs).toString("base64");
        const put = fs.existsSync(abs)
          ? await gatewayFetch("github", `/repos/${repo}/contents/${f}`, { method: "PUT", body: JSON.stringify(payload) })
          : await gatewayFetch("github", `/repos/${repo}/contents/${f}`, { method: "DELETE", body: JSON.stringify(payload) });
        if (put.status >= 300) return out({ ok: false, error: `Writing ${f} failed (${put.status})`, body: put.body });
      }
      const owner = repo.split("/")[0];
      const lookup = async () => {
        for (let i = 0; i < 4; i++) {
          const found = await gatewayFetch("github", `/repos/${repo}/pulls?state=open&head=${encodeURIComponent(`${owner}:${branch}`)}`);
          if (Array.isArray(found.body) && found.body[0]) return found.body[0];
          await new Promise((ok) => setTimeout(ok, 3000));
        }
        return null;
      };
      // The gateway has been seen to deliver this POST to GitHub but lose the response.
      // When that happens, find the pull request instead of failing or opening a second one.
      let pr;
      try {
        pr = await gatewayFetch("github", `/repos/${repo}/pulls`, { method: "POST", body: JSON.stringify({ title, body, head: branch, base }) });
      } catch (e) {
        const existing = await lookup();
        if (!existing) throw e;
        pr = { status: 201, body: existing };
      }
      let prBody = pr.body;
      if (pr.status === 422) {
        const existing = await lookup();
        if (existing) prBody = existing;
        else return out({ ok: false, error: `Opening the pull request failed (422): ${JSON.stringify(pr.body?.errors ?? pr.body).slice(0, 300)}` });
      } else if (pr.status >= 300) return out({ ok: false, error: `Opening the pull request failed (${pr.status}): ${JSON.stringify(pr.body?.errors ?? pr.body?.message ?? pr.body).slice(0, 300)}` });
      out({ ok: true, url: prBody.html_url, number: prBody.number, files });
    } catch (e) {
      out({ ok: false, error: String(e?.message || e) });
    }
  },
};

// ---------------------------------------------------------------- agent tools

function inRepo(p = ".") {
  const abs = path.resolve(REPO, String(p).replace(/^\/+/, ""));
  if (!abs.startsWith(REPO)) throw new Error("Path is outside the repository");
  return abs;
}

const TOOLS = {
  read_file({ path: p, start = 1, end }) {
    const lines = fs.readFileSync(inRepo(p), "utf8").split("\n");
    const s = Math.max(1, start);
    const e = Math.min(lines.length, end || s + 299);
    return lines.slice(s - 1, e).map((l, i) => `${s + i}\t${l}`).join("\n") + (e < lines.length ? `\n…(${lines.length - e} more lines)` : "");
  },
  list_dir({ path: p = ".", depth = 2 }) {
    const r = sh(`find . -maxdepth ${Math.min(4, Number(depth) || 2)} -not -path '*/node_modules*' -not -path '*/.git*' | sort | head -400`, { cwd: inRepo(p), env: process.env });
    return r.stdout;
  },
  grep({ pattern, path: p = "." }) {
    const r = spawnSync("grep", ["-rnE", "--exclude-dir=node_modules", "--exclude-dir=.git", "-m", "20", String(pattern), inRepo(p)], { encoding: "utf8" });
    return (r.stdout || "").split(REPO + "/").join("").split("\n").slice(0, 200).join("\n") || "(no matches)";
  },
  write_file({ path: p, content }) {
    const abs = inRepo(p);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, String(content));
    return `Wrote ${p} (${String(content).length} bytes)`;
  },
  run_cmd({ cmd, timeout = 120 }) {
    const r = sh(String(cmd), { timeoutSec: Math.min(240, Number(timeout) || 120) });
    return { code: r.code, timedOut: r.timedOut, stdout: r.stdout, stderr: r.stderr };
  },
  async start_app({ cmd, port = 3000, wait = 25 }) {
    const log = path.join(STATE, `app-${port}.log`);
    const child = spawn("bash", ["-lc", `${cmd} > ${log} 2>&1`], { cwd: REPO, env: trapEnv({ PORT: String(port) }), detached: true, stdio: "ignore" });
    child.unref();
    const until = Date.now() + Number(wait) * 1000;
    while (Date.now() < until) {
      const r = spawnSync("bash", ["-c", `(echo > /dev/tcp/127.0.0.1/${port}) 2>/dev/null && echo up`], { encoding: "utf8" });
      if (r.stdout.includes("up")) return `App is listening on 127.0.0.1:${port} (pid ${child.pid}).`;
      await new Promise((res) => setTimeout(res, 700));
    }
    return `App did not open port ${port} within ${wait}s. Log:\n${fs.existsSync(log) ? fs.readFileSync(log, "utf8").slice(-3000) : ""}`;
  },
  async http_local({ method = "GET", path: p = "/", port = 3000, headers = {}, body }) {
    const res = await fetch(`http://127.0.0.1:${Number(port)}${p.startsWith("/") ? p : "/" + p}`, { method, headers, body: body == null ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
    const text = await res.text();
    return `HTTP ${res.status}\n${clip(text, 4000)}`;
  },
  async osv_lookup({ name, version, ecosystem = "npm" }) {
    const r = spawnSync("curl", ["-sS", "--max-time", "30", "-X", "POST", "-H", "content-type: application/json", "-d", JSON.stringify({ package: { name, ecosystem }, version }), "https://api.osv.dev/v1/query"], { encoding: "utf8" });
    const j = JSON.parse(r.stdout || "{}");
    return (j.vulns || []).slice(0, 8).map((v) => ({ id: v.id, aliases: v.aliases, summary: v.summary, severity: v.database_specific?.severity, published: v.published }));
  },
  pr_files() {
    return fs.readFileSync(path.join(STATE, "pr-files.json"), "utf8");
  },
};

/** Rebuilds a chat.completion object from OpenAI-style SSE chunks, including tool calls and usage. */
function assembleStream(text) {
  let content = "", finish = null, usage = null, model = null, any = false;
  const calls = [];
  for (const line of text.split("\n")) {
    const l = line.trim();
    if (!l.startsWith("data:")) continue;
    const data = l.slice(5).trim();
    if (!data || data === "[DONE]") continue;
    let j;
    try { j = JSON.parse(data); } catch { continue; }
    if (j.error) return { error: j.error };
    any = true;
    model ??= j.model;
    if (j.usage) usage = j.usage;
    const c = j.choices?.[0];
    if (!c) continue;
    if (c.finish_reason) finish = c.finish_reason;
    const d = c.delta || {};
    if (typeof d.content === "string") content += d.content;
    for (const tc of d.tool_calls || []) {
      const i = tc.index ?? calls.length;
      calls[i] ??= { id: "", type: "function", function: { name: "", arguments: "" } };
      if (tc.id) calls[i].id = tc.id;
      if (tc.function?.name) calls[i].function.name += tc.function.name;
      if (tc.function?.arguments) calls[i].function.arguments += tc.function.arguments;
    }
  }
  if (!any) return null;
  const tool_calls = calls.filter(Boolean);
  return { object: "chat.completion", model, usage, choices: [{ index: 0, finish_reason: finish, message: { role: "assistant", content: content || null, ...(tool_calls.length ? { tool_calls } : {}) } }] };
}

function readPkg() {
  const p = path.join(REPO, "package.json");
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

const [cmd, ...rest] = process.argv.slice(2);
if (!commands[cmd]) {
  out({ ok: false, error: `Unknown command ${cmd}` });
  process.exit(0);
}
commands[cmd](rest).catch((e) => out({ ok: false, error: String(e?.stack || e) }));
