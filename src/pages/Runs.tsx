import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { ROSTER, VERDICT_LABEL, type AgentId } from "../../shared/roster";
import { RULES } from "../../shared/verdict";
import { Heat, Key, Sev, Tabs, VerdictBadge, ago, dur, errText, getKey, money, plural, toast } from "../ui";

type RunRow = Doc<"runs"> & { findingCount: number; topSeverity: "critical" | "high" | "medium" | "low" | null };
const ACTIVE = ["queued", "provisioning", "armed", "detonating", "analysing", "reporting"];
const KIND_LABEL: Record<string, string> = { detonation: "PR review", pentest: "Pentest", fix: "Fix", fix_check: "Fix check", recon: "Recon", secrets: "Secrets" };

function title(r: Doc<"runs">) {
  return r.prNumber ? <>PR #{r.prNumber} <span className="tag">{KIND_LABEL[r.kind]}</span></> : <>{KIND_LABEL[r.kind]}</>;
}

function Outcome({ r }: { r: RunRow }) {
  if (ACTIVE.includes(r.state)) return <span className="status live"><span className="dot run" /> {r.state === "detonating" || r.state === "analysing" ? "Working" : "Starting"}</span>;
  if (r.state === "failed" || r.state === "timed_out") return <span className="status"><span className="dot fail" /> {r.state === "failed" ? "Failed" : "Timed out"}</span>;
  if (r.verdict && r.kind !== "fix") return <VerdictBadge verdict={r.verdict} confidence={r.confidence} />;
  if (r.topSeverity) return <span className="sev-label sev-text" style={{ color: "var(--sand)" }}><Heat severity={r.topSeverity} /> {plural(r.findingCount, "finding")}</span>;
  if (r.fixPrUrl) return <span className="dim">Fix PR opened</span>;
  return <span className="dim">{r.kind === "fix_check" ? "Checked" : "Nothing found"}</span>;
}

