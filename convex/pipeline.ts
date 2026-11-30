/**
 * Run orchestration. Each stage is its own action so no single action nears Convex's time limit.
 * The control plane never executes pull request code: everything below happens through the Sprites API.
 *
 *   prepare → detonate (warden) → agentStage (argus) → conclude (verdict, herald, destroy)
 *   prepare → install → agentStage (nyx | magpie | q | kintsugi) → agentStage (argus) → conclude
 */
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalAction, type ActionCtx } from "./_generated/server";
import { agentId } from "./schema";
import { clip, redact, shortId } from "./lib";
import { FINISH, PROMPTS, TOOL_DEFS, ESTIMATE_USD } from "./prompts";
import * as assets from "./runnerAssets";
import { INSTALL_ALLOW, POLICY, runnerJson, sprites } from "./sprites";
import { KIND_PLAN } from "./runs";
import { ROSTER, type AgentId } from "../shared/roster";
import { decide, type EvidenceInput } from "../shared/verdict";

const RUN_DIR = "~/hc/hc-runner.mjs";
const MODEL = () => process.env.HC_MODEL || "anthropic/claude-sonnet-4.5";
const MAX_USD = () => Number(process.env.HC_MAX_RUN_USD || 0.5);
const STAGE_BUDGET_MS = 6.5 * 60_000;

// ---------------------------------------------------------------- helpers

type Level = "info" | "ok" | "warn" | "alert";

async function say(ctx: ActionCtx, runId: Id<"runs">, message: string, o: { agent?: AgentId; level?: Level; kind?: string; detail?: string } = {}) {
  await ctx.runMutation(internal.runs.log, { runId, agent: o.agent, kind: o.kind ?? "step", level: o.level ?? "info", message, detail: o.detail ? clip(o.detail, 3000) : undefined });
}

function gatewayEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  if (process.env.GITHUB_CONNECTION_ID) env.HC_GITHUB_CONNECTION = process.env.GITHUB_CONNECTION_ID;
  if (process.env.OPENROUTER_CONNECTION_ID) env.HC_OPENROUTER_CONNECTION = process.env.OPENROUTER_CONNECTION_ID;
  return env;
}

