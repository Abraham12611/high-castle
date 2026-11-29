# 10 - Demo Clone Plan (simulated HighCastle)

Purpose: a front-end-only clone that looks and behaves like the real product, filled with believable history, so the demo video can be recorded in minutes while the real service is still being built.

Location: `high-castle/demo-clone/` (self-contained, own `package.json`, no database, no network calls, no secrets). It shares nothing at runtime with the real app. Share only `roster.ts` flavour data and CSS tokens by copying.

Honesty rule: the clone is a recording aid. In the video and README, say which footage is simulated and show at least one real run (20-30 s) from the real app. Fly.io's rules require the submission to be an agent that runs on Sprites with a connector, and judges will check the repo. Never present the clone as the real service.

## Stack

- Vite + React + TypeScript + React Router (fastest, no backend).
- Plain CSS copied from the real app (`highcastle.css`) so visuals match.
- State: a small store (zustand or `useSyncExternalStore`) persisted to `localStorage` so refreshes keep progress. A `?reset=1` query wipes it.
- No UI library. No Tailwind.

## Folder layout

```
demo-clone/
  package.json
  index.html
  src/
    main.tsx
    routes.tsx
    styles/ (tokens.css, app.css copied from real app)
    data/
      org.ts            // org, repos
      roster.ts         // 7 agents + flavour
      history.ts        // 24 past runs, 12 findings, advisories, stats
      scenarios/
        a-malicious-postinstall.ts
        b-idor-and-patch.ts
        c-cve-watch.ts
    sim/
      engine.ts         // scenario player (timers, jitter, emits events)
      store.ts          // runs, findings, handoffs, counters
      clock.ts          // fake "now" for relative times
      speed.ts          // speed multiplier (1x, 2x, 5x) toggled by key `s`
    components/         // NavBar, StatTile, SeverityBars, RunRow, Timeline, AgentCard, HandoffBanner, VerdictBadge, SpritePanel, BlockFill, CodeBlock
    pages/              // see sitemap
  README.md
```

## Pages to include (same URLs as the real app, see `04-sitemap.md`)

Landing `/`, Garrison `/garrison` and `/garrison/:agent`, About `/about`, Dashboard `/dashboard` (Keep), Runs `/dashboard/runs`, Run detail `/dashboard/runs/:id`, New run `/dashboard/runs/new`, Findings and detail, CVEs, Repos, Gatehouse, Settings. Settings may be static.

## Seeded history (make it look used)

Org `lanternjs` (a fictional open source project), 6 repos: `lantern-core`, `lantern-cli`, `lantern-web`, `lantern-plugins`, `lantern-examples`, `lantern-docs (public)`.

Headline numbers (must match the video script):

| Metric | Value |
|--------|-------|
| PRs examined (30 d) | 142 (prior 30 d: 118) |
| Attacks contained | 19 |
| Open findings | 10 (Critical 1, High 3, Medium 4, Low 2) |
| Fixed | 7 (prior: 5) |
| Sprites created and destroyed | 163 |
| Spend this month | $4.86 |
| Runs waiting in Gatehouse | 3 |

History file: at least 24 runs across all types (PR detonation, Pentest, Fix check, Recon), spread over 30 days, with a realistic activity histogram (some zero days). Verdict mix over the last 30 runs: Safe 14, Needs changes 7, Suspicious 6, Inconclusive 3. Use relative times from `clock.ts` (`2 hr. ago`, `yesterday`, `3 days ago`).

Open findings to show (title, repo, file:line, severity):

1. Any signed-in user can read another org's export, `lantern-core`, `src/export/route.ts:77`, Critical
2. Webhook signature is checked after the payload is parsed, `lantern-core`, `src/webhooks/handler.ts:118`, High
3. Plugin loader resolves paths outside the plugin folder, `lantern-plugins`, `src/loader.ts:41`, High
4. Password reset tokens never expire, `lantern-web`, `lib/resets.ts:12`, High
5. Four medium, two low (write short believable titles)

CVE page rows: `CVE-2025-29927` Next.js middleware auth bypass (Critical, new), `CVE-2021-23337` lodash command injection (High), `CVE-2023-45288` net/http2 header flood (Medium). Tabs: In your code 3, Installed 1, Resolved 1.

## The three live scenarios

Each scenario is a list of steps. A step = `{ at: ms, agent, kind, message, data?, delay jitter ±20% }`. The engine plays them with the speed multiplier, writing events into the store, which re-renders Run detail through the same components as the real app.

### Scenario A - Malicious postinstall (Warden → Argus), about 55 s at 1x

Trigger: New run, repo `lantern-cli`, PR #2210 "Add telemetry opt-in helper" by `x0r-fox`, start agent Warden.

