import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query, type MutationCtx } from "./_generated/server";
import { agentId, runKind, severity, verdict } from "./schema";
import { requireKey } from "./lib";
import { ROSTER, type AgentId } from "../shared/roster";

type RunKind = Doc<"runs">["kind"];

export const KIND_AGENT: Record<RunKind, AgentId> = {
  detonation: "warden",
  pentest: "nyx",
  fix: "kintsugi",
  fix_check: "nyx",
  recon: "q",
  secrets: "magpie",
};

/** Which agents take part in each kind of run, in order. Argus always reviews findings. */
export const KIND_PLAN: Record<RunKind, AgentId[]> = {
  detonation: ["warden", "argus", "herald"],
  pentest: ["nyx", "argus", "herald"],
  fix: ["kintsugi"],
  fix_check: ["nyx"],
  recon: ["q"],
  secrets: ["magpie", "argus", "herald"],
};

// ------------------------------------------------------------------ reads

export const list = query({
  args: { kind: v.optional(runKind), repoId: v.optional(v.id("repos")), limit: v.optional(v.number()) },
  handler: async (ctx, { kind, repoId, limit }) => {
    const base = repoId ? ctx.db.query("runs").withIndex("by_repo", (q) => q.eq("repoId", repoId)) : ctx.db.query("runs");
    const runs = await base.order("desc").take(limit ?? 200);
    const filtered = kind ? runs.filter((r) => r.kind === kind) : runs;
    return Promise.all(
      filtered.map(async (r) => ({
        ...r,
        findingCount: (await ctx.db.query("findings").withIndex("by_run", (q) => q.eq("runId", r._id)).collect()).length,
        topSeverity: topSeverity(await ctx.db.query("findings").withIndex("by_run", (q) => q.eq("runId", r._id)).collect()),
      })),
    );
  },
});

export const get = query({
  args: { id: v.id("runs") },
  handler: async (ctx, { id }) => {
    const run = await ctx.db.get(id);
    if (!run) return null;
    const [events, findings, handoffs, children] = await Promise.all([
      ctx.db.query("events").withIndex("by_run", (q) => q.eq("runId", id)).collect(),
      ctx.db.query("findings").withIndex("by_run", (q) => q.eq("runId", id)).collect(),
      ctx.db.query("handoffs").withIndex("by_run", (q) => q.eq("runId", id)).collect(),
      ctx.db.query("runs").withIndex("by_parent", (q) => q.eq("parentRunId", id)).collect(),
    ]);
    // Walk up the chain for the breadcrumb.
    const chain: { id: Id<"runs">; agent: AgentId; kind: RunKind }[] = [];
    let cur: Doc<"runs"> | null = run;
    while (cur && chain.length < 10) {
      chain.unshift({ id: cur._id, agent: cur.agent, kind: cur.kind });
      cur = cur.parentRunId ? await ctx.db.get(cur.parentRunId) : null;
    }
    const finding = run.findingId ? await ctx.db.get(run.findingId) : null;
    return { run, events, findings, handoffs, children, chain, finding };
  },
});

