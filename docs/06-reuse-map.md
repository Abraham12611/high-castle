# 06 - Reuse Map (copy and adapt)

Strategy: **fork Sandchest as the base**, bring selected pieces of 0security in as tools. Do not rewrite a thing that exists.

## Licences (read first)

| Repo | Licence | Consequence |
|------|---------|-------------|
| CapSoftware/Sandchest | AGPL-3.0. Name and logo are trademarks, not licensed | HighCastle derived from it must also be AGPL-3.0 and publish source (the hackathon needs a public repo anyway). Replace the name, logo and artwork. Keep copyright notices and add a `NOTICE` file crediting Sandchest |
| 0sec-labs/0security | MIT OR Apache-2.0, except `enterprise/` | Free to copy. Do not copy `enterprise/`. Keep licence headers and credit |

## Step 0 - bootstrap

```powershell
cd C:\Users\DELL\workspace\high-castle
git clone https://github.com/CapSoftware/Sandchest.git base-sandchest
git clone https://github.com/0sec-labs/0security.git base-0security
```

Then copy `base-sandchest` contents into the repo root (keep `LICENSE`), delete `.git` of the clones, add both to `.gitignore` or remove them after copying. Record the commit hashes in `NOTICE`.

## From Sandchest

| Path | Action | Notes |
|------|--------|-------|
| `apps/web/src/app/**` | Keep, rename, re-skin | Routes map in `04-sitemap.md` |
| `apps/web/src/app/demo/**` | Keep | Existing demo mode. Useful for `/demo` and reference for the clone |
| `apps/web/src/app/dashboard/{scans,findings,cves,repos,settings}` | Keep. Rename `scans` to `runs` in labels first, URLs later | Fastest path: keep URLs, change labels |
| `apps/web/src/app/dashboard/{hacker,recruit}` | Adapt into Garrison | Single hacker becomes seven agents |
| `apps/web/src/app/dashboard/billing`, `api/autumn` | Delete or stub | |
| `apps/web/src/app/api/{auth,github,feed,stats,health,cron}` | Keep | |
| `apps/web/src/app/api/{mcp,oauth,v1,gateway}` and `.well-known` | Keep disabled in MVP | Stretch goal |
| `packages/db` | Keep. Add tables from `08-data-model.md` as new migrations | |
| `packages/github` | Keep | Add `check run` output with verdict |
| `packages/workspace/src/sandbox.ts` | Read first. Add `sprite.ts` implementing the same interface | The core Sprites change |
| `packages/workspace/src/{boat,local,agent-relay}.ts` | Keep `local.ts` for dev without Sprites. Study `agent-relay` for how agents talk to the sandbox | |
| `packages/engine/src/{scan,llm,advisories}` | Keep. Refactor `scan` into agent specs | |
| `packages/engine/src/indexer` + `crates/indexer` | Optional | Threat model for Q. Skip if short on time |
| `packages/billing`, `packages/email` | Stub | |
| `evals/` | Keep. Add 5 PR attack cases for HighCastle | Becomes the benchmark claim |
| `docker/` | Keep for local dev | |
| `.github/readme/*`, logos, chest SVG/PNG | **Delete** | Trademarked / their art |

## From 0security

| Path | Action | Use |
|------|--------|-----|
| `crates/foxguard` | Build or download prebuilt binary, bake into Sprite bootstrap | Fast static scan (`foxguard_scan` tool) |
| `0verse/src` | Read for SBOM, dependency audit, malicious package checks | Port logic used by Magpie and Q |
| `0verse/profiles`, `schemas` | Reference for finding schema and SARIF export | Align `finding` JSON with SARIF so we can export |
| `.github/actions` | Reference for PR-check action | Optional action that triggers HighCastle |
| `docs/design`, `docs/decisions` | Reference only | Prompts and design patterns for agents |
| `deploy/docker`, `deploy/compose` | Reference | Dockerfile for control plane |
| `enterprise/` | **Do not copy** | Separate licence |
| `vendor/tree-sitter*` | Only if foxguard build needs it | |

## New code (smallest possible)

| File | Purpose | Est. |
|------|---------|------|
| `packages/workspace/src/sprite.ts` | Create, exec, fs read/write, checkpoint, restore, policy, destroy via Sprites API | 2-3 h |
| `packages/engine/src/agents/roster.ts` | AgentSpec + flavour data for 7 agents | 1 h |
| `packages/engine/src/agents/*.prompt.ts` | One prompt per agent | 2 h |
| `packages/engine/src/orchestrator.ts` | Run lifecycle, agent sequencing | 2-3 h |
| `packages/engine/src/handoff.ts` | Proposal rules, approve/decline | 1-2 h |
| `packages/engine/src/verdict.ts` | Rule table | 1 h |
| `packages/runner/` (`hc-runner`) | Harness inside the Sprite, event capture, tool loop | 3-4 h |
| `apps/web/.../garrison/**` | Roster and profile pages | 2 h |
| `apps/web/.../gatehouse/**` | Approval queue | 1 h |
| `apps/web/.../runs/[id]` timeline + counters | Adapt scan detail | 2 h |
| `apps/web/src/app/highcastle.css` | Tokens and agent card | 1 h |
| Pixel art (7 agents, castle hero, logo) | Generate with Fal or draw | 1-2 h |

## Rename checklist

- [ ] `package.json` names: `@highcastle/*`
- [ ] Brand strings: grep for `Sandchest`, `sandchest`, `Cap Software`
- [ ] Logo, favicon, OG image, manifest
- [ ] Copy text: replace "hacker" with "agent" / "garrison"
- [ ] Remove "abliterated model" copy
- [ ] Legal pages: rewrite or remove (Terms, Privacy) before publishing
- [ ] Add `NOTICE` and keep `LICENSE`

## First 90 minutes (the fastest route to something clickable)

1. Clone, copy, `bun install`, run `docker compose -f docker/compose.dev.yml up -d`, `bun run dev` in `apps/web`. Confirm Sandchest demo renders.
2. Rename brand, swap colours in tokens, delete billing.
3. Create `sprite.ts`, run one `exec` against a real Sprite from a script.
4. Hardcode one agent (Warden) that runs `npm test` in a Sprite and writes a run row.
5. Show that run in the existing Scans page (renamed Runs).
