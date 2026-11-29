import { v } from "convex/values";
import { query } from "./_generated/server";

export const list = query({
  args: {},
  handler: async (ctx) => (await ctx.db.query("findings").order("desc").take(500)).filter((f) => f.review !== "ruled_out" || f.status !== "dismissed"),
});

export const get = query({
  args: { id: v.id("findings") },
  handler: async (ctx, { id }) => {
    const finding = await ctx.db.get(id);
    if (!finding) return null;
    const run = await ctx.db.get(finding.runId);
    const fixRuns = (await ctx.db.query("runs").withIndex("by_repo", (q) => q.eq("repoId", finding.repoId)).order("desc").take(100)).filter((r) => r.findingId === id);
    return { finding, run, fixRuns };
  },
});

export const advisories = query({
  args: {},
  handler: async (ctx) => ctx.db.query("advisories").order("desc").take(300),
});
