# 09 - Build Plan and Tracker

Mark tasks `[x]` as they finish and mirror the phase status in `PROGRESS.md`.

## Deadline warning

Hacksgiving submissions close **midnight PST, Sunday Nov 29, 2026**. The reference screenshots are dated Nov 29, so assume under one day remains. Phases 0-2 are the hackathon cut. Everything after is post-hackathon. If time runs out, cut from the bottom of the **Cut line** list, never from the top.

### Cut line (what must exist at submission, in order)

1. A real Sprite is created per PR run and destroyed after. (required)
2. A real Sprites connector is used (GitHub and/or OpenRouter) with no key in the Sprite. (required)
3. Warden runs install and tests in the Sprite under a locked egress policy and records at least one real signal.
4. Verdict from the rule table, shown on a Run detail page.
5. One handoff with a human approve click (Nyx finds, Kintsugi patches).
6. Garrison page with 7 clickable profile cards (can be static data, it is flavour).
7. Dashboard reskinned in the HighCastle look.
8. Public repo with README, licence, NOTICE.
9. Demo video (recorded from the demo clone plus 20-30 s of the real thing).

## Status legend

`[ ]` not started · `[~]` in progress · `[x]` done · `[-]` dropped

---

## Phase 0 - Foundation and spikes (target 2-3 h)

Goal: Sandchest runs locally, branded, and one Sprite call works.

- [ ] 0.1 Create public repo `high-castle`. Add `LICENSE` (AGPL-3.0) and `NOTICE` crediting Sandchest and 0security with commit hashes
- [ ] 0.2 Clone Sandchest and 0security into `base-*`, copy Sandchest into repo root (see `06-reuse-map.md`)
- [ ] 0.3 `bun install`, start dev Postgres, run web app, confirm `/demo` renders
- [ ] 0.4 Rename packages and brand strings. Delete billing, Sandchest art, "abliterated" copy
- [ ] 0.5 Fly signup, `sprite login`, create org token, store in `.env`
- [ ] 0.6 Run the **Spike checklist** in `07-sprites-integration.md`
- [ ] 0.7 Decide golden Sprite versus warm pool from measured create time
- [ ] 0.8 Create GitHub and OpenRouter connectors in the Sprites dashboard, grant `hc-run-` prefix

Exit: a script creates a Sprite, runs a command, calls the GitHub connector, applies a policy, checkpoints, restores, deletes.

## Phase 1 - Vertical slice: Warden on a Sprite (target 3-4 h)

Goal: open a PR on a test repo, see a verdict in the dashboard.

- [ ] 1.1 `packages/workspace/src/sprite.ts` implementing the sandbox interface
- [ ] 1.2 Bootstrap script (installs runner, foxguard, inotify-tools) or golden Sprite
- [ ] 1.3 `hc-runner` minimal: runs install and test commands, writes `events.ndjson`
- [ ] 1.4 Egress policy phases A and B applied from the control plane
- [ ] 1.5 Canary files planted. Event capture for: blocked DNS, canary file access, lifecycle scripts present
- [ ] 1.6 `runs`, `run_events`, `evidence` migrations
- [ ] 1.7 Orchestrator: webhook → run → provision → armed → detonate → verdict → destroy
- [ ] 1.8 `verdict.ts` with rule table and unit tests (one test per rule row)
- [ ] 1.9 Rename Scans to Runs. Run detail shows timeline, counters, verdict badge
- [ ] 1.10 Test repos: `hc-testbed-benign`, `hc-testbed-malicious-postinstall`, `hc-testbed-idor`

Exit: malicious test PR yields `Suspicious`, benign yields `Safe`, both visible in UI with real events.

## Phase 2 - Agents and handoffs (target 4-5 h)

Goal: the product idea works end to end.

