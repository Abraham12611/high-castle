import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";

const http = httpRouter();

async function verify(secret: string, body: string, header: string | null): Promise<boolean> {
  if (!header?.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  const hex = [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
  const given = header.slice(7);
  if (given.length !== hex.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

/** GitHub webhook: pull_request opened/synchronize starts a detonation on registered repos. */
http.route({
  path: "/github/webhook",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const secret = process.env.GITHUB_WEBHOOK_SECRET;
    if (!secret) return new Response("webhook not configured", { status: 503 });
    const body = await req.text();
    if (!(await verify(secret, body, req.headers.get("x-hub-signature-256")))) return new Response("bad signature", { status: 401 });
    const event = req.headers.get("x-github-event");
    if (event === "ping") return new Response("pong");
    if (event !== "pull_request") return new Response("ignored");
    const p = JSON.parse(body);
    if (!["opened", "synchronize", "reopened"].includes(p.action)) return new Response("ignored");
    const repo = await ctx.runQuery(internal.repos.byName, { fullName: p.repository.full_name });
    if (!repo || repo.prMode !== "every_push") return new Response("repo not enabled");
    await ctx.runMutation(internal.runs.createRunInternal, {
      repoId: repo._id,
      kind: "detonation",
      trigger: "pr",
      prNumber: p.pull_request.number,
      prTitle: String(p.pull_request.title).slice(0, 200),
      prAuthor: p.pull_request.user?.login,
      headSha: p.pull_request.head.sha,
      headRef: p.pull_request.head.ref,
      baseRef: p.pull_request.base.ref,
    });
    return new Response("queued", { status: 202 });
  }),
});

http.route({ path: "/health", method: "GET", handler: httpAction(async () => new Response("ok")) });

export default http;
