# 07 - Sprites Integration

Sources: https://fly.io/sprites/ , https://docs.fly.io/sprites/concepts/connectors.md , https://docs.fly.io/sprites/concepts/networking.md , https://docs.fly.io/sprites/api , OpenAPI at https://api.sprites.dev/openapi.json . Verify every call against the OpenAPI spec before coding. Items marked **verify** were not confirmed in the docs read so far.

## Why Sprites fit

| Need | Sprite feature |
|------|----------------|
| Run hostile code safely | Hardware-isolated Linux VM, clean baseline per run |
| Throwaway per PR | Create and delete via API. Billed only while running |
| Undo damage | Live checkpoints (about 1 s). Restore to `clean` |
| Block exfiltration | Network policy: DNS allowlist, raw IPs blocked, private IPs blocked, read-only from inside |
| No secrets in the box | Connectors via gateway: `https://api.sprites.dev/v1/gateway/<provider>/<connection_id>/<path>`, no Authorization header |
| Show results | Sprite URL on port 8080, wakes on request |
| Cheap | CPU $0.0385/h, RAM $0.021875/GB-h. Typical run is cents |

## Sprite roles

| Sprite | Lifetime | Purpose |
|--------|----------|---------|
| `hc-keep` (optional) | Long-lived | Hosts the control plane on port 8080. Label `highcastle-keep` |
| `hc-run-<runId>` | One run (destroy at end, or keep 1 h for inspection) | Executes agents against one PR. Labels `highcastle`, `github`, `openrouter` |
| `hc-fix-<runId>` | One fix check | Fresh Sprite where Nyx re-attacks Kintsugi's patch |

Name prefix `hc-run-` lets a connector's access policy match by **Name Prefix**. Labels are an alternative (both must match if both set).

## Connectors used

| Connector | Used for | Policy |
|-----------|----------|--------|
| **GitHub** (OAuth) | Clone PR head (read), post PR comment, open fix PR, set check status | Name prefix `hc-run-`. Allowed endpoints: `/repos/<owner>/<repo>/pulls/*`, `/repos/*/issues/*/comments`, `/repos/*/git/*`, `/repos/*/contents/*`. Block `/admin*`, `/orgs/*` writes. **verify** git clone over the gateway: if raw `git clone` is not proxied, fetch the PR tarball via `/repos/{o}/{r}/tarball/{ref}` and unpack |
| **OpenRouter** (managed or BYOK) | All model calls from `hc-runner` | Name prefix `hc-run-`. Allow `/api/v1/chat/completions` only. Per-run cost cap enforced by runner and by control plane reading connector usage |
| **Custom API: OSV** (optional) | Q and Magpie advisory lookups | Base URL `https://api.osv.dev`. No credential needed, but the egress policy must allow `api.osv.dev` anyway, so a plain domain allow is simpler. Use the connector only if there is time |
| Neon (optional) | Postgres for the control plane | Control plane side, not run Sprites |

The hackathon requires at least one connector. The first two give two real ones that carry the whole product.

## Run bootstrap

All via Sprites API from the control plane (`packages/workspace/src/sprite.ts`).

```ts
// Sketch. Confirm method names against @fly/sprites and openapi.json.
import { SpritesClient } from '@fly/sprites';
const client = new SpritesClient(process.env.SPRITES_TOKEN!);

const name = `hc-run-${runId}`;
await client.createSprite(name /* labels: ['highcastle','github','openrouter'] — verify */);
const s = client.sprite(name);

// 1. install runner + foxguard (from a pinned release URL or a prepared checkpoint)
await s.exec('curl -fsSL $HC_BOOTSTRAP_URL | bash');       // domain must be allowed
// 2. write canaries
await s.exec(`bash -lc 'mkdir -p ~/.ssh; echo hc-canary-ssh > ~/.ssh/id_rsa; echo "//registry.npmjs.org/:_authToken=hc-canary-npm" > ~/.npmrc'`);
// 3. lock egress (done via API from outside, not from the Sprite)
//    PUT network policy with rules below. verify endpoint in openapi.json
// 4. checkpoint the clean state
//    sprite checkpoint create (API: POST .../checkpoints)
```

### Faster bootstrap (important for demo speed)