export const overview = query({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const DAY = 86_400_000;
    const since = now - 30 * DAY;
    const prior = now - 60 * DAY;
    const runs = await ctx.db.query("runs").order("desc").take(1000);
    const findings = await ctx.db.query("findings").order("desc").take(1000);
    const repos = await ctx.db.query("repos").collect();
    const pending = await ctx.db.query("handoffs").withIndex("by_status", (q) => q.eq("status", "pending")).collect();

    const inWindow = (t: number, a: number, b: number) => t >= a && t < b;
    const window = (a: number, b: number) => {
      const rs = runs.filter((r) => inWindow(r.startedAt, a, b));
      return {
        prs: new Set(rs.filter((r) => r.prNumber).map((r) => `${r.repoId}#${r.prNumber}`)).size,
        contained: rs.reduce((s, r) => s + r.counters.egressBlocked + r.counters.canaryTouched, 0),
        found: findings.filter((f) => inWindow(f.createdAt, a, b)).length,
        fixed: findings.filter((f) => f.fixedAt && inWindow(f.fixedAt, a, b)).length,
        sprites: rs.filter((r) => r.spriteName).length,
        spend: rs.reduce((s, r) => s + r.costUsd, 0),
      };
    };
    const days = Array.from({ length: 30 }, (_, i) => {
      const a = since + i * DAY;
      const rs = runs.filter((r) => inWindow(r.startedAt, a, a + DAY));
      return {
        day: a,
        detonations: rs.filter((r) => r.kind === "detonation").length,
        agents: rs.filter((r) => r.kind !== "detonation").length,
        found: findings.filter((f) => inWindow(f.createdAt, a, a + DAY)).length,
        fixed: findings.filter((f) => f.fixedAt && inWindow(f.fixedAt, a, a + DAY)).length,
        contained: rs.reduce((s, r) => s + r.counters.egressBlocked + r.counters.canaryTouched, 0),
      };
    });
    const open = findings.filter((f) => f.status === "open");
    const openBySeverity = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const f of open) openBySeverity[f.severity]++;
    const verdicts = { safe: 0, needs_changes: 0, suspicious: 0, inconclusive: 0 };
    for (const r of runs.filter((r) => r.verdict && r.startedAt >= since)) verdicts[r.verdict!]++;
    const active = runs.filter((r) => !["done", "failed", "timed_out"].includes(r.state));

    const exposed = repos
      .map((repo) => {
        const o = { critical: 0, high: 0, medium: 0, low: 0 };
        for (const f of open.filter((f) => f.repoId === repo._id)) o[f.severity]++;
        return { id: repo._id, fullName: repo.fullName, open: o, score: o.critical * 1000 + o.high * 100 + o.medium * 10 + o.low };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    return {
      repoCount: repos.length,
      now: window(since, now + 1),
      before: window(prior, since),
      days,
      openBySeverity,
      verdicts,
      active: active.slice(0, 3).map((r) => ({ id: r._id, agent: r.agent, repo: r.repoFullName, prNumber: r.prNumber, kind: r.kind })),
      attention: open.filter((f) => f.severity === "critical" || f.severity === "high").slice(0, 5),
      recent: runs.slice(0, 7).map((r) => ({ ...r, findingCount: findings.filter((f) => f.runId === r._id).length, topSeverity: topSeverity(findings.filter((f) => f.runId === r._id)) })),
      exposed,
      gatehouse: pending.length + runs.filter((r) => r.verdict === "suspicious" && r.state === "done" && !r.commentUrl).length,
      lifetime: {
        runs: runs.length,
        sprites: runs.filter((r) => r.spriteName).length,
        contained: runs.reduce((s, r) => s + r.counters.egressBlocked + r.counters.canaryTouched, 0),
      },
    };
  },
});

export const agentStats = query({
  args: {},
  handler: async (ctx) => {
    const runs = await ctx.db.query("runs").order("desc").take(1000);
    const findings = await ctx.db.query("findings").take(1000);
    const out: Record<string, { runs: number; findings: number; fixed: number; ruledOut: number; working: boolean; lastRunId?: Id<"runs"> }> = {};
    for (const id of Object.keys(ROSTER)) out[id] = { runs: 0, findings: 0, fixed: 0, ruledOut: 0, working: false };
    for (const r of runs) {
      for (const a of r.agents) {
        const s = out[a.id]!;
        if (a.state !== "skipped" && a.state !== "queued") {
          s.runs++;
          s.lastRunId ??= r._id;
        }
        if (a.state === "working") s.working = true;
      }
    }
    for (const f of findings) {
      out[f.agent]!.findings++;
      if (f.status === "fixed") out.kintsugi!.fixed++;
      if (f.review === "ruled_out") out.argus!.ruledOut++;
    }
    return out;
  },
});

export const gatehouse = query({
  args: {},
  handler: async (ctx) => {
    const pending = await ctx.db.query("handoffs").withIndex("by_status", (q) => q.eq("status", "pending")).order("desc").collect();
    const items = await Promise.all(pending.map(async (h) => ({ handoff: h, run: await ctx.db.get(h.runId), finding: h.findingId ? await ctx.db.get(h.findingId) : null })));
    const suspicious = (await ctx.db.query("runs").order("desc").take(300)).filter((r) => r.verdict === "suspicious" && r.state === "done");
    return { items, suspicious };
  },
});

// ------------------------------------------------------------------ writes from the browser

export const start = mutation({
  args: {
    key: v.string(),
    repoId: v.id("repos"),
    kind: runKind,
    prNumber: v.optional(v.number()),
    prTitle: v.optional(v.string()),
    prAuthor: v.optional(v.string()),
    headSha: v.string(),
    headRef: v.optional(v.string()),
    baseRef: v.optional(v.string()),
  },
  handler: async (ctx, { key, ...args }) => {
    requireKey(key);
    return createRun(ctx, { ...args, trigger: "manual" });
  },
});

