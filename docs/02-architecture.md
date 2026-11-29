# 02 - System Design and Architecture

## Components

```
                         ┌────────────────────────────────────────────┐
  Stranger opens PR      │            CONTROL PLANE (Next.js)         │
  on GitHub ───webhook──▶│  web UI · API routes · Run Orchestrator    │
                         │  Handoff Engine · Verdict Rule Table       │
  Maintainer ──browser──▶│  Postgres (runs, findings, handoffs, ...)  │
                         └───────┬───────────────────────────┬────────┘
                                 │ Sprites REST/SDK           │ SSE live feed
                                 ▼                            ▼
              ┌───────────────────────────────┐        Dashboard timeline
              │   SPRITE  hc-run-<runId>      │
              │  hc-runner (agent harness)    │
              │  foxguard · git · node · bun  │
              │  PR checkout · canary secrets │
              │  egress policy: locked        │
              └───────┬───────────────┬───────┘
                      │ gateway URL    │ gateway URL
                      ▼                ▼
           Sprites connector:    Sprites connector:
           GitHub (clone,        OpenRouter (models)
           comment, open PR)     (+ optional OSV custom API)
```

## Trust boundaries

1. **Control plane** holds the Sprites org token and DB. It never executes PR code.
2. **Run Sprite** holds no real credentials. It calls GitHub and OpenRouter only through connectors. Egress policy allows only the gateway and package registries needed for install. Canary values are fake.
3. **PR code** is hostile. It runs only inside the Run Sprite, after a checkpoint is taken.
4. **Model output** is untrusted text. It never selects the verdict, never runs commands outside the allowed tool list, never edits the policy.
5. **Prompt injection**: PR text, comments and files are data. A comment telling an agent to look away is itself reported as a finding.

## Run lifecycle

```
queued → provisioning → armed → detonating → analysing → verdict → (awaiting_handoff) → done
                                                                 ↘ failed / timed_out
```

| State | What happens | Where |
|-------|--------------|-------|
| queued | Webhook or manual trigger creates `run` row | control plane |
| provisioning | `PUT /v1/sprites/hc-run-<id>` with labels `highcastle`, `github` so connector policies match | control plane → Sprites API |
| armed | Bootstrap installs `hc-runner`, foxguard. Network policy applied (see doc 07). Canary secrets written. Checkpoint `clean` taken | Sprite |
| detonating | Warden checks out the PR via GitHub connector, runs install and tests, records events | Sprite |
| analysing | Other agents run per the run plan: Nyx, Magpie, Q, Argus | Sprite |
| verdict | Rule table computes verdict from evidence rows | control plane |
| awaiting_handoff | Agent proposes next agent. Waits for maintainer approval | control plane |
| done | Herald posts PR comment. Sprite destroyed (or kept 1 hour for "inspect") | both |

Every state change writes a `run_event` row and pushes it over SSE. That is the timeline users see.

## Agent execution model

Each agent is a **config object plus a tool allowlist plus a prompt**, executed by one shared loop in `hc-runner`.

```ts
type AgentSpec = {
  id: 'warden'|'nyx'|'q'|'magpie'|'argus'|'kintsugi'|'herald';
  prompt: string;            // system prompt
  tools: ToolName[];         // allowlist
  inputs: ArtifactKind[];    // what it needs from earlier agents
  outputs: ArtifactKind[];   // evidence / findings / patch
  mutates: boolean;          // true only for Kintsugi (writes a branch)
  maxSteps: number;
  maxUsd: number;
};
```

Tool allowlist (all executed inside the Sprite):

| Tool | Used by | Notes |
|------|---------|-------|
| `read_file`, `list_dir`, `grep` | all | read-only on checkout |
| `run_cmd` (allowlisted binaries) | Warden, Nyx, Kintsugi | install, test, curl localhost |
| `foxguard_scan` | Nyx, Magpie | static pass |
| `observe_events` | Warden, Argus | reads event log (network denials, canary touches, file writes outside workspace) |
| `osv_lookup` | Q, Magpie | OSV via custom API connector or allowed domain |
| `propose_patch` | Kintsugi | writes to a git branch in the Sprite |
| `gh_comment`, `gh_open_pr` | Herald, Kintsugi | via GitHub connector, only after approval |

