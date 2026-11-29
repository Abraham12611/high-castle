import { v } from "convex/values";
import { internalQuery } from "./_generated/server";

/** The evidence array Warden stored on the timeline. */
export const evidence = internalQuery({
  args: { runId: v.id("runs") },
  handler: async (ctx, { runId }) => {
    const events = await ctx.db.query("events").withIndex("by_run", (q) => q.eq("runId", runId)).collect();
    return events.filter((e) => e.kind === "evidence").map((e) => e.detail).filter(Boolean).pop() ?? "[]";
  },
});

/** Human-readable containment signals, for the model to explain. */
export const signals = internalQuery({
  args: { runId: v.id("runs") },
  handler: async (ctx, { runId }) => {
    const events = await ctx.db.query("events").withIndex("by_run", (q) => q.eq("runId", runId)).collect();
    const lines = events.filter((e) => ["egress_blocked", "canary_touched", "script_flagged", "ci_tamper", "tests"].includes(e.kind)).map((e) => `- ${e.message}`);
    return lines.join("\n") || "- none";
  },
});

export const stuckRuns = internalQuery({
  args: { olderThanMs: v.number() },
  handler: async (ctx, { olderThanMs }) => {
    const cutoff = Date.now() - olderThanMs;
    const states = ["queued", "provisioning", "armed", "detonating", "analysing", "reporting"] as const;
    const out = [];
    for (const s of states) out.push(...(await ctx.db.query("runs").withIndex("by_state", (q) => q.eq("state", s)).collect()).filter((r) => r.startedAt < cutoff));
    return out;
  },
});
