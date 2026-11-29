import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { SEVERITIES, ROSTER, type Severity } from "../../shared/roster";
import { Heat, Key, Sev, Tabs, VerdictBadge, SEV_LABEL, ago, errText, getKey, toast } from "../ui";

export function Findings() {
  const all = useQuery(api.findings.list);
  const repos = useQuery(api.repos.list);
  const [tab, setTab] = useState<"open" | "fixed" | "dismissed">("open");
  const [sev, setSev] = useState<Severity[]>([]);
  const [repo, setRepo] = useState("");
  const nav = useNavigate();
  const counts = useMemo(() => ({ open: 0, fixed: 0, dismissed: 0, ...Object.fromEntries(["open", "fixed", "dismissed"].map((s) => [s, (all ?? []).filter((f) => f.status === s).length])) }), [all]);
  const shown = (all ?? []).filter((f) => f.status === tab && (!sev.length || sev.includes(f.severity)) && (!repo || f.repoFullName === repo)).sort((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || b.createdAt - a.createdAt);
  return (
    <>
      <div className="page-head"><div><h1 className="page-title">Findings</h1><p className="page-sub">Only what an agent could show. Each one has an attack path, a proof and a fix prompt.</p></div></div>
      <div className="toolbar">
        <Tabs value={tab} onChange={setTab} items={[{ id: "open", label: "Open", count: counts.open }, { id: "fixed", label: "Fixed", count: counts.fixed }, { id: "dismissed", label: "Dismissed", count: counts.dismissed }]} />
        <div className="filters">
          {SEVERITIES.map((s) => <button key={s} className={`pill ${sev.includes(s) ? "on" : ""}`} onClick={() => setSev(sev.includes(s) ? sev.filter((x) => x !== s) : [...sev, s])}>{SEV_LABEL[s]}</button>)}
          <select className="pill" value={repo} onChange={(e) => setRepo(e.target.value)}><option value="">All repositories</option>{repos?.map((r) => <option key={r._id}>{r.fullName}</option>)}</select>
        </div>
      </div>
      {!all ? <p className="panel-empty">Loading…</p> : shown.length === 0 ? <p className="panel-empty">Nothing {tab} here.</p> : (
        <ul className="rows" style={{ marginTop: "0.5rem" }}>
          {shown.map((f) => (
            <li key={f._id} className="row" onClick={() => nav(`/dashboard/findings/${f._id}`)} style={{ cursor: "pointer" }}>
              <div className="mini-row" style={{ padding: "1.1rem 0" }}>
                <span style={{ width: "6.5rem" }}><Sev severity={f.severity} /></span>
                <span className="main"><Link to={`/dashboard/findings/${f._id}`} className="t">{f.title}</Link><span className="s">{f.repoFullName} {f.file}:{f.line}</span></span>
                <span className="dim">{ago(f.createdAt)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export function FindingDetail() {
  const { id } = useParams();
  const data = useQuery(api.findings.get, { id: id as Id<"findings"> });
  const dismiss = useMutation(api.runs.dismissFinding);
  const [open, setOpen] = useState(false);
  if (data === undefined) return <div className="page-head"><h1 className="page-title">Finding</h1></div>;
  if (!data) return <div className="page-head"><h1 className="page-title">Not found</h1></div>;
  const { finding: f, run } = data;
  return (
    <>
      <div className="page-head">
        <div>
          <p className="crumbs"><Link to="/dashboard/findings">Findings</Link> / {f.repoFullName}{f.prNumber ? ` #${f.prNumber}` : ""}</p>
          <h1 className="page-title" style={{ fontSize: "2.6rem", lineHeight: 1, maxWidth: "24ch" }}>{f.title}</h1>
          <p className="page-sub" style={{ display: "flex", gap: "1rem", alignItems: "center", flexWrap: "wrap" }}>
            <Sev severity={f.severity} /> <span>{f.confidence}% confidence</span>{f.cwe && <span className="tag" style={{ margin: 0 }}>{f.cwe}</span>}
            <span>found by {ROSTER[f.agent].name}</span>{f.status === "fixed" && <span className="verdict safe">Fixed</span>}
            {f.review && <span className={`verdict ${f.review === "confirmed" ? "needs_changes" : "inconclusive"}`}>Argus: {f.review.replace("_", " ")}</span>}
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.75rem" }}>
          {run && f.status === "open" && <Key to={`/dashboard/runs/${run._id}`} variant="secondary">Open the run</Key>}
          {f.status === "open" && <Key variant="secondary" onClick={async () => { if (!getKey()) return toast("Enter the operator key in Settings first."); try { await dismiss({ key: getKey(), id: f._id }); } catch (e) { toast(errText(e)); } }}>Dismiss</Key>}
        </div>
      </div>
      <div className="narrow attack" style={{ maxWidth: "46rem" }}>
        <div className="win">
          <div className="win-bar">{f.file}</div>
          <div className="win-body"><span className="fileref">{f.file}:{f.line}</span></div>
        </div>
        <div className="h-sec">Attack path</div>
        <ol>
          {f.attackPath.map((s, i) => (
            <li key={i}><span className="fileref">{s.file}:{s.line}</span><br />{s.note}{s.code && <pre className="code" style={{ display: "inline-block", margin: "0.4rem 0 0", padding: "0.3rem 0.6rem" }}>{s.code}</pre>}</li>
          ))}
        </ol>
        <div className="h-sec">Preconditions</div><p>{f.preconditions}</p>
        <div className="h-sec">Proof of concept {f.pocReproduced ? <span className="tag">reproduced</span> : <span className="tag">reasoned, not run</span>}</div>
        <pre className="code">{f.poc}</pre>
        {f.pocResult && <pre className="code" style={{ color: "var(--muted)" }}>{f.pocResult}</pre>}
        <div className="h-sec">The fix must guarantee</div><p>{f.fixGuarantee}</p>
        <div className="h-sec">Must not break</div><p>{f.mustNotBreak}</p>
        {f.reviewCitation && (<><div className="h-sec">Argus's note</div><p>{f.reviewCitation}</p></>)}
        <div className="win" style={{ marginTop: "1.5rem" }}>
          <button className="win-bar" style={{ width: "100%", background: "none", border: 0, cursor: "pointer", textAlign: "left" }} onClick={() => setOpen(!open)}>{open ? "▾" : "▸"} Fix prompt for your coding agent</button>
          {open && <div className="win-body"><pre className="code" style={{ margin: 0 }}>{f.fixPrompt}</pre></div>}
        </div>
        {f.fixPrUrl && <p style={{ marginTop: "1.5rem" }}><a href={f.fixPrUrl} target="_blank" rel="noreferrer" style={{ color: "var(--gold)" }}>Fix pull request →</a></p>}
        {run && <p className="dim" style={{ marginTop: "2rem", fontSize: "0.82rem" }}>Found in <Link to={`/dashboard/runs/${run._id}`} style={{ color: "var(--gold)" }}>this run</Link>{run.verdict && <> · <VerdictBadge verdict={run.verdict} confidence={run.confidence} /></>}. Any pending approval to patch it is on that page.</p>}
      </div>
    </>
  );
}

export function Cves() {
  const items = useQuery(api.findings.advisories);
  const [tab, setTab] = useState<"in_code" | "installed" | "resolved">("in_code");
  const [q, setQ] = useState("");
  const shown = (items ?? []).filter((a) => a.state === tab && (!q || `${a.osvId} ${a.aliases.join(" ")} ${a.pkg} ${a.summary}`.toLowerCase().includes(q.toLowerCase())));
  const count = (s: string) => (items ?? []).filter((a) => a.state === s).length;
  return (
    <>
      <div className="page-head">
        <div><h1 className="page-title">CVEs</h1><p className="page-sub">Known vulnerabilities in what your repositories install, checked against OSV by Q.</p></div>
        <input className="field" style={{ width: "18rem" }} placeholder="Search a CVE or package" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="toolbar">
        <Tabs value={tab} onChange={setTab} items={[{ id: "in_code", label: "In your code", count: count("in_code") }, { id: "installed", label: "Installed", count: count("installed") }, { id: "resolved", label: "Resolved", count: count("resolved") }]} />
      </div>
      {!items ? <p className="panel-empty">Loading…</p> : shown.length === 0 ? <p className="panel-empty">Nothing here. Send Q on a run to check a repository.</p> : (
        <ul className="rows">
          {shown.map((a) => (
            <li key={a._id} className="row">
              <div className="mini-row" style={{ padding: "1.1rem 0" }}>
                <span style={{ width: "6.5rem" }}>{a.severity ? <Sev severity={a.severity} /> : <span className="dim">Unrated</span>}</span>
                <span className="main">
                  <span className="t"><b>{a.aliases.find((x) => x.startsWith("CVE")) ?? a.osvId}</b> {a.summary}</span>
                  <span className="s">{a.repoFullName} {a.pkg}@{a.version}{a.file ? ` imported at ${a.file}${a.line ? ":" + a.line : ""}` : ""}</span>
                </span>
                <span className="dim">{ago(a.createdAt)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