Create one **golden Sprite** `hc-golden` once: install bun, node, python, foxguard, `hc-runner`, `inotify-tools`, `strace`. Checkpoint it. **verify** whether a new Sprite can be created from a checkpoint or copied. If not, keep a warm pool: pre-create 2 Sprites with everything installed, hand one to each run, destroy after, refill in the background. Bootstrapping from scratch each run is the fallback.

## Network policy for a run Sprite

Applied from outside before any PR code executes. Exact JSON shape is documented: rules array with `include: "defaults"`, `domain` and `action`.

Phase A, install (needs registries):

```json
{ "rules": [
  { "domain": "*", "action": "deny" },
  { "domain": "api.sprites.dev", "action": "allow" },
  { "domain": "registry.npmjs.org", "action": "allow" },
  { "domain": "*.npmjs.org", "action": "allow" },
  { "domain": "pypi.org", "action": "allow" },
  { "domain": "files.pythonhosted.org", "action": "allow" }
]}
```

Phase B, run tests and PoC (no internet at all):

```json
{ "rules": [
  { "domain": "*", "action": "deny" },
  { "domain": "api.sprites.dev", "action": "allow" }
]}
```

Do **not** use `{ "include": "defaults" }` for run Sprites. It allows GitHub, npm and AI APIs, which is wide enough for exfiltration to a stranger's GitHub gist.

Because policy changes reload live and drop connections, switching A to B between install and test is the cleanest way to show "blocked a network call". Anything the PR tries to reach during B appears as DNS `REFUSED`, which the runner logs as a containment event. During A, any domain other than the allowlist is also refused and logged.

Note the gateway itself is the one allowed domain. A malicious PR could try to abuse the connector (post a comment, call OpenRouter). Mitigate with the connector endpoint allowlist, and run PR code under an unprivileged user that cannot read runner state. The runner calls the gateway, PR code should not. **verify** whether the gateway identifies the Sprite or the process: if the Sprite, PR code can call it too. State this limitation on the About page.

## Exec and streaming

- Short commands: `POST /v1/sprites/{name}/exec` (non-TTY, simple). Long agent loop: WebSocket exec via SDK `sprite.exec` / `sprite.command`, stream stdout to control plane.
- Keep alive during long runs: Tasks API on `/.sprite/api.sock` (create a task, refresh as heartbeat, delete at end). Output to stdout also resets idle timer.
- Runner posts structured events to `POST {APP_URL}/api/runner/{runId}/event` with a per-run signed token. **verify** that the allowed domain `APP_URL` host is added to the policy, or alternatively poll: control plane reads `/work/events.ndjson` through the Sprites filesystem API (`Read File`). Polling avoids opening any extra egress and is the safer default.

## Checkpoint usage

| When | Action |
|------|--------|
| After bootstrap | `checkpoint create` named `clean` |
| Before running PR code | `checkpoint create` named `pre-detonation` |
| After detonation, before Nyx | Restore `clean`, re-checkout PR. Nyx starts from a known disk state |
| After a bad run | Restore, do not rebuild |
| Showcase | Run panel lists checkpoints with timestamps |

## Sprite URL

Optional. Nyx's PoC target is `localhost` inside the Sprite. For the "inspect" button, start the PR's app on port 8080, set `url_auth` to `sprite` (org only). Never set public for a run Sprite.

## Cleanup

`DELETE /v1/sprites/{name}` at `done`, `failed`, or `timed_out`. A cron route (`/api/cron/reap`) deletes any `hc-run-*` older than 2 hours as a safety net.

## Spike checklist (Phase 0, do these before writing agents)

- [ ] Create Sprite via SDK, run `echo`, delete.
- [ ] Apply a network policy from outside, confirm `dig example.com` returns REFUSED inside.
- [ ] Create GitHub connector, grant name prefix `hc-run-`, call `GET /repos/<you>/<repo>` through the gateway from inside a Sprite.
- [ ] Create OpenRouter connector (managed), send one chat completion from inside a Sprite.
- [ ] Create a checkpoint, break something, restore.
- [ ] Time Sprite create to first exec. Decide golden Sprite or warm pool.
- [ ] Confirm whether PR code in the Sprite can also call the gateway.