export const decideHandoff = mutation({
  args: { key: v.string(), id: v.id("handoffs"), approve: v.boolean() },
  handler: async (ctx, { key, id, approve }) => {
    requireKey(key);
    const h = await ctx.db.get(id);
    if (!h || h.status !== "pending") return null;
    await ctx.db.patch(id, { status: approve ? "approved" : "declined", decidedAt: Date.now() });
    await ctx.db.insert("events", { runId: h.runId, at: Date.now(), kind: "handoff", level: approve ? "ok" : "info", message: approve ? `Approved: ${ROSTER[h.to].name} ${h.kind === "comment" ? "posts the comment" : "takes over"}.` : `Declined: ${ROSTER[h.to].name} stands down.` });
    if (!approve) return null;
    return startFromHandoff(ctx, h);
  },
});

export const retry = mutation({
  args: { key: v.string(), id: v.id("runs") },
  handler: async (ctx, { key, id }) => {
    requireKey(key);
    const r = await ctx.db.get(id);
    if (!r) throw new Error("Unknown run");
    if (!["failed", "timed_out"].includes(r.state)) throw new Error("Only failed runs can be retried.");
    return createRun(ctx, {
      repoId: r.repoId, kind: r.kind, trigger: r.trigger, prNumber: r.prNumber, prTitle: r.prTitle, prAuthor: r.prAuthor,
      headSha: r.headSha, headRef: r.headRef, baseRef: r.baseRef, parentRunId: r.parentRunId, findingId: r.findingId,
    });
  },
});

export const dismissFinding = mutation({
  args: { key: v.string(), id: v.id("findings") },
  handler: async (ctx, { key, id }) => {
    requireKey(key);
    await ctx.db.patch(id, { status: "dismissed" });
  },
});

export const checkKey = mutation({
  args: { key: v.string() },
  handler: async (_ctx, { key }) => {
    requireKey(key);
    return true;
  },
});

// ------------------------------------------------------------------ internal

export async function startFromHandoff(ctx: MutationCtx, h: Doc<"handoffs">) {
  const parent = (await ctx.db.get(h.runId))!;
  if (h.kind === "comment") {
    await ctx.scheduler.runAfter(0, internal.pipeline.postComment, { runId: parent._id });
    return null;
  }
  let headSha = parent.headSha;
  let headRef = parent.headRef;
  if (h.kind === "fix_check" && parent.kind === "fix") {
    // Re-attack the fix: the fix branch, in a brand new Sprite.
    headRef = `highcastle/fix-${String(parent._id).slice(-6)}`;
    headSha = headRef;
  }
  const childId = await createRun(ctx, {
    repoId: parent.repoId,
    kind: h.kind,
    prNumber: parent.prNumber,
    prTitle: parent.prTitle,
    prAuthor: parent.prAuthor,
    headSha,
    headRef,
    baseRef: parent.baseRef,
    trigger: "handoff",
    parentRunId: parent._id,
    findingId: h.findingId,
  });
  await ctx.db.patch(h._id, { childRunId: childId });
  return childId;
}

