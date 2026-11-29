# 04 - Sitemap

Mirrors Sandchest's route layout (`apps/web/src/app/...`). Items marked `[copy]` exist there and need only re-skinning. `[new]` means HighCastle-specific. The demo clone uses the same URLs under `/demo`.

## Public

| Path | Page | Source | Links to |
|------|------|--------|----------|
| `/` | Landing: "Run the pull request before you trust it." Hero with castle pixel art, live counter ("PRs detonated"), garrison strip, how-it-works steps, finding example, footer | [copy] `page.tsx`, `home/` | `/get-started`, `/demo`, `/garrison`, `/docs`, `/about` |
| `/garrison` | Roster of all 7 agents (grid) | [new] | `/garrison/[agent]` |
| `/garrison/[agent]` | Profile: stats, favourite computer, quote, lore, lifetime numbers | [new] | `/dashboard/runs?agent=` |
| `/about` | Honest page: what each verdict means, rule table, what HighCastle does not check | [new] | `/docs` |
| `/docs/[[...slug]]` | Docs: how runs work, Sprites isolation, self-host, API | [copy] | |
| `/get-started` | Connect GitHub, pick repos | [copy] | `/setup`, `/dashboard` |
| `/sign-in` | GitHub sign in | [copy] | `/dashboard` |
| `/demo/*` | Read-only demo mode of the dashboard with seeded data | [copy] `demo/` | `/get-started` |
| `/terms`, `/privacy`, `/acceptable-use` | Legal | [copy] `(legal)` | |

## Dashboard (`/dashboard`)

Top nav: **Keep** (Overview), **Runs**, **Findings**, **CVEs**, **Repos**, **Garrison**, **Gatehouse**, **Settings**. Right side: active agent chip (like "nightjar" in Sandchest) and primary button ("Start a run").

| Path | Page | Source | Contents |
|------|------|--------|----------|
| `/dashboard` | Keep (Overview) | [copy] `overview-view.tsx` | Stat tiles (PRs examined, attacks contained, findings, fixed, spend), banner for active run with "Watch", Activity bar chart, Open findings by severity, Needs attention, Recent runs, Most exposed repos |
| `/dashboard/runs` | Runs list | [copy] `scans/` | Tabs: All, PR detonations, Pentests, Fix checks, Recon. Repo filter. Row = type, repo, state/verdict, cost, duration, age |
| `/dashboard/runs/[id]` | Run detail | [copy] scan detail | Header (PR, verdict, confidence), **Timeline** (each state and agent step with receipt), **Containment counters** (blocked egress, canary touched, scripts flagged), **Agents on this run**, **Findings**, **Logs (redacted)**, **Handoff proposals** (Approve / Decline), **Sprite panel** (name, state, checkpoint, "open console" link) |
| `/dashboard/runs/new` | Start a run | [copy] `scan-launcher.tsx` | Pick repo, PR or branch, pick starting agent (Warden default), budget |
| `/dashboard/findings` | Findings list | [copy] | Tabs: Open, Fixed, Dismissed. Severity filters, repo filter |
| `/dashboard/findings/[id]` | Finding detail | [copy] | Attack path, preconditions, PoC, "fix must guarantee", fix prompt, Argus review, **Send Kintsugi** button, linked fix PR |
| `/dashboard/cves` | CVEs | [copy] `cves/` | Tabs: In your code, Installed, Resolved. Q's matches. Search |
| `/dashboard/repos` | Repos | [copy] | Table: repo, open findings by severity, PR mode, last run |
| `/dashboard/repos/[id]` | Repo detail | [copy] | Threat model (Q), settings, runs, findings |
| `/dashboard/garrison` | Agents (in-app) | [copy] `hacker/`, `recruit/` | Cards with status. Click opens profile drawer |
| `/dashboard/garrison/[agent]` | Agent detail | [new] | Profile card, recent work, settings (model, budget, enabled) |
| `/dashboard/gatehouse` | Approval queue | [new] | All pending handoffs and suspicious verdicts waiting for a human, evidence preview, Approve / Decline |
| `/dashboard/settings` | Settings | [copy] `settings/` | Tabs: General (PR mode: every push / when asked / off, fail checks at severity), Team, Repositories, Agents (enable/disable, auto-chain for read-only), Sprites (org, connectors status, test connection), Account |

## API (`/api`)

| Route | Purpose | Source |
|-------|---------|--------|
| `POST /api/github/webhook` | PR opened/synchronize, issue_comment `/highcastle` | [copy] `api/github` |
| `POST /api/runs` | Create run | [adapt] `api/scans` |
| `GET /api/runs/[id]/events` | SSE timeline | [adapt] `api/feed`, live |
| `POST /api/handoffs/[id]/approve` and `/decline` | Gate | [new] |
| `POST /api/runner/[runId]/event` | Runner callback (signed per-run token) | [new] |
| `GET /api/stats` | Landing counters | [copy] |
| `GET /api/health` | Health | [copy] |
| `/api/mcp`, `/api/v1` | Use from an agent (stretch) | [copy] |

## Relationships

```
Landing ──▶ Get started ──▶ Sign in ──▶ Setup (connect repos) ──▶ Keep
Keep ──▶ Runs ──▶ Run detail ──▶ Finding detail ──▶ (Send Kintsugi) ──▶ new Run (fix check)
Run detail ──▶ Gatehouse (when a handoff or suspicious verdict is pending)
Keep / Runs / Findings ──▶ Garrison ──▶ Agent profile ──▶ Runs filtered by agent
Repos ──▶ Repo detail ──▶ Runs, Findings, threat model
CVEs ──▶ Finding or "Send Nyx to check exploitability" (Q → Nyx handoff)
Landing / Demo ──▶ /about (verdict rules)
```

Every handoff creates a child run linked to its parent so Run detail can show a chain: Warden → Argus → Nyx → Kintsugi → Nyx (fix check).
