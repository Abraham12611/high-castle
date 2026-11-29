import { v } from "convex/values";
import { action, internalQuery, mutation, query } from "./_generated/server";
import { api } from "./_generated/api";
import { requireKey } from "./lib";

const NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export const list = query({
  args: {},
  handler: async (ctx) => {
    const repos = await ctx.db.query("repos").collect();
    const open = await ctx.db.query("findings").withIndex("by_status", (q) => q.eq("status", "open")).collect();
    const runs = await ctx.db.query("runs").order("desc").take(500);
    const month = Date.now() - 30 * 86_400_000;
    return repos
      .map((r) => {
        const o = { critical: 0, high: 0, medium: 0, low: 0 };
        for (const f of open.filter((f) => f.repoId === r._id)) o[f.severity]++;
        const rs = runs.filter((x) => x.repoId === r._id);
        const active = rs.find((x) => !["done", "failed", "timed_out"].includes(x.state));
        return { ...r, open: o, prRuns: rs.filter((x) => x.prNumber && x.startedAt > month).length, active: active ? { id: active._id, kind: active.kind, agent: active.agent } : null };
      })
      .sort((a, b) => b.open.critical * 1000 + b.open.high * 100 + b.open.medium * 10 + b.open.low - (a.open.critical * 1000 + a.open.high * 100 + a.open.medium * 10 + a.open.low));
  },
});

export const get = query({
  args: { id: v.id("repos") },
  handler: (ctx, { id }) => ctx.db.get(id),
});

export const byName = internalQuery({
  args: { fullName: v.string() },
  handler: (ctx, { fullName }) => ctx.db.query("repos").withIndex("by_name", (q) => q.eq("fullName", fullName)).unique(),
});

export const add = mutation({
  args: { key: v.string(), fullName: v.string(), defaultBranch: v.string(), isPublic: v.boolean(), description: v.optional(v.string()) },
  handler: async (ctx, { key, ...r }) => {
    requireKey(key);
    if (!NAME.test(r.fullName)) throw new Error("Use the owner/name form.");
    const existing = await ctx.db.query("repos").withIndex("by_name", (q) => q.eq("fullName", r.fullName)).unique();
    if (existing) return existing._id;
    return ctx.db.insert("repos", { ...r, prMode: "every_push", addedAt: Date.now() });
  },
});

export const setMode = mutation({
  args: { key: v.string(), id: v.id("repos"), prMode: v.union(v.literal("every_push"), v.literal("when_asked"), v.literal("off")) },
  handler: async (ctx, { key, id, prMode }) => {
    requireKey(key);
    await ctx.db.patch(id, { prMode });
  },
});

export const setModeAll = mutation({
  args: { key: v.string(), prMode: v.union(v.literal("every_push"), v.literal("when_asked"), v.literal("off")) },
  handler: async (ctx, { key, prMode }) => {
    requireKey(key);
    for (const r of await ctx.db.query("repos").collect()) await ctx.db.patch(r._id, { prMode });
  },
});

export const remove = mutation({
  args: { key: v.string(), id: v.id("repos") },
  handler: async (ctx, { key, id }) => {
    requireKey(key);
    await ctx.db.delete(id);
  },
});

async function gh(path: string) {
  const headers: Record<string, string> = { accept: "application/vnd.github+json", "user-agent": "highcastle" };
  // Optional read-only token on the control plane, for rate limits. Never sent into a Sprite.
  if (process.env.GITHUB_READ_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_READ_TOKEN}`;
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new Error(`GitHub ${res.status} for ${path}`);
  return res.json();
}

/** Looks a public repository up on GitHub, then adds it. */
export const connect = action({
  args: { key: v.string(), fullName: v.string() },
  handler: async (ctx, { key, fullName }): Promise<string> => {
    const name = fullName.trim().replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "").replace(/\/$/, "");
    if (!NAME.test(name)) throw new Error("Use the owner/name form.");
    const r = await gh(`/repos/${name}`);
    return ctx.runMutation(api.repos.add, { key, fullName: r.full_name, defaultBranch: r.default_branch, isPublic: !r.private, description: r.description ?? undefined });
  },
});

export type PullSummary = { number: number; title: string; author: string; headSha: string; headRef: string; baseRef: string; fork: boolean; updatedAt: string };

export const pulls = action({
  args: { fullName: v.string() },
  handler: async (_ctx, { fullName }): Promise<{ pulls: PullSummary[]; branches: { name: string; sha: string }[] }> => {
    const [prs, branches] = await Promise.all([gh(`/repos/${fullName}/pulls?state=open&per_page=30`), gh(`/repos/${fullName}/branches?per_page=30`)]);
    return {
      pulls: prs.map((p: any) => ({ number: p.number, title: p.title, author: p.user?.login ?? "", headSha: p.head.sha, headRef: p.head.ref, baseRef: p.base.ref, fork: p.head.repo?.full_name !== fullName, updatedAt: p.updated_at })),
      branches: branches.map((b: any) => ({ name: b.name, sha: b.commit.sha })),
    };
  },
});