export async function createRun(
  ctx: MutationCtx,
  args: {
    repoId: Id<"repos">;
    kind: RunKind;
    trigger: Doc<"runs">["trigger"];
    prNumber?: number;
    prTitle?: string;
    prAuthor?: string;
    headSha: string;
    headRef?: string;
    baseRef?: string;
    parentRunId?: Id<"runs">;
    findingId?: Id<"findings">;
  },
) {
  const repo = await ctx.db.get(args.repoId);
  if (!repo) throw new Error("Unknown repository");
  const busy = (await ctx.db.query("runs").withIndex("by_state", (q) => q.eq("state", "provisioning")).collect()).length;
  if (busy >= 4) throw new Error("Too many Sprites are starting right now. Try again in a minute.");
  const runId = await ctx.db.insert("runs", {
    ...args,
    repoFullName: repo.fullName,
    agent: KIND_AGENT[args.kind],
    state: "queued",
    checkpoints: [],
    counters: { egressBlocked: 0, canaryTouched: 0, scriptsFlagged: 0, ciTamper: 0 },
    agents: KIND_PLAN[args.kind].map((id) => ({ id, state: "queued" as const })),
    costUsd: 0,
    tokensIn: 0,
    tokensOut: 0,
    startedAt: Date.now(),
  });
  await ctx.db.patch(repo._id, { lastRunAt: Date.now(), lastRunKind: args.kind });
  await ctx.db.insert("events", { runId, at: Date.now(), kind: "state", level: "info", message: `Queued. ${ROSTER[KIND_AGENT[args.kind]].name} is summoned${args.prNumber ? ` for PR #${args.prNumber}` : ""}.` });
  await ctx.scheduler.runAfter(0, internal.pipeline.prepare, { runId });
  return runId;
}

export const createRunInternal = internalMutation({
  args: {
    repoId: v.id("repos"),
    kind: runKind,
    trigger: v.union(v.literal("pr"), v.literal("comment")),
    prNumber: v.optional(v.number()),
    prTitle: v.optional(v.string()),
    prAuthor: v.optional(v.string()),
    headSha: v.string(),
    headRef: v.optional(v.string()),
    baseRef: v.optional(v.string()),
  },
  handler: (ctx, args) => createRun(ctx, args),
});

export const getInternal = internalQuery({ args: { id: v.id("runs") }, handler: (ctx, { id }) => ctx.db.get(id) });

export const findingsForRun = internalQuery({
  args: { runId: v.id("runs") },
  handler: (ctx, { runId }) => ctx.db.query("findings").withIndex("by_run", (q) => q.eq("runId", runId)).collect(),
});

export const getFinding = internalQuery({ args: { id: v.id("findings") }, handler: (ctx, { id }) => ctx.db.get(id) });

export const log = internalMutation({
  args: { runId: v.id("runs"), agent: v.optional(agentId), kind: v.string(), level: v.union(v.literal("info"), v.literal("ok"), v.literal("warn"), v.literal("alert")), message: v.string(), detail: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await ctx.db.insert("events", { ...args, at: Date.now() });
  },
});

export const patchRun = internalMutation({
  args: { id: v.id("runs"), patch: v.any() },
  handler: async (ctx, { id, patch }) => {
    await ctx.db.patch(id, patch);
  },
});

export const setAgentState = internalMutation({
  args: { id: v.id("runs"), agent: agentId, state: v.union(v.literal("queued"), v.literal("working"), v.literal("done"), v.literal("error"), v.literal("skipped")), summary: v.optional(v.string()) },
  handler: async (ctx, { id, agent, state, summary }) => {
    const run = await ctx.db.get(id);
    if (!run) return;
    const agents = run.agents.some((a) => a.id === agent) ? run.agents.map((a) => (a.id === agent ? { ...a, state, summary: summary ?? a.summary } : a)) : [...run.agents, { id: agent, state, summary }];
    await ctx.db.patch(id, { agents });
  },
});

export const addCost = internalMutation({
  args: { id: v.id("runs"), usd: v.number(), tokensIn: v.number(), tokensOut: v.number() },
  handler: async (ctx, { id, usd, tokensIn, tokensOut }) => {
    const run = await ctx.db.get(id);
    if (!run) return;
    await ctx.db.patch(id, { costUsd: run.costUsd + usd, tokensIn: run.tokensIn + tokensIn, tokensOut: run.tokensOut + tokensOut });
  },
});

export const addCheckpoint = internalMutation({
  args: { id: v.id("runs"), checkpoint: v.object({ id: v.string(), label: v.string(), at: v.number() }) },
  handler: async (ctx, { id, checkpoint }) => {
    const run = await ctx.db.get(id);
    if (run) await ctx.db.patch(id, { checkpoints: [...run.checkpoints, checkpoint] });
  },
});

const findingInput = v.object({
  title: v.string(),
  severity,
  confidence: v.number(),
  cwe: v.optional(v.string()),
  file: v.string(),
  line: v.number(),
  attackPath: v.array(v.object({ file: v.string(), line: v.number(), note: v.string(), code: v.optional(v.string()) })),
  preconditions: v.string(),
  poc: v.string(),
  pocResult: v.optional(v.string()),
  pocReproduced: v.boolean(),
  fixGuarantee: v.string(),
  mustNotBreak: v.string(),
  fixPrompt: v.string(),
});

export const addFindings = internalMutation({
  args: { runId: v.id("runs"), agent: agentId, findings: v.array(findingInput) },
  handler: async (ctx, { runId, agent, findings }) => {
    const run = (await ctx.db.get(runId))!;
    const ids: Id<"findings">[] = [];
    for (const f of findings) {
      ids.push(await ctx.db.insert("findings", { ...f, repoId: run.repoId, repoFullName: run.repoFullName, runId, agent, prNumber: run.prNumber, status: "open", createdAt: Date.now() }));
    }
    return ids;
  },
});

export const reviewFinding = internalMutation({
  args: { id: v.id("findings"), review: v.union(v.literal("confirmed"), v.literal("ruled_out"), v.literal("unclear")), citation: v.optional(v.string()), confidence: v.number(), pocReproduced: v.optional(v.boolean()) },
  handler: async (ctx, { id, review, citation, confidence, pocReproduced }) => {
    const f = await ctx.db.get(id);
    if (!f) return;
    await ctx.db.patch(id, {
      review,
      reviewCitation: citation,
      confidence,
      pocReproduced: pocReproduced ?? f.pocReproduced,
      status: review === "ruled_out" ? "dismissed" : f.status,
    });
  },
});

export const markFixed = internalMutation({
  args: { id: v.id("findings"), fixed: v.boolean(), fixPrUrl: v.optional(v.string()) },
  handler: async (ctx, { id, fixed, fixPrUrl }) => {
    await ctx.db.patch(id, fixed ? { status: "fixed", fixedAt: Date.now(), ...(fixPrUrl ? { fixPrUrl } : {}) } : fixPrUrl ? { fixPrUrl } : {});
  },
});

export const propose = internalMutation({
  args: {
    runId: v.id("runs"),
    from: agentId,
    to: agentId,
    kind: v.union(runKind, v.literal("comment")),
    reason: v.string(),
    estUsd: v.number(),
    findingId: v.optional(v.id("findings")),
    auto: v.boolean(),
  },
  handler: async (ctx, { auto, ...h }) => {
    const id = await ctx.db.insert("handoffs", { ...h, status: auto ? "auto_approved" : "pending", createdAt: Date.now(), decidedAt: auto ? Date.now() : undefined });
    await ctx.db.insert("events", {
      runId: h.runId,
      agent: h.from,
      at: Date.now(),
      kind: "handoff",
      level: auto ? "info" : "warn",
      message: auto ? `Handoff auto-approved: ${ROSTER[h.from].name} → ${ROSTER[h.to].name}. ${h.reason}` : `Waiting for you: ${h.reason}`,
    });
    if (auto) {
      const doc = (await ctx.db.get(id))!;
      await startFromHandoff(ctx, doc);
    }
    return id;
  },
});

/** Records a handoff between agents inside one run. No child run, no click needed. */
export const noteHandoff = internalMutation({
  args: { runId: v.id("runs"), from: agentId, to: agentId, reason: v.string() },
  handler: async (ctx, { runId, from, to, reason }) => {
    await ctx.db.insert("handoffs", { runId, from, to, kind: "pentest", reason, estUsd: 0, status: "auto_approved", createdAt: Date.now(), decidedAt: Date.now() });
    await ctx.db.insert("events", { runId, agent: from, at: Date.now(), kind: "handoff", level: "info", message: `Handoff auto-approved: ${ROSTER[from].name} → ${ROSTER[to].name}. ${reason}` });
  },
});

export const addAdvisories = internalMutation({
  args: {
    runId: v.id("runs"),
    items: v.array(v.object({ osvId: v.string(), aliases: v.array(v.string()), pkg: v.string(), version: v.string(), severity: v.optional(severity), summary: v.string(), file: v.optional(v.string()), line: v.optional(v.number()), reachable: v.optional(v.boolean()) })),
  },
  handler: async (ctx, { runId, items }) => {
    const run = (await ctx.db.get(runId))!;
    const existing = await ctx.db.query("advisories").withIndex("by_repo", (q) => q.eq("repoId", run.repoId)).collect();
    for (const a of items) {
      if (existing.some((e) => e.osvId === a.osvId && e.pkg === a.pkg)) continue;
      await ctx.db.insert("advisories", { ...a, repoId: run.repoId, repoFullName: run.repoFullName, runId, state: a.file ? "in_code" : "installed", createdAt: Date.now() });
    }
  },
});

export const finish = internalMutation({
  args: { id: v.id("runs"), state: v.union(v.literal("done"), v.literal("failed"), v.literal("timed_out")), verdict: v.optional(verdict), confidence: v.optional(v.number()), rule: v.optional(v.number()), verdictReason: v.optional(v.string()), error: v.optional(v.string()) },
  handler: async (ctx, { id, ...patch }) => {
    await ctx.db.patch(id, { ...patch, finishedAt: Date.now() });
  },
});

function topSeverity(findings: Doc<"findings">[]) {
  for (const s of ["critical", "high", "medium", "low"] as const) if (findings.some((f) => f.severity === s && f.status !== "dismissed")) return s;
  return null;
}
