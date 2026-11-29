import { Link } from "react-router-dom";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { AGENT_IDS, ROSTER } from "../../shared/roster";
import { Key } from "../ui";

export function Landing() {
  const o = useQuery(api.runs.overview);
  const n = o?.lifetime.runs ?? 0;
  return (
    <div className="wrap narrow" style={{ maxWidth: "58rem" }}>
      <section className="hero">
        <h1 className="hero-title">Run the pull request before you trust it.</h1>
        <p className="hero-lede">
          A stranger sends your open source project a pull request. HighCastle runs it inside a throwaway Fly.io Sprite, with the network locked and fake secrets planted, while seven AI security agents attack it, argue with each other, and patch what they prove.
        </p>
        <div className="hero-actions">
          <Key to="/dashboard">Open the Keep</Key>
          <Key to="/garrison" variant="secondary">Meet the garrison</Key>
        </div>
        <div className="hero-art"><img src="/brand/hero.webp" alt="A pixel-art castle on a dark hill with one glowing window" /></div>
        <div className="counter">
          <div className="counter-n">{n.toLocaleString("en-US")}</div>
          <div className="counter-l">runs examined inside throwaway Sprites</div>
        </div>
      </section>

      <section className="section">
        <h2 className="section-title">Tests pass. That is not the same as innocent.</h2>
        <p className="section-lede">AI reviewers read the diff and guess. HighCastle executes the pull request and reports only what it observed.</p>
        <ul className="ticks">
          <li>The code runs in its own hardware-isolated Sprite, deleted when the run ends</li>
          <li>Canary keys are planted. A read, or a send, is caught</li>
          <li>Install gets package registries only. Tests get no network at all</li>
          <li>A rule table in code decides the verdict. The model only writes the prose</li>
          <li>Suspicious pull requests always wait for a person</li>
        </ul>
      </section>

      <section className="section">
        <h2 className="section-title">The garrison</h2>
        <p className="section-lede">Each agent has one job. When one finishes, it can ask the next to continue. Nothing that writes to your repository moves without your click.</p>
        <div className="strip-agents">
          {AGENT_IDS.map((id) => (
            <Link key={id} to={`/garrison/${id}`} title={`${ROSTER[id].name}, ${ROSTER[id].role}`}>
              <img src={ROSTER[id].avatar} alt={ROSTER[id].name} />
            </Link>
          ))}
        </div>
        <div className="cards" style={{ marginTop: "1.5rem" }}>
          {AGENT_IDS.slice(0, 3).map((id) => {
            const a = ROSTER[id];
            return (
              <Link key={id} to={`/garrison/${id}`} className="win" style={{ padding: 0 }}>
                <div className="win-bar">{a.name}</div>
                <div className="win-body">
                  <div className="acard-role"><span>{a.role}</span></div>
                  <p className="dim" style={{ margin: 0, fontSize: "0.85rem" }}>{a.duty}</p>
                  <p className="quote">“{a.quote}”</p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="section">
        <div className="step">
          <div>
            <div className="step-n">01</div>
            <h3>Connect a repository</h3>
            <p>Add the project. Every pull request, from a fork or not, can be sent to Warden.</p>
          </div>
          <div className="win"><div className="win-bar">Connect</div><div className="win-body"><p style={{ margin: 0 }}>▣ lanternjs/lantern-core</p><p className="dim" style={{ margin: "0.4rem 0 0" }}>Pull request reviews: <span style={{ color: "var(--gold)" }}>every push</span></p></div></div>
        </div>
        <div className="step">
          <div className="win"><div className="win-bar">Run · PR #2210</div><div className="win-body">
            <p style={{ margin: 0 }}><span className="dot" /> Sprite hc-run-7c41 ready in 4.2 s</p>
            <p style={{ margin: "0.4rem 0 0" }}><span className="dot fail" /> Blocked: telemetry-cdn.xyz</p>
            <p style={{ margin: "0.4rem 0 0" }}><span className="dot fail" /> Canary touched: ~/.npmrc</p>
            <p style={{ margin: "0.8rem 0 0" }}><span className="verdict suspicious">Suspicious · 95%</span></p>
          </div></div>
          <div>
            <div className="step-n">02</div>
            <h3>Watch it detonate</h3>
            <p>Every step leaves a receipt: the timeline, the containment counters, redacted logs.</p>
          </div>
        </div>
        <div className="step">
          <div>
            <div className="step-n">03</div>
            <h3>Approve the handoff</h3>
            <p>Nyx finds a hole and proves it. Argus tries to disprove it. Then Kintsugi can patch, and Nyx attacks the fix in a fresh Sprite.</p>
          </div>
          <div className="win"><div className="win-bar">Handoff</div><div className="win-body">
            <p style={{ margin: 0, color: "var(--bright)" }}>Nyx found 1 issue. Send Kintsugi to patch?</p>
            <p className="dim" style={{ margin: "0.5rem 0 1rem", fontSize: "0.8rem" }}>est. $0.08</p>
            <Key small>Approve</Key>
          </div></div>
        </div>
      </section>

      <section className="section" style={{ textAlign: "center", paddingBottom: "1rem" }}>
        <h2 className="section-title" style={{ fontSize: "3rem" }}>Hold the castle.</h2>
        <div className="hero-actions" style={{ justifyContent: "center" }}><Key to="/dashboard">Get started</Key></div>
      </section>
    </div>
  );
}