The loop is the same for every agent: model call through the OpenRouter gateway, tool call, observation, repeat, until it emits a structured result (`zod`-validated JSON) or hits `maxSteps` or `maxUsd`.

## Observation layer (what makes the verdict provable)

Inside the Sprite, `hc-runner` wraps the PR's commands and records:

| Signal | How |
|--------|-----|
| Blocked outbound request | Network policy returns DNS `REFUSED`. Runner logs the domain from the failed resolution and from `strace -e trace=connect` where available |
| Canary touched | Fake secrets in env vars (`AWS_SECRET_ACCESS_KEY=hc-canary-...`), `~/.npmrc`, `~/.ssh/id_rsa`, `.env`. A file watcher (`inotifywait`) and an env-read trap (`LD_PRELOAD` shim or `/proc` poll) record access. MVP: file watcher plus scan of outbound payload attempts |
| Lifecycle script present | Parse `package.json` scripts (`preinstall`, `postinstall`, `prepare`), `setup.py`, `Makefile` targets |
| Writes outside workspace | `inotifywait` on `$HOME`, `/etc`, `/usr/local` |
| Tests result | Exit code and counts |
| Process spawn tree | `ps` snapshots every second during install |

If a signal cannot be captured in time for the MVP, ship without it. Do not fake signals in the real app. The demo clone is the only place simulated data is allowed.

## Handoff engine

```ts
type HandoffProposal = {
  runId: string;
  from: AgentId;
  to: AgentId;
  reason: string;            // one sentence, from the agent
  carries: string[];         // artifact ids passed along
  estUsd: number;
  status: 'pending'|'approved'|'declined'|'auto_approved';
};
```

Rules (code, not model):

| From | To | Trigger | Default |
|------|----|---------|---------|
| Warden | Argus | Any blocked egress or canary touch | auto (read-only) |
| Warden | Nyx | Tests pass and diff touches auth, routes, or input parsing | ask |
| Warden | Magpie | Lifecycle script added or dependency changed | ask |
| Q | Nyx | New advisory matches a package in the repo | ask |
| Nyx | Argus | Any finding | auto (read-only) |
| Argus | Kintsugi | Finding survives skeptic with confidence ≥ 70% | ask |
| Magpie | Kintsugi | Secret or poisoned dependency confirmed | ask |
| Kintsugi | Nyx | Patch branch created, re-attack the fix in a fresh Sprite | ask |
| any | Herald | Run reaches verdict | auto |

"auto" applies only to read-only agents. Anything that writes (Kintsugi) always needs a click.

The model supplies `reason` text. The rules above decide whether a proposal exists.

## Verdict rule table

Defined in `packages/engine/src/verdict.ts`. First matching row wins.

| # | Evidence | Verdict | Routed to |
|---|----------|---------|-----------|
| 1 | Canary touched or exfil attempt | Suspicious | Human, always |
| 2 | Blocked egress to non-allowlisted host during install or tests | Suspicious | Human, always |
| 3 | Lifecycle script added that spawns a shell or network call | Suspicious | Human, always |
| 4 | Confirmed finding (PoC reproduced) severity ≥ high | Needs changes | Contributor + maintainer |
| 5 | Tests fail, no security signal | Needs changes | Contributor |
| 6 | Run timed out or Sprite failed | Inconclusive | Human |
| 7 | None of the above | Safe | Maintainer may merge |

The About page lists this table verbatim.

## Cost and safety limits

- Per run: `HC_MAX_RUN_USD`, `HC_RUN_TIMEOUT_SEC`. Hard stop destroys the Sprite.
- Per org: max concurrent run Sprites (default 3, Free plan friendly).
- Sprites bill only while running. Destroy at the end of every run, or let idle sleep and delete after 1 hour.
- Creation rate on pay-as-you-go is 10 Sprites per minute. Queue accordingly.

## Failure handling

| Failure | Behaviour |
|---------|-----------|
| Sprite create fails | Run `failed`, show reason, offer retry |
| Runner crashes | Control plane marks `inconclusive` after heartbeat timeout (30 s) |
| Model error | Retry twice, then agent result `error`, verdict uses remaining evidence |
| Webhook replay | Idempotency key = delivery id |
| User declines handoff | Recorded, run continues to done |
