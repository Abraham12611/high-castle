import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { SEVERITIES, ROSTER } from "../../shared/roster";
import { Heat, Key, Tabs, VerdictBadge, ago, errText, getKey, toast, useOperatorKey } from "../ui";

const MODES = [["every_push", "Every push"], ["when_asked", "When asked"], ["off", "Off"]] as const;

export function Repos() {
  const repos = useQuery(api.repos.list);
  const connect = useAction(api.repos.connect);
  const setMode = useMutation(api.repos.setMode);
  const remove = useMutation(api.repos.remove);
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!getKey()) return toast("Enter the operator key in Settings first.");
    setBusy(true);
    try {
      await connect({ key: getKey(), fullName: name });
      setName("");
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusy(false);
    }
  };
  const total = (repos ?? []).reduce((s, r) => s + SEVERITIES.reduce((a, k) => a + r.open[k], 0), 0);
  return (
    <>
      <div className="page-head">
        <div><h1 className="page-title">Repos</h1><p className="page-sub">{repos ? `${repos.length} repositories, ${total} open findings. Most exposed first.` : "Loading…"}</p></div>
        <div style={{ display: "flex", gap: "0.6rem" }}>
          <input className="field" style={{ width: "16rem" }} placeholder="owner/name or GitHub URL" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} />
          <Key onClick={add} disabled={!name || busy}>{busy ? "Adding…" : "Add repository"}</Key>
        </div>
      </div>
      {repos?.length === 0 && <p className="panel-empty">No repositories yet. Add a public repository you own or are allowed to test.</p>}
      {repos && repos.length > 0 && (
        <table className="list">
          <thead><tr><th>Repository</th><th>Open findings</th><th>PR reviews, 30 days</th><th>Pull request mode</th><th className="r">Last run</th><th /></tr></thead>
          <tbody>
            {repos.map((r) => (
              <tr key={r._id}>
                <td><span className="t">{r.fullName.split("/")[1]}{r.isPublic && <span className="tag">public</span>}</span><span className="s">{r.fullName.split("/")[0]}</span></td>
                <td>{SEVERITIES.some((s) => r.open[s]) ? <span className="tally" style={{ margin: 0 }}>{SEVERITIES.filter((s) => r.open[s]).map((s) => <span key={s}><Heat severity={s} />{r.open[s]}</span>)}</span> : <span className="dim">Nothing open</span>}</td>
                <td className="dim">{r.prRuns}</td>
                <td>
                  <select className="pill" value={r.prMode} onChange={async (e) => { try { await setMode({ key: getKey(), id: r._id, prMode: e.target.value as "every_push" }); } catch (x) { toast(errText(x)); } }}>
                    {MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </td>
                <td className="r">{r.active ? <Link to={`/dashboard/runs/${r.active.id}`} className="status live"><span className="dot run" /> {ROSTER[r.active.agent].name} working</Link> : r.lastRunAt ? ago(r.lastRunAt) : "Never"}</td>
                <td className="r"><Key small variant="secondary" onClick={() => nav(`/dashboard/runs/new?repo=${r._id}`)}>Run</Key>{" "}<button className="pill" aria-label="Remove" onClick={async () => { if (confirm(`Remove ${r.fullName}?`)) try { await remove({ key: getKey(), id: r._id }); } catch (x) { toast(errText(x)); } }}>×</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

export function Gatehouse() {
  const data = useQuery(api.runs.gatehouse);
  const decide = useMutation(api.runs.decideHandoff);
  const nav = useNavigate();
  const act = async (id: any, approve: boolean) => {
    if (!getKey()) return toast("Enter the operator key in Settings first.");
    try {
      const child = await decide({ key: getKey(), id, approve });
      if (child) nav(`/dashboard/runs/${child}`);
    } catch (e) {
      toast(errText(e));
    }
  };
  return (
    <>
      <div className="page-head"><div><h1 className="page-title">Gatehouse</h1><p className="page-sub">Every handoff and suspicious verdict waiting for a person. Nothing that writes to your repository moves without a click.</p></div></div>
      <h2 className="block-title">Waiting for approval</h2>
      {!data ? <p className="panel-empty">Loading…</p> : data.items.length === 0 ? <p className="panel-empty">No handoffs are waiting.</p> : data.items.map(({ handoff: h, run, finding }) => (
        <div key={h._id} className="handoff">
          <img src={ROSTER[h.to].avatar} alt="" width={44} height={44} style={{ imageRendering: "pixelated" }} />
          <div className="why">{h.reason}<div className="est">{run?.repoFullName}{run?.prNumber ? ` · PR #${run.prNumber}` : ""}{finding ? ` · ${finding.severity}` : ""} · <Link to={`/dashboard/runs/${h.runId}`} style={{ color: "var(--gold)" }}>evidence</Link></div></div>
          <Key small onClick={() => act(h._id, true)}>Approve</Key>
          <Key small variant="secondary" onClick={() => act(h._id, false)}>Decline</Key>
        </div>
      ))}
      <h2 className="block-title" style={{ marginTop: "3rem" }}>Suspicious pull requests</h2>
      {!data ? null : data.suspicious.length === 0 ? <p className="panel-empty">None.</p> : (
        <ul className="rows">
          {data.suspicious.map((r) => (
            <li key={r._id} className="row"><Link to={`/dashboard/runs/${r._id}`} className="mini-row"><span className="main"><span className="t">PR #{r.prNumber} {r.prTitle}</span><span className="s">{r.repoFullName} · by {r.prAuthor}</span></span>{r.verdict && <VerdictBadge verdict={r.verdict} confidence={r.confidence} />}<span className="dim">{ago(r.startedAt)}</span></Link></li>
          ))}
        </ul>
      )}
    </>
  );
}

export function Settings() {
  const [tab, setTab] = useState<"general" | "agents" | "sprites" | "account">("general");
  const [key, setKey] = useOperatorKey();
  const [draft, setDraft] = useState(key);
  const check = useMutation(api.runs.checkKey);
  const setAll = useMutation(api.repos.setModeAll);
  const [mode, setMode] = useState<"every_push" | "when_asked" | "off">("every_push");
  const site = (import.meta.env.VITE_CONVEX_SITE_URL as string | undefined) ?? "";
  return (
    <>
      <div className="page-head"><div><h1 className="page-title">Settings</h1></div></div>
      <div className="toolbar"><Tabs value={tab} onChange={setTab} items={[{ id: "general", label: "General" }, { id: "agents", label: "Agents" }, { id: "sprites", label: "Sprites" }, { id: "account", label: "Operator key" }]} /></div>
      <div className="narrow" style={{ maxWidth: "36rem", marginTop: "1.5rem" }}>
        {tab === "general" && (
          <>
            <h3 className="block-title">Pull request reviews</h3>
            <p className="help">Every push to a pull request is detonated in a Sprite. A review costs what it uses, usually a few cents.</p>
            <div className="filters" style={{ margin: "1rem 0" }}>{MODES.map(([v, l]) => <button key={v} className={`pill ${mode === v ? "on" : ""}`} onClick={() => setMode(v)}>{l}</button>)}</div>
            <Key small onClick={async () => { try { await setAll({ key: getKey(), prMode: mode }); toast("Saved for every repository."); } catch (e) { toast(errText(e)); } }}>Apply to all repositories</Key>
            <h3 className="block-title" style={{ marginTop: "2.5rem" }}>GitHub webhook</h3>
            <p className="help">Add this to your repository, content type JSON, event "Pull requests", with the secret you set as GITHUB_WEBHOOK_SECRET.</p>
            <pre className="code">{site ? `${site}/github/webhook` : "Set VITE_CONVEX_SITE_URL"}</pre>
          </>
        )}
        {tab === "agents" && (
          <>
            <p className="help">Read-only agents may chain on their own. Agents that write to GitHub always wait for you.</p>
            {Object.values(ROSTER).map((a) => (
              <div key={a.id} className="agentrow"><img src={a.avatar} alt="" /><span className="main"><Link to={`/dashboard/garrison/${a.id}`} className="t">{a.name}</Link><span className="s">{a.role}</span></span><span className="dim">{a.mutates ? "needs your click" : a.autoChain ? "auto-chain" : "asks"}</span></div>
            ))}
          </>
        )}
        {tab === "sprites" && (
          <>
            <h3 className="block-title">Where runs happen</h3>
            <ul className="ticks">
              <li>One Fly.io Sprite per run, deleted when it ends</li>
              <li>GitHub and OpenRouter reached through Sprites connectors, no tokens in the Sprite</li>
              <li>Install: package registries only. Tests: no network</li>
              <li>A clean checkpoint is saved before any pull request code runs</li>
            </ul>
            <p className="help">Configure connectors in the Sprites dashboard, and grant them to Sprites named <code>hc-</code> by name prefix. Set GITHUB_CONNECTION_ID and OPENROUTER_CONNECTION_ID on the Convex deployment.</p>
          </>
        )}
        {tab === "account" && (
          <>
            <h3 className="block-title">Operator key</h3>
            <p className="help">Starting runs, approving handoffs and editing repositories need the key set as HC_ADMIN_KEY on the deployment. It stays in this browser.</p>
            <label className="lbl">Key</label>
            <input className="field" type="password" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="paste the operator key" />
            <div style={{ marginTop: "1rem", display: "flex", gap: "0.6rem" }}>
              <Key onClick={async () => { try { await check({ key: draft }); setKey(draft); toast("Key accepted."); } catch (e) { toast(errText(e)); } }}>Save</Key>
              {key && <Key variant="secondary" onClick={() => { setKey(""); setDraft(""); }}>Forget</Key>}
            </div>
          </>
        )}
      </div>
    </>
  );
}