- [ ] 2.1 `AgentSpec` loop in `hc-runner` (model via OpenRouter gateway, tool allowlist, step and cost caps)
- [ ] 2.2 `roster.ts` with all 7 agents (flavour data and specs)
- [ ] 2.3 Nyx: finds the IDOR in `hc-testbed-idor`, writes PoC, runs it against localhost in the Sprite
- [ ] 2.4 Argus: confirms or rules out with citation
- [ ] 2.5 Kintsugi: writes patch and regression test, runs tests, pushes branch, opens PR via GitHub connector
- [ ] 2.6 `handoffs` table, `handoff.ts` rules, Approve/Decline API
- [ ] 2.7 Handoff banner on Run detail and `/dashboard/gatehouse`
- [ ] 2.8 Fix check: Nyx re-attacks in a fresh Sprite, finding goes `fixed`
- [ ] 2.9 Herald: PR comment through GitHub connector
- [ ] 2.10 `findings` UI reskin (attack path, PoC, fix prompt)
- [ ] 2.11 Q (light): OSV lookup for dependencies in `package.json`, shows on CVEs page
- [ ] 2.12 Magpie (light): foxguard secret rules plus workflow-file change flag

Exit: IDOR PR → Nyx → Argus → (click) Kintsugi → (click) Nyx fix check → Herald comment, all real.

## Phase 3 - Look, lore, polish (target 3-4 h)

- [ ] 3.1 `highcastle.css` tokens, nav, buttons, tabs, severity bars (see `05-ui-design-system.md`)
- [ ] 3.2 Landing page: hero castle art, counters, garrison strip, how-it-works, finding example
- [ ] 3.3 `/garrison` grid and `/garrison/[agent]` profile pages with stats, quotes, favourite computers
- [ ] 3.4 7 agent avatars and castle logo (generate pixel art)
- [ ] 3.5 `/about` with rule table and honest limits
- [ ] 3.6 Overview tiles, activity chart, needs-attention list wired to real data
- [ ] 3.7 Empty states and loading states (block-fill)
- [ ] 3.8 `/demo` mode seeded (reuse seed JSON from the demo clone)

## Phase 4 - Submission (target 1-2 h, do not skip)

- [ ] 4.1 Deploy control plane (Sprite URL on 8080, or Fly Machine). Smoke test from a clean browser
- [ ] 4.2 README with screenshots, architecture, how Sprites and connectors are used
- [ ] 4.3 Record video from the demo clone (`11-demo-video-script.md`), add 20-30 s of the real run
- [ ] 4.4 Post on X / Bluesky / LinkedIn / Reddit tagging @flydotio
- [ ] 4.5 Submit the form with repo link, demo link, 1-2 sentence description (`12-submission-checklist.md`)

---

## Post-hackathon phases

### Phase 5 - Hardening
- [ ] Per-process attribution of gateway calls (so PR code cannot use connectors)
- [ ] Real `strace`/eBPF based egress and file observation
- [ ] Evals: 19+ seeded attack PRs, CI fails on verdict mismatch
- [ ] Redaction library with tests
- [ ] Rate limits, org quotas, abuse controls
- [ ] Reaper cron and orphan Sprite alarms

### Phase 6 - GitHub App and multi-tenant
- [ ] GitHub App (private repos, installation tokens) via Sandchest `packages/github/app.ts`
- [ ] Teams, roles, invites (Sandchest `invite` pages)
- [ ] Check runs with required status, branch protection guide
- [ ] Billing (re-enable `packages/billing`) with per-run cost display

### Phase 7 - More agents and surfaces
- [ ] Deep scan mode (several Nyx personas: outsider, free-tier abuser, fraudster, insider)
- [ ] Dependency-bump fast path
- [ ] SARIF export, SBOM view (0security `0verse`)
- [ ] MCP server so Claude Code and Cursor can summon agents
- [ ] GitHub Action: `highcastle/run@v1`
- [ ] Slack connector: Herald posts to a channel
- [ ] Agent leveling (stats grow with real results), user-chosen skins

### Phase 8 - Self-hosting and docs
- [ ] Docker compose, Helm chart (0security `deploy/`)
- [ ] Docs site, runbooks, security policy
- [ ] Benchmarks page

## Time budget summary

| Phase | Hours | Cumulative |
|-------|-------|------------|
| 0 | 2-3 | 3 |
| 1 | 3-4 | 7 |
| 2 | 4-5 | 12 |
| 3 | 3-4 | 16 |
| 4 | 1-2 | 18 |

If under 12 hours remain, skip 2.11, 2.12, 3.6 to 3.8 and ship the cut line. The demo clone carries the visual story.
