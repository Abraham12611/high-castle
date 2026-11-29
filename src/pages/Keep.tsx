import { Link } from "react-router-dom";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { SEVERITIES } from "../../shared/roster";
import { Heat, Key, SEV_LABEL, VerdictBadge, compact, money, plural } from "../ui";
import { RunRows } from "./Runs";

function Spark({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  return <div className="spark" aria-hidden="true">{values.map((n, i) => <i key={i} className={n ? "" : "z"} style={{ height: `${Math.max(8, (n / max) * 100)}%` }} />)}</div>;
}

function Kpi({ label, value, spark, foot }: { label: string; value: number | string; spark?: number[]; foot: string }) {
  return (
    <div className="kpi">
      <dt>{label}</dt>
      <dd className="kpi-value">{typeof value === "number" ? compact(value) : value}</dd>
      {spark && <dd style={{ margin: 0 }}><Spark values={spark} /></dd>}
      <dd className="kpi-foot">{foot}</dd>
    </div>
  );
}

const versus = (now: number, before: number) => (now === 0 && before === 0 ? "None yet" : `${compact(before)} the 30 days before`);

export function Keep() {
  const o = useQuery(api.runs.overview);
  if (!o) return <div className="page-head"><div><h1 className="page-title">Keep</h1><p className="page-sub"><span className="skeleton" /></p></div></div>;
  const openTotal = SEVERITIES.reduce((s, k) => s + o.openBySeverity[k], 0);
  const maxDay = Math.max(1, ...o.days.map((d) => d.detonations + d.agents));
  const totalVerdicts = Object.values(o.verdicts).reduce((a, b) => a + b, 0);
  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Keep</h1>
          <p className="page-sub">{plural(o.repoCount, "repository", "repositories")} · last 30 days · {o.lifetime.sprites} Sprites created and destroyed</p>
        </div>
        <Key to="/dashboard/runs/new">&gt;_ Start a run</Key>
      </div>

      {o.repoCount === 0 && (
        <p className="notice">No repository is connected yet. <Link to="/dashboard/repos" style={{ color: "var(--gold)" }}>Add one</Link> to send its pull requests to the garrison.</p>
      )}
      {o.active.map((r) => (
        <Link key={r.id} to={`/dashboard/runs/${r.id}`} className="running-strip">
          <span className="blink" />
          <span>{r.kind === "detonation" ? "Detonating" : r.kind.replace("_", " ")} {r.prNumber ? `PR #${r.prNumber} of ` : ""}<strong>{r.repo}</strong> is running</span>
          <span className="go">Watch</span>
        </Link>
      ))}

      <dl className="kpis">
        <Kpi label="Pull requests examined" value={o.now.prs} spark={o.days.map((d) => d.detonations)} foot={versus(o.now.prs, o.before.prs)} />
        <Kpi label="Attacks contained" value={o.now.contained} spark={o.days.map((d) => d.contained)} foot={versus(o.now.contained, o.before.contained)} />
        <Kpi label="Findings" value={o.now.found} spark={o.days.map((d) => d.found)} foot={versus(o.now.found, o.before.found)} />
        <Kpi label="Fixed" value={o.now.fixed} spark={o.days.map((d) => d.fixed)} foot={versus(o.now.fixed, o.before.fixed)} />
      </dl>

      <div className="grid2">
        <section className="panel">
          <div className="panel-head"><h2 className="block-title">Activity</h2><Link to="/dashboard/runs" className="panel-link">All runs</Link></div>
          <div className="activity" role="img" aria-label="Runs per day for the last 30 days">
            {o.days.map((d) => (
              <div key={d.day} className="col" title={`${new Date(d.day).toLocaleDateString()}: ${d.detonations + d.agents} runs`}>
                {Array.from({ length: d.detonations }, (_, i) => <div key={`a${i}`} className="blk" style={{ height: `${Math.max(6, 170 / maxDay - 2)}px` }} />)}
                {Array.from({ length: d.agents }, (_, i) => <div key={`b${i}`} className="blk deep" style={{ height: `${Math.max(6, 170 / maxDay - 2)}px` }} />)}
              </div>
            ))}
          </div>
          <div className="legend"><span><i />PR detonations</span><span><i className="d" />Agent runs</span></div>
        </section>
        <section className="panel">
          <div className="panel-head"><h2 className="block-title">Open findings</h2><Link to="/dashboard/findings" className="panel-link">All findings</Link></div>
          <p className="open-total"><span className="open-total-n">{openTotal}</span> open</p>
          <div className="strip" aria-hidden="true">
            {SEVERITIES.flatMap((s) => Array.from({ length: o.openBySeverity[s] }, (_, i) => <i key={s + i} style={{ background: `var(--${s === "critical" ? "crit" : s === "medium" ? "med" : s})` }} />))}
          </div>
          <ul className="sev-list">
            {SEVERITIES.map((s) => (
              <li key={s}><Heat severity={s} /><span>{SEV_LABEL[s]}</span><span className="n">{o.openBySeverity[s]}</span></li>
            ))}
          </ul>
        </section>
      </div>

      <div className="grid2 grid-even">
        <section className="panel">
          <div className="panel-head"><h2 className="block-title">Needs attention</h2><Link to="/dashboard/findings" className="panel-link">All critical and high</Link></div>
          {o.attention.length === 0 ? <p className="panel-empty">Nothing critical or high is open.</p> : (
            <ul className="rows">
              {o.attention.map((f) => (
                <li key={f._id} className="row">
                  <Link to={`/dashboard/findings/${f._id}`} className="mini-row"><Heat severity={f.severity} /><span className="main"><span className="t">{f.title}</span><span className="s">{f.repoFullName}</span></span></Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel">
          <div className="panel-head"><h2 className="block-title">Recent runs</h2><Link to="/dashboard/runs" className="panel-link">History</Link></div>
          {o.recent.length === 0 ? <p className="panel-empty">No runs yet. Start one, or open a pull request on a connected repository.</p> : <RunRows runs={o.recent} compact />}
        </section>
      </div>

      {totalVerdicts > 0 && (
        <section className="panel">
          <div className="panel-head"><h2 className="block-title">Verdicts</h2></div>
          <div style={{ display: "flex", gap: "1.5rem", flexWrap: "wrap" }}>
            {(["safe", "needs_changes", "suspicious", "inconclusive"] as const).map((v) => <span key={v} style={{ display: "inline-flex", gap: "0.6rem", alignItems: "center" }}><VerdictBadge verdict={v} /> <b style={{ color: "var(--bright)" }}>{o.verdicts[v]}</b></span>)}
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-head"><h2 className="block-title">Most exposed</h2><Link to="/dashboard/repos" className="panel-link">All {plural(o.repoCount, "repository", "repositories")}</Link></div>
        {o.exposed.length === 0 ? <p className="panel-empty">No repository has anything open.</p> : (
          <ul className="rows">
            {o.exposed.map((r) => (
              <li key={r.id} className="row">
                <Link to="/dashboard/repos" className="mini-row">
                  <span className="t"><span className="repo-owner">{r.fullName.split("/")[0]}/</span>{r.fullName.split("/")[1]}</span>
                  <span className="tally">{SEVERITIES.filter((s) => r.open[s]).map((s) => <span key={s}><Heat severity={s} />{r.open[s]}</span>)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="dim" style={{ marginTop: "2rem", fontSize: "0.8rem" }}>Spend this month: {money(o.now.spend)}</p>
    </>
  );
}
