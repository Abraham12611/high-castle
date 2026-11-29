# 01 - Tech Stack

Principle: keep Sandchest's stack so its code drops in. Add a Sprites backend where Sandchest talks to its sandbox. Reuse 0security's scanner as a tool agents can call.

## Stack

| Layer | Choice | Source | Why |
|-------|--------|--------|-----|
| Monorepo | Bun workspaces + Turborepo | Sandchest | Same layout, copy as is |
| Web app | Next.js (App Router), React, TypeScript | Sandchest `apps/web` | Pages, API routes, demo mode already built |
| Styling | Plain CSS files + CSS variables (`globals.css`, `app.css`, `hacker.css`) | Sandchest | Matches the reference screenshots |
| Database | Postgres (Neon free tier, or Postgres on a Sprite) | Sandchest `packages/db` | Schema, migrations, queries exist. Neon is also a Sprites connector |
| ORM / migrations | Whatever `packages/db` uses (check `schema.ts`, `migrate.ts`) | Sandchest | Do not swap |
| Engine | `packages/engine` (scan orchestration, LLM client, advisories) | Sandchest | Adapt to agent roster |
| Workspace abstraction | `packages/workspace` (`sandbox.ts`, `boat.ts`, `local.ts`) | Sandchest | Add `sprite.ts` implementing the same interface |
| GitHub | `packages/github` (webhooks, diff, render) | Sandchest | PR comments and checks |
| Scanner | `foxguard` static analysis binary (`crates/foxguard`) | 0security | Fast first pass, runs inside the Sprite |
| Indexer | Rust `crates/indexer` (repo map, threat model) | Sandchest | Optional in MVP. Skip if build time is a risk |
| Dependency audit | OSV API + 0security SBOM logic | 0security `0verse` | Q and Magpie |
| Sandbox | Fly.io Sprites (REST API / `@fly/sprites` JS SDK) | Fly | Required by the hackathon |
| Models | OpenRouter through the Sprites gateway connector | Fly | No key in the Sprite. One endpoint, many models |
| Realtime | Server-sent events from Next.js route (`/api/feed`, `/api/live` pattern) | Sandchest | Live run timeline |
| Hosting | Control plane on a Sprite URL (port 8080) or Fly Machine | Fly | Counts as running on Sprites |
| Auth | GitHub OAuth (Sandchest `api/auth`) | Sandchest | Already wired |
| Tests | `bun test` | Sandchest | Keep |

## Not used (deliberately)

- Billing (`packages/billing`, Autumn): remove or stub. Not needed for the hackathon.
- Email package: stub.
- Abliterated-model positioning: do not copy. HighCastle uses standard models and its own prompts. Confining the agent to a Sprite is the safety story.
- 0security enterprise directory: licensed separately, do not copy.

## Language per piece

| Piece | Language |
|-------|----------|
| Web, engine, agents, Sprites driver | TypeScript |
| Run harness inside the Sprite (`hc-runner`) | TypeScript on Bun, single file, installed by bootstrap script |
| foxguard | Rust binary, prebuilt from 0security release |
| Demo clone | Next.js static data, TypeScript |

## Environment variables (control plane)

```
DATABASE_URL=
SPRITES_TOKEN=                 # org token, control plane only
SPRITES_ORG=
GITHUB_CONNECTION_ID=          # Sprites connector id for GitHub
OPENROUTER_CONNECTION_ID=      # Sprites connector id for OpenRouter
GITHUB_WEBHOOK_SECRET=
GITHUB_OAUTH_CLIENT_ID=
GITHUB_OAUTH_CLIENT_SECRET=
SESSION_SECRET=
APP_URL=
HC_MODEL=anthropic/claude-sonnet-4.5   # example, any OpenRouter slug
HC_MAX_RUN_USD=0.50
HC_RUN_TIMEOUT_SEC=900
```

The Sprite itself receives only: run id, connection ids (not secrets), canary values (fake), and the control-plane callback URL.

## Version pinning

Pin Next.js, React and Bun to whatever Sandchest's `package.json` and `bun.lock` use. Do not upgrade during the hackathon.
