import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const agentId = v.union(
  v.literal("warden"),
  v.literal("nyx"),
  v.literal("q"),
  v.literal("magpie"),
  v.literal("argus"),
  v.literal("kintsugi"),
  v.literal("herald"),
);
export const severity = v.union(v.literal("critical"), v.literal("high"), v.literal("medium"), v.literal("low"));
export const verdict = v.union(v.literal("safe"), v.literal("needs_changes"), v.literal("suspicious"), v.literal("inconclusive"));
export const runKind = v.union(
  v.literal("detonation"),
  v.literal("pentest"),
  v.literal("fix"),
  v.literal("fix_check"),
  v.literal("recon"),
  v.literal("secrets"),
);
export const runState = v.union(
  v.literal("queued"),
  v.literal("provisioning"),
  v.literal("armed"),
  v.literal("detonating"),
  v.literal("analysing"),
  v.literal("reporting"),
  v.literal("done"),
  v.literal("failed"),
  v.literal("timed_out"),
);

export default defineSchema({
  repos: defineTable({
    fullName: v.string(),
    defaultBranch: v.string(),
    prMode: v.union(v.literal("every_push"), v.literal("when_asked"), v.literal("off")),
    isPublic: v.boolean(),
    description: v.optional(v.string()),
    addedAt: v.number(),
    lastRunAt: v.optional(v.number()),
    lastRunKind: v.optional(runKind),
  }).index("by_name", ["fullName"]),

  runs: defineTable({
    repoId: v.id("repos"),
    repoFullName: v.string(),
    parentRunId: v.optional(v.id("runs")),
    trigger: v.union(v.literal("pr"), v.literal("manual"), v.literal("handoff"), v.literal("comment")),
    kind: runKind,
    agent: agentId,
    prNumber: v.optional(v.number()),
    prTitle: v.optional(v.string()),
    prAuthor: v.optional(v.string()),
    headSha: v.string(),
    headRef: v.optional(v.string()),
    baseRef: v.optional(v.string()),
    findingId: v.optional(v.id("findings")),
    state: runState,
    verdict: v.optional(verdict),
    confidence: v.optional(v.number()),
    rule: v.optional(v.number()),
    verdictReason: v.optional(v.string()),
    spriteName: v.optional(v.string()),
    spriteState: v.optional(v.union(v.literal("creating"), v.literal("running"), v.literal("destroyed"), v.literal("kept"))),
    checkpoints: v.array(v.object({ id: v.string(), label: v.string(), at: v.number() })),
    counters: v.object({ egressBlocked: v.number(), canaryTouched: v.number(), scriptsFlagged: v.number(), ciTamper: v.number() }),
    tests: v.optional(v.object({ ok: v.boolean(), passed: v.optional(v.number()), failed: v.optional(v.number()), skipped: v.optional(v.boolean()) })),
    agents: v.array(v.object({ id: agentId, state: v.union(v.literal("queued"), v.literal("working"), v.literal("done"), v.literal("error"), v.literal("skipped")), summary: v.optional(v.string()) })),
    costUsd: v.number(),
    tokensIn: v.number(),
    tokensOut: v.number(),
    commentMarkdown: v.optional(v.string()),
    commentUrl: v.optional(v.string()),
    fixPrUrl: v.optional(v.string()),
    patch: v.optional(v.string()),
    error: v.optional(v.string()),
    startedAt: v.number(),
    finishedAt: v.optional(v.number()),
  })
    .index("by_repo", ["repoId"])
    .index("by_state", ["state"])
    .index("by_parent", ["parentRunId"]),

  events: defineTable({
    runId: v.id("runs"),
    agent: v.optional(agentId),
    at: v.number(),
    kind: v.string(),
    level: v.union(v.literal("info"), v.literal("ok"), v.literal("warn"), v.literal("alert")),
    message: v.string(),
    detail: v.optional(v.string()),
  }).index("by_run", ["runId", "at"]),

  /** Agent conversations, so a long agent loop can resume across actions. */
  conversations: defineTable({
    runId: v.id("runs"),
    agent: agentId,
    mode: v.string(),
    messages: v.string(),
    steps: v.number(),
    done: v.boolean(),
  }).index("by_run_agent", ["runId", "agent"]),

  findings: defineTable({
    repoId: v.id("repos"),
    repoFullName: v.string(),
    runId: v.id("runs"),
    agent: agentId,
    prNumber: v.optional(v.number()),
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
    review: v.optional(v.union(v.literal("confirmed"), v.literal("ruled_out"), v.literal("unclear"))),
    reviewCitation: v.optional(v.string()),
    status: v.union(v.literal("open"), v.literal("fixed"), v.literal("dismissed")),
    fixPrUrl: v.optional(v.string()),
    createdAt: v.number(),
    fixedAt: v.optional(v.number()),
  })
    .index("by_run", ["runId"])
    .index("by_status", ["status"]),

  handoffs: defineTable({
    runId: v.id("runs"),
    from: agentId,
    to: agentId,
    kind: v.union(runKind, v.literal("comment")),
    reason: v.string(),
    estUsd: v.number(),
    findingId: v.optional(v.id("findings")),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("declined"), v.literal("auto_approved")),
    createdAt: v.number(),
    decidedAt: v.optional(v.number()),
    childRunId: v.optional(v.id("runs")),
  })
    .index("by_run", ["runId"])
    .index("by_status", ["status"]),

  advisories: defineTable({
    repoId: v.id("repos"),
    repoFullName: v.string(),
    runId: v.id("runs"),
    osvId: v.string(),
    aliases: v.array(v.string()),
    pkg: v.string(),
    version: v.string(),
    severity: v.optional(severity),
    summary: v.string(),
    file: v.optional(v.string()),
    line: v.optional(v.number()),
    reachable: v.optional(v.boolean()),
    state: v.union(v.literal("in_code"), v.literal("installed"), v.literal("resolved")),
    createdAt: v.number(),
  }).index("by_repo", ["repoId"]),
});
