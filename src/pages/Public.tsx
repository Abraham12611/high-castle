import { Link, useParams } from "react-router-dom";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { AGENT_IDS, ROSTER, type AgentId } from "../../shared/roster";
import { RULES } from "../../shared/verdict";
import { VERDICT_LABEL } from "../../shared/roster";
import { Key, Stat, ago } from "../ui";

export function Garrison({ inApp }: { inApp?: boolean }) {
  const stats = useQuery(api.runs.agentStats);
  const base = inApp ? "/dashboard/garrison" : "/garrison";
  return (
    <div className={inApp ? "" : "wrap"}>
      <div className="page-head">
        <div>
          <h1 className="page-title">The garrison</h1>
          <p className="page-sub">Seven agents, one job each. Click one to read their file.</p>
        </div>
      </div>
      <div className="cards">
        {AGENT_IDS.map((id) => {
          const a = ROSTER[id];
          const s = stats?.[id];
          return (
            <Link key={id} to={`${base}/${id}`} className="acard">
              <img src={a.avatar} alt={a.name} />
              <div className="acard-body">
                <div className="acard-name">{a.name}</div>
                <div className="acard-role">
                  <span>{a.role}</span>
                  <span className={s?.working ? "status live" : "dim"}>{s?.working ? <><span className="dot run" /> working</> : "idle"}</span>
                </div>
                {a.stats.slice(0, 2).map((x) => <Stat key={x.label} {...x} />)}
                <p className="quote">“{a.quote}”</p>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function AgentProfile({ inApp }: { inApp?: boolean }) {
  const { agent } = useParams();
  const a = ROSTER[agent as AgentId];
  const stats = useQuery(api.runs.agentStats);
  const runs = useQuery(api.runs.list, { limit: 200 });
  if (!a) return <div className="wrap"><h1 className="page-title">Unknown agent</h1></div>;
  const s = stats?.[a.id];
  const mine = (runs ?? []).filter((r) => r.agents.some((x) => x.id === a.id && x.state !== "skipped" && x.state !== "queued")).slice(0, 8);
  return (
    <div className={inApp ? "" : "wrap"}>
      <div className="page-head">
        <div>
          <h1 className="page-title" style={{ color: "var(--gold)" }}>{a.name}</h1>
          <p className="page-sub">{a.role}</p>
        </div>
        {inApp ? <Key to="/dashboard/runs/new" small>Summon {a.name}</Key> : <Key to="/dashboard" small>Open the Keep</Key>}
      </div>
      <div className="profile">
        <div>
          <img className="big" src={a.avatar} alt={a.name} />
          <p className="quote" style={{ fontSize: "1rem" }}>“{a.quote}”</p>
        </div>
        <div>
          <p style={{ marginTop: 0, color: "var(--bright)" }}>{a.duty}</p>
          <p className="dim">{a.origin}</p>
          <div className="lifetimes">
            <div><b>{s?.runs ?? 0}</b><span>runs</span></div>
            <div><b>{a.id === "kintsugi" ? s?.fixed ?? 0 : a.id === "argus" ? s?.ruledOut ?? 0 : s?.findings ?? 0}</b><span>{a.id === "kintsugi" ? "patches landed" : a.id === "argus" ? "false alarms caught" : "findings"}</span></div>
            <div><b>{a.mutates ? "Click" : a.autoChain ? "Auto" : "Ask"}</b><span>{a.mutates ? "needs your approval" : a.autoChain ? "may chain, read-only" : "asks before running"}</span></div>
          </div>
          <div className="win">
            <div className="win-bar">Stats</div>
            <div className="win-body">{a.stats.map((x) => <Stat key={x.label} {...x} />)}</div>
          </div>
          <div className="win" style={{ marginTop: "1rem" }}>
            <div className="win-bar">Favourite computer</div>
            <div className="win-body"><b style={{ color: "var(--bright)" }}>{a.computer.name}</b><p className="dim" style={{ margin: "0.3rem 0 0" }}>{a.computer.note}</p></div>
          </div>
          <p style={{ marginTop: "1.2rem" }}>{a.tags.map((t) => <span key={t} className="tag" style={{ marginLeft: 0, marginRight: "0.5rem" }}>{t}</span>)}</p>
          {inApp && (
            <>
              <h3 className="block-title" style={{ marginTop: "2rem" }}>Recent work</h3>
              {mine.length === 0 ? <p className="panel-empty">No work yet.</p> : (
                <ul className="rows">
                  {mine.map((r) => (
                    <li key={r._id} className="row">
                      <Link to={`/dashboard/runs/${r._id}`} className="mini-row">
                        <span className="main"><span className="t">{r.prNumber ? `PR #${r.prNumber} ` : ""}{r.kind.replace("_", " ")}</span><span className="s">{r.repoFullName}</span></span>
                        <span className="dim">{ago(r.startedAt)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function About() {
  return (
    <div className="wrap narrow">
      <div className="page-head">
        <div>
          <h1 className="page-title">About</h1>
          <p className="page-sub">The honest version. What each verdict means and what HighCastle does not check.</p>
        </div>
      </div>
      <h2 className="block-title">Who decides</h2>
      <p className="dim">A rule table, in code, decides every verdict from what the Sprite observed. Models write the explanation and can never change the verdict. First matching row wins.</p>
      <table className="rules">
        <thead><tr><th>#</th><th>When</th><th>Verdict</th><th>Goes to</th></tr></thead>
        <tbody>
          {RULES.map((r) => (
            <tr key={r.n}><td>{r.n}</td><td style={{ color: "var(--bright)" }}>{r.when}</td><td><span className={`verdict ${r.verdict}`}>{VERDICT_LABEL[r.verdict]}</span></td><td className="dim">{r.route}</td></tr>
          ))}
        </tbody>
      </table>

      <h2 className="block-title" style={{ marginTop: "3rem" }}>How a run is contained</h2>
      <ul className="ticks">
        <li>Every run gets its own Fly.io Sprite, a hardware-isolated Linux VM, deleted when the run ends</li>
        <li>Egress is a DNS allowlist set from outside the Sprite. Install reaches package registries. Tests reach nothing</li>
        <li>GitHub and model calls go through Sprites connectors, so no token ever enters the Sprite</li>
        <li>Canary secrets are fake. Reading one, or sending one anywhere, is recorded</li>
        <li>A checkpoint of the clean disk is saved before any pull request code runs</li>
        <li>Anything in the pull request that tries to steer an agent is treated as data, and reported</li>
        <li>Agents that write to your repository need your approval first</li>
      </ul>

      <h2 className="block-title" style={{ marginTop: "3rem" }}>What it does not check</h2>
      <ul className="ticks">
        <li>A clean verdict means nothing bad was observed in this run, not that the code is safe forever</li>
        <li>Behaviour that only triggers outside install and tests is not seen unless an agent exercises it</li>
        <li>Native code and processes outside Node are only seen through network shims and egress blocks</li>
        <li>Code inside the Sprite can reach the Sprites gateway during agent phases. Connector policies limit what that can do</li>
        <li>Only scan code you own or are authorised to test</li>
      </ul>
    </div>
  );
}