| t (s) | Agent | Event |
|-------|-------|-------|
| 0.0 | system | `queued` |
| 1.5 | system | Creating Sprite `hc-run-7c41` |
| 5.0 | system | Sprite ready, applying egress policy (install phase) |
| 7.0 | system | Planting canary secrets (`~/.npmrc`, `~/.ssh/id_rsa`, `.env`) |
| 9.0 | system | Checkpoint `clean` saved (0.9 s) |
| 11.0 | Warden | Fetching PR head via GitHub connector |
| 14.0 | Warden | Installing dependencies |
| 18.0 | Warden | Lifecycle script found: `postinstall: node scripts/setup.js` (flagged) |
| 22.0 | Warden | `setup.js` reads `~/.npmrc` (canary touched) |
| 23.5 | Warden | Outbound request to `telemetry-cdn.xyz` blocked (DNS REFUSED) |
| 26.0 | Warden | Policy switched to no-internet, running tests |
| 33.0 | Warden | 12 / 12 tests pass |
| 34.0 | system | Handoff auto-approved: Warden → Argus (read-only, containment signal) |
| 36.0 | Argus | Reading `scripts/setup.js` |
| 41.0 | Argus | Confirms: reads npm token then POSTs to unknown host. No code path guards it |
| 44.0 | system | Verdict rule 1 fired: canary touched |
| 45.0 | system | **Suspicious · 90%** routed to Gatehouse |
| 47.0 | Herald | Draft comment ready (awaiting approval) |
| 50.0 | system | Sprite destroyed. Run cost $0.03, 44 s of Sprite time |

Counters: Blocked egress 1, Canary touched 1, Scripts flagged 1, Writes outside workspace 0.

### Scenario B - Broken access control, patched (Nyx → Argus → Kintsugi → Nyx), about 2 min at 1x

Trigger: Run on `lantern-core`, PR #2204 "Add org export endpoint", start agent Nyx.

| t (s) | Agent | Event |
|-------|-------|-------|
| 0-10 | system | Same provisioning steps as A |
| 12 | Nyx | Mapping routes (42 routes, 17 auth checks, 6 data stores) |
| 20 | Nyx | Following `orgId` from `route.ts:13` to `export.ts:31` |
| 28 | Nyx | Hypothesis: any member can export any org |
| 36 | Nyx | Writing PoC (curl against localhost:3000) |
| 44 | Nyx | PoC returns 200 with another org's rows. Finding created: High, `src/export/route.ts:77` |
| 46 | system | Handoff auto-approved: Nyx → Argus |
| 50 | Argus | Searching for an ownership check. None found |
| 58 | Argus | Re-running PoC: reproduced. Confirmed, 88% |
| 60 | system | Verdict rule 4 fired. **Needs changes · 88%** |
| 61 | system | **Handoff proposal (pending): Nyx found 1 issue. Send Kintsugi to patch? est. $0.04** |
| (user clicks Approve) | | |
| +2 | Kintsugi | Reading finding guarantee: "export only for members of the owning org" |
| +10 | Kintsugi | Patch written (+6 -1), regression test added |
| +20 | Kintsugi | Tests: 63 / 63 pass |
| +24 | Kintsugi | Fix PR #2211 opened via GitHub connector |
| +26 | system | **Handoff proposal (pending): Re-attack the fix with Nyx?** |
| (user clicks Approve) | | |
| +3 | system | New Sprite `hc-fix-7c42`, clean checkpoint |
| +12 | Nyx | PoC replayed: 404. Attack path closed |
| +14 | system | Finding marked Fixed |
| +16 | Herald | Comment posted on #2204 |

The pause at each pending handoff is the key demo beat. Pressing Approve resumes the player.

### Scenario C - CVE watch (Q → Nyx), about 30 s

Trigger: A toast on the Keep page: "Q: new advisory CVE-2025-29927 matches lantern-web (next@15.1.4)". Click "Send Nyx to check exploitability". Nyx confirms middleware is imported at `middleware.ts:1` and the route is reachable. Finding appears in Findings as Critical.

## Loading and realism rules

- Nothing appears instantly. Pages show block-fill skeletons for 300-700 ms the first time, then render. Lists reveal rows 40 ms apart.
- Timeline rows stream in at scenario times. The current row has a hollow square, completed rows a filled one.
- Sprite panel shows state transitions: `creating → running → destroyed` with an elapsed timer.
- Counters tick up as events arrive.
- Costs and durations accumulate while running.
- Log lines are redacted on screen (`session=████████`), as in the reference UI.
- Keyboard: `s` cycles speed (1x, 2x, 5x), `r` resets, `d` toggles a "demo director" overlay showing the next scenario step so the presenter does not lose their place.
- The active run banner on the Keep page ("Warden is examining PR #2210") appears during a run and links to Run detail.
- Gatehouse count in nav updates live.

## Build tasks (tracker D)

- [ ] D.1 Scaffold Vite app, copy tokens and fonts from real app, add router
- [ ] D.2 `roster.ts` and Garrison pages with profile cards
- [ ] D.3 Seed data (`org`, `history`, advisories) and Keep, Runs, Findings, CVEs, Repos pages
- [ ] D.4 Scenario engine, store, speed control
- [ ] D.5 Run detail page (timeline, counters, Sprite panel, verdict badge, handoff banner)
- [ ] D.6 Scenario A
- [ ] D.7 Scenario B including the two Approve pauses
- [ ] D.8 Scenario C and Gatehouse
- [ ] D.9 Landing page and About page, rehearsal pass with the video script

Suggested order for recording readiness: D.1, D.3, D.4, D.5, D.6, D.7, D.2, D.9. A and B alone are enough for the video.
