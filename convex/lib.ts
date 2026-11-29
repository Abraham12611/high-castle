import { ConvexError } from "convex/values";

/**
 * Every write from the browser carries the operator key. With no HC_ADMIN_KEY configured,
 * nothing can be started or approved (secure by default).
 */
export function requireKey(key: string | undefined) {
  const expected = process.env.HC_ADMIN_KEY;
  if (!expected) throw new ConvexError("HC_ADMIN_KEY is not configured on the deployment.");
  if (!key || key.length !== expected.length) throw new ConvexError("Wrong operator key.");
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ expected.charCodeAt(i);
  if (diff !== 0) throw new ConvexError("Wrong operator key.");
}

const SECRET_PATTERNS: RegExp[] = [
  /gh[pousr]_[A-Za-z0-9]{20,}/g,
  /github_pat_[A-Za-z0-9_]{20,}/g,
  /sk-(or-v1-|ant-|proj-)?[A-Za-z0-9-_]{16,}/g,
  /AKIA[0-9A-Z]{16}/g,
  /npm_[A-Za-z0-9]{20,}/g,
  /xox[baprs]-[A-Za-z0-9-]{10,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /(session|token|password|secret|authorization)(["'\s:=]+)([^\s"',;]{6,})/gi,
];

/** Redacts anything that looks like a credential before it is stored or shown. */
export function redact(text: string, extra: string[] = []): string {
  let out = text;
  for (const s of extra) if (s && s.length >= 6) out = out.split(s).join("████████");
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, (...m) => (m.length > 4 && typeof m[2] === "string" && typeof m[1] === "string" && re.flags.includes("i") ? `${m[1]}${m[2]}████████` : "████████"));
  }
  return out;
}

export function clip(s: string, n = 4000) {
  return s.length > n ? s.slice(0, n) + `\n…(${s.length - n} more)` : s;
}

export function shortId(n = 6) {
  const a = "abcdefghijklmnopqrstuvwxyz0123456789";
  let s = "";
  for (let i = 0; i < n; i++) s += a[Math.floor(Math.random() * a.length)];
  return s;
}
