import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { VERDICT_LABEL, type Severity, type Verdict, ROSTER, type AgentId } from "../shared/roster";

export const SEV_LABEL: Record<Severity, string> = { critical: "Critical", high: "High", medium: "Medium", low: "Low" };

export function ago(ts: number | undefined | null): string {
  if (!ts) return "";
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min. ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hr. ago`;
  const d = Math.floor(s / 86400);
  if (d === 1) return "yesterday";
  if (d < 14) return `${d} days ago`;
  return `${Math.floor(d / 7)} wk. ago`;
}
export const money = (n: number) => `$${n.toFixed(2)}`;
export const compact = (n: number) => (n >= 10000 ? `${(n / 1000).toFixed(1)}k` : String(n));
export const plural = (n: number, a: string, b = a + "s") => `${n} ${n === 1 ? a : b}`;
export function dur(ms: number | undefined) {
  if (!ms) return "";
  const s = Math.round(ms / 1000);
  return s < 90 ? `${s} s` : `${Math.round(s / 60)} min`;
}

export function Heat({ severity }: { severity: Severity }) {
  return (
    <span className={`heat ${severity}`} aria-hidden="true">
      <i /><i /><i /><i />
    </span>
  );
}
export function Sev({ severity }: { severity: Severity }) {
  return (
    <span className={`sev-label sev-text ${severity}`}>
      <Heat severity={severity} /> {SEV_LABEL[severity]}
    </span>
  );
}

export function VerdictBadge({ verdict, confidence, big }: { verdict: Verdict; confidence?: number; big?: boolean }) {
  return (
    <span className={`verdict ${verdict} ${big ? "big" : ""}`}>
      {VERDICT_LABEL[verdict]}
      {confidence ? <span style={{ fontWeight: 400 }}>· {confidence}%</span> : null}
    </span>
  );
}

export function Key({ children, to, onClick, variant = "primary", small, disabled, href }: { children: ReactNode; to?: string; onClick?: () => void; variant?: "primary" | "secondary"; small?: boolean; disabled?: boolean; href?: string }) {
  const cls = `key key-${variant} ${small ? "key-small" : ""}`;
  const face = <span className="key-face">{children}</span>;
  if (to) return <Link to={to} className={cls}>{face}</Link>;
  if (href) return <a href={href} target="_blank" rel="noreferrer" className={cls}>{face}</a>;
  return <button className={cls} onClick={onClick} disabled={disabled}>{face}</button>;
}

export function AgentChip({ id }: { id: AgentId }) {
  const a = ROSTER[id];
  return (
    <Link to={`/garrison/${id}`} className="chip">
      <img src={a.avatar} alt="" />
      {a.name}
    </Link>
  );
}

export function Stat({ label, value }: { label: string; value: number }) {
  const on = Math.round(value / 10);
  return (
    <div className="stat">
      <span>{label}</span>
      <span className="bar">{Array.from({ length: 10 }, (_, i) => <i key={i} className={i < on ? "on" : ""} />)}</span>
      <span>{value}</span>
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { id: T; label: string; count?: number }[] }) {
  return (
    <div className="tabs" role="tablist">
      {items.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} className={`tab ${value === t.id ? "on" : ""}`} onClick={() => onChange(t.id)}>
          {t.label}
          {t.count !== undefined && <span className="c">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function SiteHeader() {
  return (
    <header className="wrap site-header">
      <Link to="/" className="brand">
        <img src="/brand/logo.svg" alt="" />
        HighCastle
      </Link>
      <nav className="nav">
        <Link to="/garrison">Garrison</Link>
        <Link to="/about">About</Link>
        <a href="https://github.com/Abraham12611/high-castle" target="_blank" rel="noreferrer">Open source</a>
        <Key to="/dashboard" small>Keep</Key>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="wrap footer">
      <div>
        <img src="/brand/logo.svg" alt="" width={36} height={36} style={{ imageRendering: "pixelated" }} />
        <p style={{ color: "var(--bright)", fontWeight: 600, marginBottom: 4 }}>Run the pull request before you trust it.</p>
        <p className="dim" style={{ margin: 0 }}>Seven AI security agents, each in a throwaway Fly.io Sprite. Only scan code you own or are authorised to test.</p>
      </div>
      <div><h4>Product</h4><Link to="/garrison">The garrison</Link><Link to="/about">How verdicts work</Link><Link to="/dashboard">Dashboard</Link></div>
      <div><h4>Open source</h4><a href="https://github.com/Abraham12611/high-castle">Source (AGPL-3.0)</a><a href="https://fly.io/sprites/">Fly.io Sprites</a></div>
      <div><h4>Built with</h4><a href="https://fly.io/hacksgiving/">Hacksgiving 2026</a><a href="https://www.convex.dev">Convex</a></div>
    </footer>
  );
}

/** Operator key: kept in this browser only, sent with every write. */
const KEY = "hc-operator-key";
export function getKey() {
  return localStorage.getItem(KEY) ?? "";
}
export function useOperatorKey() {
  const [key, setKey] = useState(getKey());
  useEffect(() => {
    const on = () => setKey(getKey());
    window.addEventListener("hc-key", on);
    return () => window.removeEventListener("hc-key", on);
  }, []);
  return [key, (k: string) => { localStorage.setItem(KEY, k); window.dispatchEvent(new Event("hc-key")); }] as const;
}

let toastTimer: number | undefined;
export function toast(message: string) {
  window.dispatchEvent(new CustomEvent("hc-toast", { detail: message }));
}
export function Toaster() {
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const on = (e: Event) => {
      setMsg((e as CustomEvent<string>).detail);
      window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => setMsg(""), 5000);
    };
    window.addEventListener("hc-toast", on);
    return () => window.removeEventListener("hc-toast", on);
  }, []);
  return msg ? <div className="toast" role="status">{msg}</div> : null;
}

export function errText(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  const data = (e as { data?: unknown })?.data;
  if (typeof data === "string") return data;
  return m.replace(/^\[CONVEX [^\]]*\]\s*/, "").replace(/\s*Called by client.*$/s, "").replace(/^Uncaught (Convex)?Error:\s*/, "").slice(0, 240);
}

export function DashNav({ gatehouse }: { gatehouse?: number }) {
  const items: [string, string][] = [["/dashboard", "Keep"], ["/dashboard/runs", "Runs"], ["/dashboard/findings", "Findings"], ["/dashboard/cves", "CVEs"], ["/dashboard/repos", "Repos"], ["/dashboard/garrison", "Garrison"], ["/dashboard/gatehouse", "Gatehouse"], ["/dashboard/settings", "Settings"]];
  return (
    <nav className="dash-nav" aria-label="Dashboard">
      {items.map(([to, label]) => (
        <NavLink key={to} to={to} end={to === "/dashboard"} className={({ isActive }) => (isActive ? "active" : "")}>
          {label}
          {label === "Gatehouse" && gatehouse ? <span className="badge-n">{gatehouse}</span> : null}
        </NavLink>
      ))}
    </nav>
  );
}
