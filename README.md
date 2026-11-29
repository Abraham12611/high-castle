# HighCastle

> A garrison of AI security agents that guards your open source project from strangers' pull requests. Every agent works inside a throwaway Fly.io Sprite.

Built for Fly.io Hacksgiving 2026 (Nov 23-29, submissions close midnight PST Nov 29).

## Read these in order

| # | File | What it answers |
|---|------|-----------------|
| 00 | [docs/00-overview.md](docs/00-overview.md) | What HighCastle is, who it is for, the open-source PR use case, hackathon fit, scope |
| 01 | [docs/01-tech-stack.md](docs/01-tech-stack.md) | Every technology choice and why |
| 02 | [docs/02-architecture.md](docs/02-architecture.md) | System design, run lifecycle, handoff engine, trust boundaries |
| 03 | [docs/03-agents-roster.md](docs/03-agents-roster.md) | The seven agents, their duties, stats, quotes, handoff graph |
| 04 | [docs/04-sitemap.md](docs/04-sitemap.md) | All pages and sub-pages and how they link |
| 05 | [docs/05-ui-design-system.md](docs/05-ui-design-system.md) | Visual language taken from the reference screenshots |
| 06 | [docs/06-reuse-map.md](docs/06-reuse-map.md) | Which files to copy from Sandchest and 0security, and what to change |
| 07 | [docs/07-sprites-integration.md](docs/07-sprites-integration.md) | How each agent uses Sprites, checkpoints, egress policy, connectors |
| 08 | [docs/08-data-model.md](docs/08-data-model.md) | Database tables, run states, verdict rule table |
| 09 | [docs/09-build-plan.md](docs/09-build-plan.md) | Phased plan with checkbox tracker |
| 10 | [docs/10-demo-clone-plan.md](docs/10-demo-clone-plan.md) | Plan for the simulated demo app (separate directory) |
| 11 | [docs/11-demo-video-script.md](docs/11-demo-video-script.md) | Recording script, shot by shot |
| 12 | [docs/12-submission-checklist.md](docs/12-submission-checklist.md) | Hacksgiving requirements, licence duties, submission text |
| -- | [PROGRESS.md](PROGRESS.md) | Live tracker. Update after every work session |

## Working rules

1. Copy and adapt before writing. See `docs/06-reuse-map.md`.
2. The verdict comes from a rule table in code. Models write prose and never decide.
3. Nothing from a stranger's PR runs outside a Sprite. Nothing runs in a Sprite with unrestricted egress.
4. Agent-to-agent handoffs always wait for a human click, unless the maintainer turned on auto-chain for read-only agents.
5. Only scan code you own or are authorised to test.

## Status

Working: Convex backend (runs, agents, handoffs, verdict rule table, Sprites driver, GitHub webhook), the web app (landing, garrison, dashboard), brand art.
Needs your credentials before a live run: a Sprites org token and two Sprites connectors. See "Go live" below.

## Quick start

~~~powershell
bun install
npx convex dev            # pushes convex/, writes .env.local
node scripts/embed-runner.mjs
bun run dev               # http://localhost:5173
bun test tests            # verdict rule table
~~~

## Go live (about 10 minutes)

1. Sign up at https://fly.io/app/sign-up?s=hacksgiving and install the Sprites CLI (iwr https://sprites.dev/install.ps1 -useb | iex, then sprite login).
2. Create an org token (sprite org auth or the dashboard) and set it: 
px convex env set SPRITES_TOKEN <token>.
3. In the Sprites dashboard, **Connectors**: add **GitHub** (OAuth, scopes epo) and **OpenRouter** (managed, one click). For each, set Access Configuration to **Name prefix hc-**.
4. Copy each connection id into Convex: 
px convex env set GITHUB_CONNECTION_ID conn_... and OPENROUTER_CONNECTION_ID conn_....
5. Optional: GITHUB_WEBHOOK_SECRET and a repository webhook to <convex site url>/github/webhook (event: Pull requests), and GITHUB_READ_TOKEN for GitHub API rate limits.
6. Open the app, Settings, Operator key, paste HC_ADMIN_KEY. Add a repository, Start a run.

## Architecture in one paragraph

The browser talks to Convex. Convex actions (convex/pipeline.ts) create a Sprite per run through the Sprites REST API, upload unner/hc-runner.mjs, and drive it with one exec call at a time. The runner plants canary secrets, fetches the PR source through the GitHub connector, runs install and tests under a Node preload trap (unner/trap.cjs) while the control plane switches the Sprite's network policy between phases, and calls the model through the OpenRouter connector. shared/verdict.ts turns the observed evidence into a verdict. Handoffs between agents are rows in handoffs; anything that writes to GitHub waits for an approval click.