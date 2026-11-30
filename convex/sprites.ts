/**
 * Minimal Sprites REST client for the control plane. Every call is authenticated with the
 * org token, which never leaves Convex. Endpoints from https://docs.fly.io/sprites/api.
 */
const API = "https://api.sprites.dev";

function token(): string {
  const t = process.env.SPRITES_TOKEN;
  if (!t) throw new Error("SPRITES_TOKEN is not set on the Convex deployment");
  return t;
}

async function call(method: string, path: string, init: { body?: BodyInit; json?: unknown; query?: [string, string][]; timeoutMs?: number } = {}) {
  const url = new URL(API + path);
  for (const [k, val] of init.query ?? []) url.searchParams.append(k, val);
  const headers: Record<string, string> = { authorization: `Bearer ${token()}` };
  let body = init.body;
  if (init.json !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(init.json);
  } else if (body !== undefined) {
    headers["content-type"] = "application/octet-stream";
  }
  const res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(init.timeoutMs ?? 120_000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`Sprites ${method} ${path} failed: ${res.status} ${text.slice(0, 300)}`);
  return text;
}

export type PolicyRule = { domain?: string; action?: "allow" | "deny"; include?: string };

export const sprites = {
  async create(name: string) {
    const text = await call("POST", "/v1/sprites", { json: { name, url_settings: { auth: "sprite" } } });
    return JSON.parse(text) as { id: string; name: string; url: string; status: string };
  },

  async destroy(name: string) {
    try {
      await call("DELETE", `/v1/sprites/${name}`);
    } catch (e) {
      if (!String(e).includes("404")) throw e;
    }
  },

  async writeFile(name: string, path: string, content: string, mode = "0644") {
    await call("PUT", `/v1/sprites/${name}/fs/write`, {
      body: content,
      query: [["path", path], ["workingDir", "/"], ["mode", mode], ["mkdir", "true"]],
    });
  },

  /**
   * Runs a command through the non-TTY HTTP exec endpoint. The response body format is not
   * documented, so this accepts raw stdout, a JSON envelope, or NDJSON frames.
   */
  async exec(name: string, cmd: string[], opts: { stdin?: string; env?: Record<string, string>; dir?: string; timeoutMs?: number } = {}) {
    const query: [string, string][] = cmd.map((c) => ["cmd", c]);
    if (opts.stdin !== undefined) query.push(["stdin", "true"]);
    for (const [k, val] of Object.entries(opts.env ?? {})) query.push(["env", `${k}=${val}`]);
    if (opts.dir) query.push(["dir", opts.dir]);
    const text = await call("POST", `/v1/sprites/${name}/exec`, { body: opts.stdin ?? undefined, query, timeoutMs: opts.timeoutMs ?? 300_000 });
    return unwrapExec(text);
  },

  async setNetworkPolicy(name: string, rules: PolicyRule[]) {
    await call("POST", `/v1/sprites/${name}/policy/network`, { json: { rules } });
  },

  async checkpoint(name: string, comment: string) {
    const text = await call("POST", `/v1/sprites/${name}/checkpoint`, { json: { comment }, timeoutMs: 120_000 });
    const frames = parseNdjson(text);
    const err = frames.find((f) => f.type === "error");
    if (err) throw new Error(`Checkpoint failed: ${err.error}`);
    const done = frames.find((f) => f.type === "complete");
    const id = String(done?.data ?? "").match(/\b(v\d+)\b/)?.[1] ?? "latest";
    return { id, message: String(done?.data ?? "") };
  },

  async restore(name: string, checkpointId: string) {
    const text = await call("POST", `/v1/sprites/${name}/checkpoints/${checkpointId}/restore`, { timeoutMs: 180_000 });
    const err = parseNdjson(text).find((f) => f.type === "error");
    if (err) throw new Error(`Restore failed: ${err.error}`);
  },
};

function parseNdjson(text: string): Record<string, unknown>[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return { type: "raw", data: l };
      }
    });
}

/** Returns the command's stdout as a string, whatever envelope the API used. */
function unwrapExec(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) {
    try {
      const j = JSON.parse(trimmed);
      if (typeof j.stdout === "string") return j.stdout;
      if (typeof j.output === "string") return j.output;
    } catch {
      // NDJSON frames or plain JSON stdout.
      const frames = parseNdjson(trimmed);
      const stdout = frames.filter((f) => f.type === "stdout" || f.stream === "stdout").map((f) => String(f.data ?? ""));
      if (stdout.length) return stdout.join("");
    }
  }
  return text;
}

/** Parses the single JSON object hc-runner prints, ignoring any noise around it. */
export function runnerJson<T = Record<string, unknown>>(stdout: string): T & { ok: boolean; error?: string } {
  // The shell may print warnings (and exec may add framing) around the runner's single JSON line.
  const lines = stdout.split(/\r?\n/).reverse();
  for (const l of lines) {
    const at = l.indexOf('{"ok"');
    if (at < 0) continue;
    try {
      return JSON.parse(l.slice(at).trim());
    } catch {}
  }
  return { ok: false, error: `Runner returned no JSON: ${stdout.slice(0, 300)}` } as T & { ok: boolean; error?: string };
}

export const POLICY = {
  fetch: [
    { domain: "*", action: "deny" },
    { domain: "api.sprites.dev", action: "allow" },
    { domain: "codeload.github.com", action: "allow" },
    { domain: "api.github.com", action: "allow" },
  ],
  install: [
    { domain: "*", action: "deny" },
    { domain: "registry.npmjs.org", action: "allow" },
    { domain: "*.npmjs.org", action: "allow" },
    { domain: "pypi.org", action: "allow" },
    { domain: "files.pythonhosted.org", action: "allow" },
  ],
  lockdown: [{ domain: "*", action: "deny" }],
  agent: [
    { domain: "*", action: "deny" },
    { domain: "api.sprites.dev", action: "allow" },
    { domain: "api.osv.dev", action: "allow" },
  ],
} satisfies Record<string, PolicyRule[]>;

export const INSTALL_ALLOW = ["registry.npmjs.org", "*.npmjs.org", "pypi.org", "files.pythonhosted.org"];
