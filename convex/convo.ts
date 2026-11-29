import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { agentId } from "./schema";

export const load = internalQuery({
  args: { runId: v.id("runs"), agent: agentId },
  handler: (ctx, { runId, agent }) => ctx.db.query("conversations").withIndex("by_run_agent", (q) => q.eq("runId", runId).eq("agent", agent)).unique(),
});

export const save = internalMutation({
  args: { runId: v.id("runs"), agent: agentId, mode: v.string(), messages: v.string(), steps: v.number(), done: v.boolean() },
  handler: async (ctx, args) => {
    const existing = await ctx.db.query("conversations").withIndex("by_run_agent", (q) => q.eq("runId", args.runId).eq("agent", args.agent)).unique();
    if (existing) await ctx.db.patch(existing._id, args);
    else await ctx.db.insert("conversations", args);
  },
});