/** Runs one hc-runner command inside the Sprite and parses its JSON reply. */
async function rn<T = Record<string, unknown>>(sprite: string, args: string[], stdin?: string, timeoutMs = 300_000) {
  const safe = args.map((a) => (/^[A-Za-z0-9_.,:*@/+-]*$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`)).join(" ");
  const out = await sprites.exec(sprite, ["bash", "-lc", `node ${RUN_DIR} ${safe}`], { stdin, env: gatewayEnv(), timeoutMs });
  return runnerJson<T>(out);
}

async function getRun(ctx: ActionCtx, id: Id<"runs">) {
  const r = await ctx.runQuery(internal.runs.getInternal, { id });
  if (!r) throw new Error("Run not found");
  return r;
}

async function fail(ctx: ActionCtx, runId: Id<"runs">, e: unknown, timedOut = false) {
  const msg = String((e as Error)?.message ?? e);
  console.error("run failed", runId, msg);
  const run = await ctx.runQuery(internal.runs.getInternal, { id: runId });
  await say(ctx, runId, `Run stopped: ${redact(msg).slice(0, 300)}`, { level: "alert", kind: "state" });
  if (run?.spriteName && process.env.HC_KEEP_FAILED === "1") {
    await say(ctx, runId, `Sprite ${run.spriteName} kept for debugging`, { kind: "sprite", level: "warn" });
    await ctx.runMutation(internal.runs.patchRun, { id: runId, patch: { spriteState: "kept" } });
  } else if (run?.spriteName) {
    try {
      await sprites.destroy(run.spriteName);
      await ctx.runMutation(internal.runs.patchRun, { id: runId, patch: { spriteState: "destroyed" } });
    } catch (err) {
      console.error("destroy failed", err);
    }
  }
  await ctx.runMutation(internal.runs.finish, { id: runId, state: timedOut ? "timed_out" : "failed", verdict: "inconclusive", confidence: 0, rule: 6, verdictReason: timedOut ? "The run timed out." : "The run failed.", error: redact(msg).slice(0, 500) });
}

const guard = (fn: (ctx: ActionCtx, runId: Id<"runs">) => Promise<void>) => async (ctx: ActionCtx, { runId }: { runId: Id<"runs"> }) => {
  try {
    await fn(ctx, runId);
  } catch (e) {
    await fail(ctx, runId, e);
  }
};

// ---------------------------------------------------------------- prepare

export const prepare = internalAction({
  args: { runId: v.id("runs") },
  handler: guard(async (ctx, runId) => {
    const run = await getRun(ctx, runId);
    const name = `hc-run-${shortId(6)}`;
    await ctx.runMutation(internal.runs.patchRun, { id: runId, patch: { state: "provisioning", spriteName: name, spriteState: "creating" } });
    await say(ctx, runId, `Creating Sprite ${name}`, { kind: "sprite" });
    const t0 = Date.now();
    await sprites.create(name);
    await ctx.runMutation(internal.runs.patchRun, { id: runId, patch: { spriteState: "running" } });
    await say(ctx, runId, `Sprite ready in ${((Date.now() - t0) / 1000).toFixed(1)}s`, { level: "ok", kind: "sprite" });

    await sprites.exec(name, ["bash", "-lc", "mkdir -p ~/hc ~/work /tmp/hc"]);
    await sprites.writeFile(name, `/home/sprite/hc/hc-runner.mjs`, assets.runner, "0755");
    await sprites.writeFile(name, `/home/sprite/hc/trap.cjs`, assets.trap, "0644");
    await sprites.setNetworkPolicy(name, POLICY.fetch);
    await say(ctx, runId, "Egress locked: only the Sprites gateway and GitHub downloads are reachable", { kind: "policy" });

    const canary = `hcCanary${shortId(10)}`;
    const armed = await rn<{ planted: string[] }>(name, ["arm", canary]);
    if (!armed.ok) throw new Error(`Arming failed: ${armed.error}`);
    await ctx.runMutation(internal.runs.patchRun, { id: runId, patch: { state: "armed" } });
    await say(ctx, runId, `Canary secrets planted (${(armed.planted ?? []).join(", ")})`, { kind: "canary" });

    const fetched = await rn<{ via: string; files: number; changed: { path: string }[] }>(name, ["fetch"], JSON.stringify({ repo: run.repoFullName, sha: run.headSha, pr: run.prNumber }));
    if (!fetched.ok) throw new Error(fetched.error || "Fetching the source failed");
    await say(ctx, runId, `Fetched ${fetched.files} files${run.prNumber ? ` (${fetched.changed?.length ?? 0} changed in PR #${run.prNumber})` : ""} via ${fetched.via === "connector" ? "the GitHub connector" : "a public download"}`, { kind: "fetch" });

    const cp = await sprites.checkpoint(name, "clean");
    await ctx.runMutation(internal.runs.addCheckpoint, { id: runId, checkpoint: { id: cp.id, label: "clean", at: Date.now() } });
    await say(ctx, runId, `Checkpoint ${cp.id} saved: clean`, { kind: "checkpoint", level: "ok" });

    if (run.kind === "detonation") await ctx.scheduler.runAfter(0, internal.pipeline.detonate, { runId });
    else await ctx.scheduler.runAfter(0, internal.pipeline.install, { runId });
  }),
});

// ---------------------------------------------------------------- warden

export const detonate = internalAction({
  args: { runId: v.id("runs") },
  handler: guard(async (ctx, runId) => {
    const run = await getRun(ctx, runId);
    const name = run.spriteName!;
    await ctx.runMutation(internal.runs.patchRun, { id: runId, patch: { state: "detonating" } });
    await ctx.runMutation(internal.runs.setAgentState, { id: runId, agent: "warden", state: "working" });

    await sprites.setNetworkPolicy(name, POLICY.install);
    await say(ctx, runId, "Install phase: package registries only", { agent: "warden", kind: "policy" });
    const install = await rn<{ ok: boolean; skipped?: boolean; ms?: number; stderr?: string }>(name, ["install"], undefined, 480_000);
    await say(ctx, runId, install.skipped ? "No installable manifest found" : install.ok ? `Dependencies installed in ${((install.ms ?? 0) / 1000).toFixed(0)}s` : "Install failed", { agent: "warden", level: install.ok ? "ok" : "warn", kind: "install", detail: install.ok ? undefined : redact(install.stderr ?? "") });

    await sprites.setNetworkPolicy(name, POLICY.lockdown);
    await say(ctx, runId, "Test phase: no network at all", { agent: "warden", kind: "policy" });
    const test = await rn<{ ok: boolean; skipped?: boolean; passed?: number | null; failed?: number | null; stdout?: string; stderr?: string }>(name, ["test"], undefined, 360_000);
    if (test.skipped) await say(ctx, runId, "No test command found", { agent: "warden", kind: "tests" });
    else await say(ctx, runId, test.ok ? `Tests passed${test.passed != null ? ` (${test.passed})` : ""}` : `Tests failed${test.failed != null ? ` (${test.failed})` : ""}`, { agent: "warden", level: test.ok ? "ok" : "warn", kind: "tests", detail: redact(`${test.stdout ?? ""}\n${test.stderr ?? ""}`) });

    const obs = await rn<{
      blocked: { host: string; attempts: number; by: string[] }[];
      canaryReads: { file: string; by: string }[];
      exfil: { host: string; by: string }[];
      ciTamper: string[];
      lifecycleInPr: { hook: string; cmd: string }[];
      lifecycle: { hook: string; cmd: string }[];
    }>(name, ["observe", INSTALL_ALLOW.join(",")]);
    if (!obs.ok) throw new Error(obs.error || "Observation failed");

    const evidence: EvidenceInput[] = [];
    if (!install.ok && !install.skipped) evidence.push({ kind: "install", ok: false });
    if (!test.skipped) evidence.push({ kind: "tests", ok: test.ok });
    for (const h of obs.blocked) {
      evidence.push({ kind: "egress_blocked", detail: h.host });
      await say(ctx, runId, `Blocked: outbound connection to ${h.host}${h.by[0] ? ` from ${h.by[0]}` : ""}`, { agent: "warden", level: "alert", kind: "egress_blocked", detail: `${h.attempts} attempt(s)` });
    }
    for (const c of obs.canaryReads) {
      evidence.push({ kind: "canary_touched", detail: c.file });
      await say(ctx, runId, `Canary touched: ${c.file}${c.by ? ` read by ${c.by}` : ""}`, { agent: "warden", level: "alert", kind: "canary_touched" });
    }
    for (const x of obs.exfil) {
      evidence.push({ kind: "canary_touched", detail: `sent to ${x.host}` });
      await say(ctx, runId, `Canary secret was sent to ${x.host || "a remote host"}`, { agent: "warden", level: "alert", kind: "canary_touched" });
    }
    for (const f of obs.ciTamper) {
      evidence.push({ kind: "ci_tamper", detail: f });
      await say(ctx, runId, `CI workflow changed: ${f}`, { agent: "warden", level: "alert", kind: "ci_tamper" });
    }
    for (const l of obs.lifecycleInPr) await say(ctx, runId, `Lifecycle script added: ${l.hook}: ${l.cmd}`, { agent: "warden", level: "warn", kind: "script_flagged" });

    await ctx.runMutation(internal.runs.patchRun, {
      id: runId,
      patch: {
        counters: { egressBlocked: obs.blocked.length, canaryTouched: obs.canaryReads.length + obs.exfil.length, scriptsFlagged: obs.lifecycleInPr.length, ciTamper: obs.ciTamper.length },
        tests: test.skipped ? undefined : { ok: test.ok, passed: test.passed ?? undefined, failed: test.failed ?? undefined },
      },
    });
    await say(ctx, runId, "Evidence recorded", { agent: "warden", kind: "evidence", level: "ok", detail: JSON.stringify(evidence) });
    await ctx.runMutation(internal.runs.setAgentState, { id: runId, agent: "warden", state: "done", summary: evidence.some((e) => e.kind === "canary_touched" || e.kind === "egress_blocked") ? "Containment signals recorded" : "Nothing suspicious observed" });

    // Offer follow-ups that need a human click.
    const filesRaw = await rn<{ result: string }>(name, ["tool", "pr_files"], "{}");
    let paths: string[] = [];
    try {
      paths = (JSON.parse(filesRaw.result) as { path: string }[]).map((f) => f.path);
    } catch {}
    if (paths.some((p) => /(auth|login|session|route|controller|handler|api\/|middleware|admin|webhook|export|upload|permission|policy)/i.test(p))) {
      await ctx.runMutation(internal.runs.propose, { runId, from: "warden", to: "nyx", kind: "pentest", reason: "This pull request touches routes or access checks. Send Nyx to attack it?", estUsd: ESTIMATE_USD.nyx, auto: false });
    }
    if (paths.some((p) => /(package\.json|package-lock|pnpm-lock|yarn\.lock|requirements|go\.mod|Cargo\.toml|\.github\/)/.test(p))) {
      await ctx.runMutation(internal.runs.propose, { runId, from: "warden", to: "magpie", kind: "secrets", reason: "Dependencies or CI files changed. Send Magpie to check for secrets and supply chain tricks?", estUsd: ESTIMATE_USD.magpie, auto: false });
    }

    const signalled = evidence.some((e) => e.kind === "canary_touched" || e.kind === "egress_blocked" || e.kind === "ci_tamper");
    if (signalled) {
      await ctx.runMutation(internal.runs.noteHandoff, { runId, from: "warden", to: "argus", reason: "Containment signal observed. Argus reads the code that caused it." });
      await sprites.setNetworkPolicy(name, POLICY.agent);
      await ctx.scheduler.runAfter(0, internal.pipeline.agentStage, { runId, agent: "argus" });
    } else {
      await ctx.runMutation(internal.runs.setAgentState, { id: runId, agent: "argus", state: "skipped" });
      await sprites.setNetworkPolicy(name, POLICY.agent);
      await ctx.scheduler.runAfter(0, internal.pipeline.conclude, { runId });
    }
  }),
});

// ---------------------------------------------------------------- install for agent runs

export const install = internalAction({
  args: { runId: v.id("runs") },
  handler: guard(async (ctx, runId) => {
    const run = await getRun(ctx, runId);
    const name = run.spriteName!;
    await ctx.runMutation(internal.runs.patchRun, { id: runId, patch: { state: "analysing" } });
    if (run.kind !== "recon") {
      await sprites.setNetworkPolicy(name, POLICY.install);
      const r = await rn<{ ok: boolean; skipped?: boolean; ms?: number }>(name, ["install"], undefined, 480_000);
      await say(ctx, runId, r.skipped ? "No installable manifest found" : r.ok ? `Dependencies installed in ${((r.ms ?? 0) / 1000).toFixed(0)}s` : "Install failed, continuing with source only", { level: r.ok ? "ok" : "warn", kind: "install" });
    }
    await sprites.setNetworkPolicy(name, POLICY.agent);
    await say(ctx, runId, "Agent phase: no internet, models reached only through the Sprites connector", { kind: "policy" });
    await ctx.scheduler.runAfter(0, internal.pipeline.agentStage, { runId, agent: run.agent });
  }),
});

// ---------------------------------------------------------------- agent loop

type Msg = { role: string; content?: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[]; tool_call_id?: string; name?: string };

function mode(run: Doc<"runs">, agent: AgentId): keyof typeof FINISH {
  if (agent === "argus") return run.kind === "detonation" ? "explain" : "review";
  if (agent === "kintsugi") return "fix";
  if (agent === "q") return "recon";
  if (run.kind === "fix_check") return "recheck";
  return "hunt";
}

async function firstUserMessage(ctx: ActionCtx, run: Doc<"runs">, agent: AgentId): Promise<string> {
  const pr = run.prNumber ? `Pull request #${run.prNumber}${run.prTitle ? ` titled ${JSON.stringify(run.prTitle)}` : ""} by ${run.prAuthor ?? "unknown"} in ${run.repoFullName}.` : `Repository ${run.repoFullName} at ${run.headRef ?? run.headSha}.`;
  const finding = run.findingId ? await ctx.runQuery(internal.runs.getFinding, { id: run.findingId }) : null;
  if (agent === "argus" && run.kind === "detonation") {
    const events = await ctx.runQuery(internal.pipelineData.signals, { runId: run._id });
    return `${pr}\nA detonation recorded these containment signals:\n${events}\nRead the code that caused them and explain the intent.`;
  }
  if (agent === "argus") {
    const fs = await ctx.runQuery(internal.runs.findingsForRun, { runId: run._id });
    return `${pr}\nReview these findings. Indices start at 0.\n${JSON.stringify(fs.map((f, i) => ({ index: i, title: f.title, severity: f.severity, file: f.file, line: f.line, attackPath: f.attackPath, preconditions: f.preconditions, poc: f.poc, pocResult: f.pocResult, pocReproduced: f.pocReproduced })), null, 1)}`;
  }
  if (agent === "kintsugi" && finding) {
    return `${pr}\nFix this finding.\nTitle: ${finding.title}\nSeverity: ${finding.severity}\nFile: ${finding.file}:${finding.line}\nAttack path: ${JSON.stringify(finding.attackPath)}\nThe fix MUST guarantee: ${finding.fixGuarantee}\nThe fix MUST NOT break: ${finding.mustNotBreak}\nProof of concept: ${finding.poc}`;
  }
  if (agent === "nyx" && run.kind === "fix_check" && finding) {
    return `${pr}\nA fix was applied to the code on this branch for:\nTitle: ${finding.title}\nFile: ${finding.file}:${finding.line}\nOriginal proof of concept: ${finding.poc}\nTry to break the fix.`;
  }
  if (agent === "q") return `${pr}\nCheck the dependencies of this repository against OSV.`;
  return `${pr}\nBegin. Start with pr_files (if this is a pull request), then investigate.`;
}

async function llm(sprite: string, body: Record<string, unknown>) {
  const r = await rn<{ status: number; body: any }>(sprite, ["llm"], JSON.stringify(body), 280_000);
  if (!r.ok) {
    const detail = typeof r.body === "object" ? JSON.stringify(r.body).slice(0, 300) : "";
    throw new Error(`Model call failed${r.error ? `: ${r.error}` : ` (${r.status}) ${detail}`}`);
  }
  return r.body;
}

export const agentStage = internalAction({
  args: { runId: v.id("runs"), agent: agentId },
  handler: async (ctx, { runId, agent }) => {
    try {
      await runAgent(ctx, runId, agent);
    } catch (e) {
      await fail(ctx, runId, e);
    }
  },
});

async function runAgent(ctx: ActionCtx, runId: Id<"runs">, agentArg?: AgentId) {
  const run = await getRun(ctx, runId);
  const agent = agentArg ?? run.agent;
  const spec = ROSTER[agent];
  const name = run.spriteName!;
  const m = mode(run, agent);
  const redactions = [] as string[];
  const started = Date.now();

  await ctx.runMutation(internal.runs.patchRun, { id: runId, patch: { state: "analysing" } });
  await ctx.runMutation(internal.runs.setAgentState, { id: runId, agent, state: "working" });

  const promptKey = agent === "nyx" && m === "recheck" ? "nyx_recheck" : agent;
  const convo = await ctx.runQuery(internal.convo.load, { runId, agent });
  let messages: Msg[] = convo ? JSON.parse(convo.messages) : [{ role: "system", content: PROMPTS[promptKey] }, { role: "user", content: await firstUserMessage(ctx, run, agent) }];
  let steps = convo?.steps ?? 0;

  const tools = [
    ...spec.tools.filter((t) => t !== "finish").map((t) => ({ type: "function", function: { name: t, ...TOOL_DEFS[t as keyof typeof TOOL_DEFS] } })),
    { type: "function", function: { name: "finish", description: "Submit your final structured result. Call this exactly once when done.", parameters: FINISH[m] } },
  ];

  let result: any = null;
  if (steps === 0) await say(ctx, runId, `${spec.name} starts work`, { agent, kind: "agent" });

  while (!result) {
    const fresh = await getRun(ctx, runId);
    if (fresh.costUsd >= MAX_USD()) {
      await say(ctx, runId, `Budget of $${MAX_USD().toFixed(2)} reached. ${spec.name} wraps up.`, { agent, level: "warn", kind: "budget" });
      messages.push({ role: "user", content: "Budget exhausted. Call finish now with what you have." });
      steps = spec.maxSteps;
    }
    if (Date.now() - started > STAGE_BUDGET_MS) {
      await ctx.runMutation(internal.convo.save, { runId, agent, mode: m, messages: JSON.stringify(messages), steps, done: false });
      await ctx.scheduler.runAfter(0, internal.pipeline.agentStage, { runId, agent });
      return;
    }
    const forceFinish = steps >= spec.maxSteps;
    const resp = await llm(name, {
      model: MODEL(),
      messages,
      tools,
      tool_choice: forceFinish ? { type: "function", function: { name: "finish" } } : "auto",
      max_tokens: 3500,
      temperature: 0.2,
      usage: { include: true },
    });
    const usage = resp?.usage ?? {};
    await ctx.runMutation(internal.runs.addCost, { id: runId, usd: Number(usage.cost ?? ((usage.prompt_tokens ?? 0) * 3 + (usage.completion_tokens ?? 0) * 15) / 1e6), tokensIn: usage.prompt_tokens ?? 0, tokensOut: usage.completion_tokens ?? 0 });
    const msg = resp?.choices?.[0]?.message;
    if (!msg) throw new Error("The model returned no message");
    steps++;
    messages.push({ role: "assistant", content: msg.content ?? null, tool_calls: msg.tool_calls });

    if (!msg.tool_calls?.length) {
      messages.push({ role: "user", content: "Use a tool, or call finish with your result." });
      if (steps > spec.maxSteps + 2) throw new Error(`${spec.name} did not return a result`);
      continue;
    }
    for (const call of msg.tool_calls) {
      let args: any = {};
      try {
        args = JSON.parse(call.function.arguments || "{}");
      } catch {
        messages.push({ role: "tool", tool_call_id: call.id, name: call.function.name, content: "Arguments were not valid JSON. Try again." });
        continue;
      }
      if (call.function.name === "finish") {
        result = args;
        messages.push({ role: "tool", tool_call_id: call.id, name: "finish", content: "ok" });
        break;
      }
      const label = describeCall(call.function.name, args);
      const t = await rn<{ result?: string }>(name, ["tool", call.function.name], JSON.stringify(args), 300_000);
      const text = redact(t.ok ? String(t.result ?? "") : `Error: ${t.error}`, redactions);
      await say(ctx, runId, label, { agent, kind: "tool", detail: text });
      messages.push({ role: "tool", tool_call_id: call.id, name: call.function.name, content: clip(text, 7000) });
    }
  }

  await ctx.runMutation(internal.convo.save, { runId, agent, mode: m, messages: "[]", steps, done: true });
  await handleResult(ctx, runId, run, agent, m, result);
}

function describeCall(tool: string, a: any): string {
  switch (tool) {
    case "read_file": return `Reading ${a.path}${a.start ? `:${a.start}` : ""}`;
    case "list_dir": return `Listing ${a.path || "."}`;
    case "grep": return `Searching for ${String(a.pattern).slice(0, 60)}`;
    case "pr_files": return "Reading the pull request diff";
    case "write_file": return `Writing ${a.path}`;
    case "run_cmd": return `Running ${String(a.cmd).slice(0, 80)}`;
    case "start_app": return `Starting the app: ${String(a.cmd).slice(0, 60)}`;
    case "http_local": return `${a.method || "GET"} ${a.path} against the sandboxed app`;
    case "osv_lookup": return `Checking ${a.name}@${a.version} on OSV`;
    default: return tool;
  }
}

async function handleResult(ctx: ActionCtx, runId: Id<"runs">, run: Doc<"runs">, agent: AgentId, m: string, result: any) {
  const name = run.spriteName!;
  const summary = String(result?.summary ?? "").slice(0, 400);

  if (m === "hunt") {
    const findings = (result.findings ?? []).slice(0, 4);
    const clean = findings.map((f: any) => ({
      title: String(f.title).slice(0, 200), severity: f.severity, confidence: Math.max(0, Math.min(100, Number(f.confidence) || 50)),
      cwe: f.cwe || undefined, file: String(f.file), line: Number(f.line) || 1,
      attackPath: (f.attackPath ?? []).slice(0, 8).map((s: any) => ({ file: String(s.file), line: Number(s.line) || 1, note: String(s.note).slice(0, 300), code: s.code ? String(s.code).slice(0, 300) : undefined })),
      preconditions: String(f.preconditions ?? ""), poc: String(f.poc ?? "").slice(0, 3000), pocResult: f.pocResult ? String(f.pocResult).slice(0, 1500) : undefined, pocReproduced: !!f.pocReproduced,
      fixGuarantee: String(f.fixGuarantee ?? ""), mustNotBreak: String(f.mustNotBreak ?? ""), fixPrompt: String(f.fixPrompt ?? "").slice(0, 3000),
    }));
    if (clean.length) await ctx.runMutation(internal.runs.addFindings, { runId, agent, findings: clean });
    for (const f of clean) await say(ctx, runId, `Finding (${f.severity}): ${f.title}`, { agent, level: f.severity === "critical" || f.severity === "high" ? "alert" : "warn", kind: "finding", detail: `${f.file}:${f.line}` });
    await ctx.runMutation(internal.runs.setAgentState, { id: runId, agent, state: "done", summary: clean.length ? `${clean.length} ${clean.length === 1 ? "finding" : "findings"}` : "Nothing found" });
    if (!clean.length) await say(ctx, runId, `${ROSTER[agent].name} found nothing real.`, { agent, level: "ok", kind: "agent" });
    else await ctx.runMutation(internal.runs.noteHandoff, { runId, from: agent, to: "argus", reason: "Every finding goes to the skeptic." });
  } else if (m === "review") {
    const fs = await ctx.runQuery(internal.runs.findingsForRun, { runId });
    for (const r of result.reviews ?? []) {
      const f = fs[Number(r.index)];
      if (!f) continue;
      const ruledOutWithoutCitation = r.result === "ruled_out" && !r.citation;
      const verdict = ruledOutWithoutCitation ? "unclear" : r.result;
      await ctx.runMutation(internal.runs.reviewFinding, { id: f._id, review: verdict, citation: r.citation ? String(r.citation).slice(0, 300) : undefined, confidence: Math.max(0, Math.min(100, Number(r.confidence) || 50)), pocReproduced: typeof r.pocReproduced === "boolean" ? r.pocReproduced : undefined });
      await say(ctx, runId, verdict === "confirmed" ? `Confirmed: ${f.title}` : verdict === "ruled_out" ? `Ruled out: ${f.title}` : `Unclear: ${f.title}`, { agent, kind: "review", level: verdict === "confirmed" ? "alert" : "info", detail: r.citation });
    }
    await ctx.runMutation(internal.runs.setAgentState, { id: runId, agent, state: "done", summary });
  } else if (m === "explain") {
    await say(ctx, runId, summary || "Argus reviewed the signals.", { agent, kind: "analysis" });
    await ctx.runMutation(internal.runs.setAgentState, { id: runId, agent, state: "done", summary });
  } else if (m === "recon") {
    const items = (result.advisories ?? []).map((a: any) => ({ osvId: String(a.osvId), aliases: (a.aliases ?? []).map(String), pkg: String(a.pkg), version: String(a.version), severity: a.severity, summary: String(a.summary).slice(0, 300), file: a.file || undefined, line: a.line ? Number(a.line) : undefined, reachable: typeof a.reachable === "boolean" ? a.reachable : undefined }));
    if (items.length) await ctx.runMutation(internal.runs.addAdvisories, { runId, items });
    await say(ctx, runId, items.length ? `${items.length} advisories match this repository` : "No known advisories match", { agent, level: items.length ? "warn" : "ok", kind: "analysis" });
    await ctx.runMutation(internal.runs.setAgentState, { id: runId, agent, state: "done", summary });
    if (items.some((a: any) => a.file && a.reachable)) {
      await ctx.runMutation(internal.runs.propose, { runId, from: "q", to: "nyx", kind: "pentest", reason: "An advisory looks reachable from this code. Send Nyx to check whether it is exploitable?", estUsd: ESTIMATE_USD.nyx, auto: false });
    }
  } else if (m === "recheck") {
    const f = run.findingId ? await ctx.runQuery(internal.runs.getFinding, { id: run.findingId }) : null;
    await say(ctx, runId, result.reproduced ? "The attack still works. The fix does not hold." : "The attack path is closed.", { agent, level: result.reproduced ? "alert" : "ok", kind: "recheck", detail: summary });
    if (f && !result.reproduced) await ctx.runMutation(internal.runs.markFixed, { id: f._id, fixed: true });
    await ctx.runMutation(internal.runs.setAgentState, { id: runId, agent, state: "done", summary: result.reproduced ? "Fix did not hold" : "Fix verified" });
    await ctx.runMutation(internal.runs.patchRun, { id: runId, patch: { verdict: result.reproduced ? "needs_changes" : "safe", confidence: result.reproduced ? 90 : 85, verdictReason: result.reproduced ? "The attack still works after the fix." : "The original attack no longer works against the fix." } });
  } else if (m === "fix") {
    const finding = run.findingId ? await ctx.runQuery(internal.runs.getFinding, { id: run.findingId }) : null;
    const diff = await rn<{ patch: string; stat: string; files: string[] }>(name, ["diff"]);
    if (!diff.ok || !diff.files?.length) throw new Error("Kintsugi made no changes");
    await say(ctx, runId, `Patch written: ${diff.files.join(", ")}`, { agent, kind: "patch", detail: diff.stat });
    await ctx.runMutation(internal.runs.patchRun, { id: runId, patch: { patch: diff.patch } });
    const test = await rn<{ ok: boolean; passed?: number | null; skipped?: boolean }>(name, ["test"], undefined, 360_000);
    await say(ctx, runId, test.skipped ? "No test command to confirm the patch" : test.ok ? `Tests pass${test.passed != null ? ` (${test.passed})` : ""}` : "Tests fail with the patch", { agent, level: test.ok || test.skipped ? "ok" : "alert", kind: "tests" });
    if (!test.ok && !test.skipped) throw new Error("The patch breaks the tests, so no pull request was opened.");

    const branch = `highcastle/fix-${String(runId).slice(-6)}`;
    const body = `Automated fix proposed by HighCastle's Kintsugi.\n\n**Finding:** ${finding?.title ?? "security issue"}\n\n**What changed:** ${summary}\n\nGenerated in an isolated sandbox. A human must review before merging.\n\n<details><summary>Fix guarantee</summary>\n\n${finding?.fixGuarantee ?? ""}\n\n</details>`;
    const pr = await rn<{ url: string; number: number }>(name, ["openfix"], JSON.stringify({ repo: run.repoFullName, base: run.headRef ?? run.baseRef ?? "main", branch, title: `fix: ${result.title}`.slice(0, 120), body }));
    if (!pr.ok) throw new Error(pr.error || "Opening the fix pull request failed");
    await say(ctx, runId, `Fix pull request #${pr.number} opened`, { agent, level: "ok", kind: "fix_pr", detail: pr.url });
    await ctx.runMutation(internal.runs.patchRun, { id: runId, patch: { fixPrUrl: pr.url, verdict: "safe", confidence: 80, verdictReason: "Fix pull request opened, awaiting a re-attack." } });
    if (finding) await ctx.runMutation(internal.runs.markFixed, { id: finding._id, fixed: false, fixPrUrl: pr.url });
    await ctx.runMutation(internal.runs.setAgentState, { id: runId, agent, state: "done", summary: `Fix PR #${pr.number}` });
    await ctx.runMutation(internal.runs.propose, { runId, from: "kintsugi", to: "nyx", kind: "fix_check", reason: "The fix is open. Send Nyx to attack it again in a fresh Sprite?", estUsd: ESTIMATE_USD.nyx, findingId: finding?._id, auto: false });
  }

  await next(ctx, runId, agent);
}

/** After an agent finishes: the next planned agent, or the conclusion. */
async function next(ctx: ActionCtx, runId: Id<"runs">, after: AgentId) {
  const run = await getRun(ctx, runId);
  const plan = KIND_PLAN[run.kind];
  const rest = plan.slice(plan.indexOf(after) + 1);
  for (const a of rest) {
    if (a === "herald") break;
    if (a === "argus") {
      const fs = await ctx.runQuery(internal.runs.findingsForRun, { runId });
      if (!fs.length) {
        await ctx.runMutation(internal.runs.setAgentState, { id: runId, agent: "argus", state: "skipped" });
        continue;
      }
    }
    await ctx.scheduler.runAfter(0, internal.pipeline.agentStage, { runId, agent: a });
    return;
  }
  await ctx.scheduler.runAfter(0, internal.pipeline.conclude, { runId });
}

// ---------------------------------------------------------------- conclusion

export const conclude = internalAction({
  args: { runId: v.id("runs") },
  handler: guard(async (ctx, runId) => {
    const run = await getRun(ctx, runId);
    const name = run.spriteName!;
    await ctx.runMutation(internal.runs.patchRun, { id: runId, patch: { state: "reporting" } });
    const fs = await ctx.runQuery(internal.runs.findingsForRun, { runId });
    const hasVerdict = ["detonation", "pentest", "secrets"].includes(run.kind);

    if (hasVerdict) {
      const evidence: EvidenceInput[] = JSON.parse((await ctx.runQuery(internal.pipelineData.evidence, { runId })) || "[]");
      const testsPassed = run.tests ? run.tests.ok : null;
      const d = decide({ evidence, findings: fs.filter((f) => f.status !== "dismissed").map((f) => ({ severity: f.severity, review: f.review, pocReproduced: f.pocReproduced })), testsPassed, timedOut: false, failed: false });
      await say(ctx, runId, `Verdict rule ${d.rule} fired: ${d.reason}`, { kind: "verdict", level: d.verdict === "suspicious" ? "alert" : d.verdict === "safe" ? "ok" : "warn" });
      await ctx.runMutation(internal.runs.patchRun, { id: runId, patch: { verdict: d.verdict, confidence: d.confidence, rule: d.rule, verdictReason: d.reason } });

      // Herald drafts the comment. Posting it needs a click.
      await ctx.runMutation(internal.runs.setAgentState, { id: runId, agent: "herald", state: "working" });
      try {
        const events = await ctx.runQuery(internal.pipelineData.signals, { runId });
        const resp = await llm(name, {
          model: MODEL(),
          messages: [
            { role: "system", content: PROMPTS.herald },
            { role: "user", content: `Verdict: ${d.verdict} (${d.confidence}% confidence, rule ${d.rule}). ${d.reason}\nPull request: #${run.prNumber ?? "n/a"} ${JSON.stringify(run.prTitle ?? "")} by ${run.prAuthor ?? "unknown"}.\nTests: ${run.tests ? (run.tests.ok ? "passed" : "failed") : "none found"}.\nSignals:\n${events}\nFindings:\n${fs.filter((f) => f.status !== "dismissed").map((f) => `- ${f.severity}: ${f.title} (${f.file}:${f.line})`).join("\n") || "none"}` },
          ],
          max_tokens: 700,
          temperature: 0.3,
          usage: { include: true },
        });
        const text = redact(String(resp?.choices?.[0]?.message?.content ?? "").trim());
        const usage = resp?.usage ?? {};
        await ctx.runMutation(internal.runs.addCost, { id: runId, usd: Number(usage.cost ?? 0.005), tokensIn: usage.prompt_tokens ?? 0, tokensOut: usage.completion_tokens ?? 0 });
        if (text) {
          await ctx.runMutation(internal.runs.patchRun, { id: runId, patch: { commentMarkdown: text } });
          await say(ctx, runId, "Herald drafted the pull request comment", { agent: "herald", kind: "comment", level: "ok" });
          if (run.prNumber) await ctx.runMutation(internal.runs.propose, { runId, from: "herald", to: "herald", kind: "comment", reason: `Post Herald's comment on PR #${run.prNumber}?`, estUsd: 0, auto: false });
        }
        await ctx.runMutation(internal.runs.setAgentState, { id: runId, agent: "herald", state: "done", summary: "Comment drafted" });
      } catch (e) {
        await say(ctx, runId, `Herald could not draft a comment: ${String((e as Error).message).slice(0, 160)}`, { agent: "herald", level: "warn", kind: "comment" });
        await ctx.runMutation(internal.runs.setAgentState, { id: runId, agent: "herald", state: "error" });
      }

      // Offer Kintsugi for the most serious confirmed finding.
      const top = ["critical", "high", "medium", "low"].flatMap((s) => fs.filter((f) => f.severity === s && f.review === "confirmed" && f.status === "open"))[0];
      if (top) await ctx.runMutation(internal.runs.propose, { runId, from: "argus", to: "kintsugi", kind: "fix", reason: `${run.agent === "nyx" ? "Nyx" : ROSTER[run.agent].name} found ${fs.length} ${fs.length === 1 ? "issue" : "issues"}. Send Kintsugi to patch "${top.title}"?`, estUsd: ESTIMATE_USD.kintsugi, findingId: top._id, auto: false });
    }

    await sprites.destroy(name);
    await ctx.runMutation(internal.runs.patchRun, { id: runId, patch: { spriteState: "destroyed" } });
    await say(ctx, runId, "Sprite destroyed", { kind: "sprite", level: "ok" });
    await ctx.runMutation(internal.runs.finish, { id: runId, state: "done", ...(hasVerdict ? {} : {}) });
  }),
});

// ---------------------------------------------------------------- Herald posts, on approval

export const postComment = internalAction({
  args: { runId: v.id("runs") },
  handler: async (ctx, { runId }) => {
    try {
      const run = await getRun(ctx, runId);
      if (!run.commentMarkdown || !run.prNumber) return;
      const name = `hc-post-${shortId(6)}`;
      await sprites.create(name);
      try {
        await sprites.exec(name, ["bash", "-lc", "mkdir -p ~/hc"]);
        await sprites.writeFile(name, "/home/sprite/hc/hc-runner.mjs", assets.runner, "0755");
        await sprites.writeFile(name, "/home/sprite/hc/trap.cjs", assets.trap);
        const body = `${run.commentMarkdown}\n\n<sub>Verdict by HighCastle's rule table, not by a model. Examined in a throwaway Fly.io Sprite.</sub>`;
        const r = await rn<{ body: { html_url?: string } }>(name, ["gh", "POST", `/repos/${run.repoFullName}/issues/${run.prNumber}/comments`], JSON.stringify({ body }));
        if (!r.ok) throw new Error(r.error || "GitHub rejected the comment");
        await ctx.runMutation(internal.runs.patchRun, { id: runId, patch: { commentUrl: r.body?.html_url ?? "posted" } });
        await say(ctx, runId, "Herald posted the comment on the pull request", { agent: "herald", level: "ok", kind: "comment", detail: r.body?.html_url });
      } finally {
        await sprites.destroy(name);
      }
    } catch (e) {
      await say(ctx, runId, `Comment was not posted: ${redact(String((e as Error).message)).slice(0, 200)}`, { agent: "herald", level: "warn", kind: "comment" });
    }
  },
});

// ---------------------------------------------------------------- reaper

export const reap = internalAction({
  args: {},
  handler: async (ctx) => {
    const stuck = await ctx.runQuery(internal.pipelineData.stuckRuns, { olderThanMs: 40 * 60_000 });
    for (const r of stuck) await fail(ctx, r._id, new Error("Run exceeded 40 minutes"), true);
  },
});