export function RunRows({ runs, compact }: { runs: RunRow[]; compact?: boolean }) {
  const nav = useNavigate();
  return (
    <table className="list">
      <tbody>
        {runs.map((r) => (
          <tr key={r._id} className="link" onClick={() => nav(`/dashboard/runs/${r._id}`)}>
            <td style={{ width: 18 }}><span className={`dot ${ACTIVE.includes(r.state) ? "run" : r.state === "failed" ? "fail" : ""}`} /></td>
            <td><Link to={`/dashboard/runs/${r._id}`} className="t">{title(r)}</Link><span className="s">{r.repoFullName}</span></td>
            <td><Outcome r={r} /></td>
            {!compact && <td className="r">{r.costUsd ? money(r.costUsd) : "-"}</td>}
            {!compact && <td className="r">{r.finishedAt ? dur(r.finishedAt - r.startedAt) : ""}</td>}
            <td className="r">{ago(r.startedAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Runs() {
  const [tab, setTab] = useState<"all" | "detonation" | "pentest" | "fix" | "recon">("all");
  const runs = useQuery(api.runs.list, { limit: 200 }) as RunRow[] | undefined;
  const shown = useMemo(() => (runs ?? []).filter((r) => tab === "all" || (tab === "fix" ? r.kind === "fix" || r.kind === "fix_check" : tab === "recon" ? r.kind === "recon" || r.kind === "secrets" : r.kind === tab)), [runs, tab]);
  return (
    <>
      <div className="page-head">
        <div><h1 className="page-title">Runs</h1><p className="page-sub">Every detonation, pentest, fix and fix check, newest first. Open one to see what the agents did.</p></div>
        <Key to="/dashboard/runs/new">Start a run</Key>
      </div>
      <div className="toolbar">
        <Tabs value={tab} onChange={setTab} items={[{ id: "all", label: "All" }, { id: "detonation", label: "PR reviews" }, { id: "pentest", label: "Pentests" }, { id: "fix", label: "Fixes" }, { id: "recon", label: "Recon" }]} />
      </div>
      {!runs ? <p className="panel-empty">Loading…</p> : shown.length === 0 ? <p className="panel-empty">Nothing here yet.</p> : <RunRows runs={shown} />}
    </>
  );
}

// -------------------------------------------------------------------------- detail

export function RunDetail() {
  const { id } = useParams();
  const data = useQuery(api.runs.get, { id: id as Id<"runs"> });
  const decide = useMutation(api.runs.decideHandoff);
  const retry = useMutation(api.runs.retry);
  const nav = useNavigate();
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (data?.events.length) window.dispatchEvent(new Event("hc-run-event"));
  }, [data?.events.length]);

  if (data === undefined) return <div className="page-head"><div><h1 className="page-title">Run</h1><p className="page-sub"><span className="skeleton" /></p></div></div>;
  if (data === null) return <div className="page-head"><h1 className="page-title">Run not found</h1></div>;
  const { run, events, findings, handoffs, chain } = data;
  const live = ACTIVE.includes(run.state);
  const pending = handoffs.filter((h) => h.status === "pending");

  const act = async (hid: Id<"handoffs">, approve: boolean) => {
    if (!getKey()) return toast("Enter the operator key in Settings first.");
    setBusy(hid);
    try {
      const child = await decide({ key: getKey(), id: hid, approve });
      if (child) nav(`/dashboard/runs/${child}`);
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <p className="crumbs">
            {chain.map((c, i) => (
              <span key={c.id}>{i > 0 && " → "}<Link to={`/dashboard/runs/${c.id}`} className={c.id === run._id ? "on" : ""}>{ROSTER[c.agent].name}</Link></span>
            ))}
          </p>
          <h1 className="page-title">{run.prNumber ? `PR #${run.prNumber}` : KIND_LABEL[run.kind]}{run.prNumber && <span className="tag" style={{ fontSize: "0.9rem", verticalAlign: "middle" }}>{KIND_LABEL[run.kind]}</span>}</h1>
          <p className="page-sub">{run.repoFullName}{run.prTitle ? ` · ${run.prTitle}` : ""}{run.prAuthor ? ` · by ${run.prAuthor}` : ""}</p>
        </div>
        <div style={{ textAlign: "right" }}>
          {run.verdict && run.kind !== "fix" ? <VerdictBadge verdict={run.verdict} confidence={run.confidence} big /> : live ? <span className="status live"><span className="dot run" /> {run.state}</span> : null}
          {run.verdictReason && <p className="dim" style={{ margin: "0.5rem 0 0", maxWidth: "26rem", fontSize: "0.82rem" }}>{run.rule ? `Rule ${run.rule}: ` : ""}{run.verdictReason}</p>}
        </div>
      </div>

      {pending.map((h) => (
        <div key={h._id} className="handoff">
          <img src={ROSTER[h.to].avatar} alt="" width={44} height={44} style={{ imageRendering: "pixelated" }} />
          <div className="why">{h.reason}<div className="est">{h.kind === "comment" ? "Posts to GitHub" : `Starts a new Sprite · est. ${money(h.estUsd)}`}</div></div>
          <Key small onClick={() => act(h._id, true)} disabled={busy === h._id}>Approve</Key>
          <Key small variant="secondary" onClick={() => act(h._id, false)} disabled={busy === h._id}>Decline</Key>
        </div>
      ))}

      <div className="counters">
        <div><b className={run.counters.egressBlocked ? "hot" : ""}>{run.counters.egressBlocked}</b><span>Blocked egress</span></div>
        <div><b className={run.counters.canaryTouched ? "hot" : ""}>{run.counters.canaryTouched}</b><span>Canary touched</span></div>
        <div><b className={run.counters.scriptsFlagged ? "hot" : ""}>{run.counters.scriptsFlagged}</b><span>Scripts flagged</span></div>
        <div><b className={run.counters.ciTamper ? "hot" : ""}>{run.counters.ciTamper}</b><span>CI files changed</span></div>
      </div>

      <div className="run-grid">
        <section>
          <h2 className="block-title">Timeline</h2>
          <ul className="timeline" style={{ marginTop: "1rem" }}>
            {events.map((e) => (
              <li key={e._id} className={`tl ${e.level}`}>
                <div className="tl-head">
                  {e.agent && <span className="tl-who">{ROSTER[e.agent].name}</span>}
                  <span className="tl-msg">{e.message}</span>
                  <span className="tl-time">+{((e.at - run.startedAt) / 1000).toFixed(0)}s</span>
                </div>
                {e.detail && e.kind !== "evidence" && <details><summary>receipt</summary><pre className="code">{e.detail}</pre></details>}
              </li>
            ))}
            {live && <li className="tl info"><div className="tl-head"><span className="tl-msg dim"><span className="dot run" /> working…</span></div></li>}
          </ul>
          {run.error && <pre className="code" style={{ borderColor: "var(--crit)" }}>{run.error}</pre>}
          {(run.state === "failed" || run.state === "timed_out") && (
            <Key small variant="secondary" onClick={async () => {
              if (!getKey()) return toast("Enter the operator key in Settings first.");
              try { nav(`/dashboard/runs/${await retry({ key: getKey(), id: run._id })}`); } catch (e) { toast(errText(e)); }
            }}>Retry in a fresh Sprite</Key>
          )}
        </section>

        <aside>
          <div className="win sprite-panel">
            <div className="win-bar">Sprite</div>
            <div className="win-body">
              <dl>
                <dt>Name</dt><dd>{run.spriteName ?? "not created"}</dd>
                <dt>State</dt><dd>{run.spriteState ?? "-"}</dd>
                <dt>Cost</dt><dd>{money(run.costUsd)} · {(run.tokensIn + run.tokensOut).toLocaleString()} tokens</dd>
                {run.tests && (<><dt>Tests</dt><dd>{run.tests.ok ? "passed" : "failed"}{run.tests.passed != null ? ` (${run.tests.passed})` : ""}</dd></>)}
                {run.checkpoints.map((c) => (<span key={c.id} style={{ display: "contents" }}><dt>Checkpoint</dt><dd>{c.id} · {c.label}</dd></span>))}
              </dl>
            </div>
          </div>

          <h3 className="block-title" style={{ marginTop: "2rem", fontSize: "1.5rem" }}>Agents on this run</h3>
          {run.agents.map((a) => (
            <div key={a.id} className="agentrow">
              <img src={ROSTER[a.id].avatar} alt="" />
              <span className="main"><Link to={`/dashboard/garrison/${a.id}`} className="t">{ROSTER[a.id].name}</Link><span className="s">{a.summary ?? ROSTER[a.id].role}</span></span>
              <span className={`status ${a.state === "working" ? "live" : ""}`}><span className={`dot ${a.state === "working" ? "run" : a.state === "done" ? "" : a.state === "error" ? "fail" : "mute"}`} /> {a.state}</span>
            </div>
          ))}

          {findings.length > 0 && (
            <>
              <h3 className="block-title" style={{ marginTop: "2rem", fontSize: "1.5rem" }}>Findings</h3>
              <ul className="rows">
                {findings.map((f) => (
                  <li key={f._id} className="row">
                    <Link to={`/dashboard/findings/${f._id}`} className="mini-row"><Heat severity={f.severity} /><span className="main"><span className="t">{f.title}</span><span className="s">{f.file}:{f.line} · {f.review ?? "unreviewed"}{f.status === "fixed" ? " · fixed" : ""}</span></span></Link>
                  </li>
                ))}
              </ul>
            </>
          )}

          {run.commentMarkdown && (
            <>
              <h3 className="block-title" style={{ marginTop: "2rem", fontSize: "1.5rem" }}>Herald's comment {run.commentUrl && <span className="tag">posted</span>}</h3>
              <pre className="code">{run.commentMarkdown}</pre>
            </>
          )}
          {run.fixPrUrl && <p><a href={run.fixPrUrl} target="_blank" rel="noreferrer" style={{ color: "var(--gold)" }}>Open the fix pull request →</a></p>}
          {run.patch && <details><summary className="dim">Patch</summary><pre className="code">{run.patch}</pre></details>}
          {run.verdict && <p className="dim" style={{ fontSize: "0.78rem", marginTop: "2rem" }}>Verdicts: {RULES.map((r) => `${r.n}=${VERDICT_LABEL[r.verdict]}`).join(", ")}. <Link to="/about" style={{ color: "var(--gold)" }}>The rule table</Link></p>}
        </aside>
      </div>
    </>
  );
}

// -------------------------------------------------------------------------- new run

export function NewRun() {
  const repos = useQuery(api.repos.list);
  const start = useMutation(api.runs.start);
  const loadPulls = useAction(api.repos.pulls);
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [repoId, setRepoId] = useState<string>(params.get("repo") ?? "");
  const [kind, setKind] = useState<"detonation" | "pentest" | "secrets" | "recon">("detonation");
  const [target, setTarget] = useState("");
  const [options, setOptions] = useState<{ pulls: { number: number; title: string; author: string; headSha: string; headRef: string; baseRef: string; fork: boolean }[]; branches: { name: string; sha: string }[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const repo = repos?.find((r) => r._id === repoId);

  useEffect(() => {
    if (!repo) return setOptions(null);
    setLoading(true);
    setTarget("");
    loadPulls({ fullName: repo.fullName }).then(setOptions).catch((e) => toast(errText(e))).finally(() => setLoading(false));
  }, [repo?._id]);

  const go = async () => {
    if (!repo || !target) return;
    if (!getKey()) return toast("Enter the operator key in Settings first.");
    const [t, v] = target.split(":");
    const pull = t === "pr" ? options?.pulls.find((p) => String(p.number) === v) : undefined;
    const branch = t === "br" ? options?.branches.find((b) => b.name === v) : undefined;
    setBusy(true);
    try {
      const id = await start({
        key: getKey(), repoId: repo._id, kind,
        prNumber: pull?.number, prTitle: pull?.title, prAuthor: pull?.author,
        headSha: pull?.headSha ?? branch!.sha, headRef: pull?.headRef ?? branch?.name, baseRef: pull?.baseRef ?? repo.defaultBranch,
      });
      nav(`/dashboard/runs/${id}`);
    } catch (e) {
      toast(errText(e));
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-head"><div><h1 className="page-title">Start a run</h1><p className="page-sub">Pick a repository, what to examine, and who goes first. Each run gets its own Sprite.</p></div></div>
      <div className="narrow" style={{ maxWidth: "36rem" }}>
        <label className="lbl">Repository</label>
        <select className="field" value={repoId} onChange={(e) => setRepoId(e.target.value)}>
          <option value="">Choose…</option>
          {repos?.map((r) => <option key={r._id} value={r._id}>{r.fullName}</option>)}
        </select>
        {repos?.length === 0 && <p className="help">Connect a repository first on the <Link to="/dashboard/repos" style={{ color: "var(--gold)" }}>Repos</Link> page.</p>}

        <label className="lbl">Who goes first</label>
        <select className="field" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
          <option value="detonation">Warden: detonate the pull request (recommended)</option>
          <option value="pentest">Nyx: pentest the code</option>
          <option value="secrets">Magpie: secrets and supply chain</option>
          <option value="recon">Q: check dependencies against OSV</option>
        </select>

        <label className="lbl">What to examine</label>
        <select className="field" value={target} onChange={(e) => setTarget(e.target.value)} disabled={!options}>
          <option value="">{loading ? "Loading from GitHub…" : "Choose a pull request or branch…"}</option>
          {options && <optgroup label="Open pull requests">{options.pulls.map((p) => <option key={p.number} value={`pr:${p.number}`}>#{p.number} {p.title.slice(0, 60)} ({p.author}{p.fork ? ", fork" : ""})</option>)}</optgroup>}
          {options && <optgroup label="Branches">{options.branches.map((b) => <option key={b.name} value={`br:${b.name}`}>{b.name}</option>)}</optgroup>}
        </select>
        <p className="help">Only scan code you own or are authorised to test.</p>
        <div style={{ marginTop: "1.5rem" }}><Key onClick={go} disabled={!repo || !target || busy}>{busy ? "Summoning…" : "Start"}</Key></div>
      </div>
    </>
  );
}
