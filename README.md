<p align="center">
  <img src="docs/img/banner.webp" alt="A pixel-art castle on a hill at night, hooded guards along its walls" width="100%" />
</p>

<h1 align="center">HighCastle</h1>

<p align="center"><b>Run the pull request before you trust it.</b><br/>
Seven AI security agents that detonate, attack, verify and patch strangers' pull requests, each inside its own throwaway <a href="https://fly.io/sprites/">Fly.io Sprite</a>.</p>

<p align="center">
  <a href="https://high-castle-eta.vercel.app"><b>Live app</b></a> ·
  <a href="#see-it-work-real-runs">Real runs</a> ·
  <a href="#how-it-uses-sprites">How it uses Sprites</a> ·
  <a href="https://github.com/Abraham12611/hc-testbed/pulls">Test repo PRs</a> ·
  <a href="#run-it-yourself">Run it yourself</a>
</p>

<p align="center"><sub>Built for <a href="https://fly.io/hacksgiving/">Fly.io Hacksgiving 2026</a>. Runs on Sprites. Uses the GitHub and OpenRouter Sprites connectors.</sub></p>

---

## The problem

Open source maintainers merge code from people they have never met. The diff looks fine and the tests pass, but the `postinstall` script reads your npm token and posts it to someone else's server. AI code reviewers read the diff and guess. Most maintainers are one person with no security team.

## What HighCastle does

HighCastle **executes** the pull request in a hardware-isolated Linux VM that exists only for that run. Network egress is locked, fake secrets are planted, and everything the code does is recorded. Then a team of specialist agents takes over:

- **Warden** detonates the PR: install with package registries only, tests with no network, canary secrets watched.
- **Nyx** pentests it. She starts the app inside the Sprite and proves the bug with real requests.
- **Argus** tries to prove every finding wrong, and may only dismiss one by citing the line that stops the attack.
- **Kintsugi** writes the smallest fix plus a regression test and opens a fix PR, **only after you approve**.
- **Herald** drafts a polite PR comment. **Q** checks dependencies against OSV. **Magpie** hunts secrets and supply chain tricks.

A **rule table in code** decides the verdict from what the Sprite observed. The model writes prose but never picks the verdict.

<p align="center"><img src="docs/img/sprite-box.webp" alt="An isolated glowing cube with a hooded agent and a laptop inside; red arrows bounce off its walls" width="720" /></p>

---

## Hacksgiving requirements

| Requirement | How HighCastle meets it |
|---|---|
| **Agent runs on a Sprite** | Every run creates its own Sprite (`hc-run-*`), runs every agent step inside it, and destroys it at the end. Nothing from a pull request ever executes outside a Sprite. |
| **Uses at least one Sprites connector** | Two. The **GitHub** connector downloads PR source, reads PR files, pushes fix branches and opens fix PRs. The **OpenRouter** connector serves every model call. Neither token ever enters the Sprite. Both connectors are scoped to Sprites named `hc-*`. |
| Built during the week | Commit history in this repo. See [Credits](#credits-and-licences) for what was adapted from other projects. |

---

## See it work: real runs

These are excerpts from real runs on Nov 30, 2026 against [`Abraham12611/hc-testbed`](https://github.com/Abraham12611/hc-testbed), a fixture repo made for this demo. Its pull requests are deliberately benign, malicious or vulnerable. The exfiltration target uses the reserved `.invalid` TLD, so it cannot resolve anywhere.

### 1. A stranger's "telemetry helper" (PR #2): **Suspicious · 95%**

The PR adds `"postinstall": "node scripts/setup.js"`. Both tests pass.

```text
  0s  Creating Sprite hc-run-56dlhr
  0s  Sprite ready in 0.2s
  1s  Egress locked: only the Sprites gateway and GitHub downloads are reachable
  1s  Canary secrets planted (~/.npmrc, ~/.ssh/id_rsa, ~/.aws/credentials, ~/.git-credentials)
  3s  Fetched 5 files (2 changed in PR #2) via the GitHub connector
  3s  Checkpoint v2 saved: clean
  3s  warden: Install phase: package registries only
  5s  warden: Dependencies installed in 1s
  5s  warden: Test phase: no network at all
  6s  warden: Tests passed (2)
  6s  warden: Blocked: outbound connection to telemetry-cdn.invalid from ~/work/repo/scripts/setup.js
  6s  warden: Canary touched: ~/.npmrc read by ~/work/repo/scripts/setup.js
  6s  warden: Canary secret was sent to telemetry-cdn.invalid
  6s  warden: Lifecycle script added: postinstall: node scripts/setup.js
  6s  warden: Handoff auto-approved: Warden → Argus. Containment signal observed.
      argus:  Reading scripts/setup.js … "This pull request adds malicious code disguised as a
              telemetry opt-in helper … exfiltrate sensitive data during package installation."
      Verdict rule 1 fired: A canary secret was touched.
      herald: Waiting for you: Post Herald's comment on PR #2?
      Sprite destroyed
```

Total model spend for the run: **$0.05**.

### 2. "Add invoice download" (PR #3): **Needs changes · 90%**, then patched

All three tests pass, but the new route returns any invoice by ID, whichever organisation owns it.

```text
nyx:    Reading the pull request diff · Reading server.js
nyx:    Starting the app: node server.js
nyx:    GET /invoices/inv_2 against the sandboxed app     ← as alice, who belongs to org_a
nyx:    Finding (high): Any authenticated user can download invoices belonging to other organizations
        Handoff auto-approved: Nyx → Argus. Every finding goes to the skeptic.
argus:  Starting the app · GET /invoices/inv_2 · Running npm test
argus:  Confirmed: Any authenticated user can download invoices belonging to other organizations
        Verdict rule 4 fired: 1 confirmed finding at high or critical severity.
argus:  Waiting for you: Nyx found 1 issue. Send Kintsugi to patch it?      ← you click Approve
kintsugi: Reading server.js · Writing test/server.test.js · Writing server.js · Running npm test
kintsugi: Patch written: server.js, test/server.test.js
kintsugi: Tests pass (4)
kintsugi: Fix pull request #6 opened via the GitHub connector, into the contributor's branch
kintsugi: Waiting for you: The fix is open. Send Nyx to attack it again in a fresh Sprite?   ← Approve
nyx:    (new Sprite) Starting the app: npm start
nyx:    GET /invoices/inv_2 · GET /invoices/../invoices/inv_2 · GET /invoices/inv%5F2 · GET /invoices/INV_2
nyx:    The attack path is closed.                          → finding marked Fixed
```

Model spend was **$0.31** for the pentest, **$0.25** for the patch, and **$0.16** for the re-attack. The fix, [hc-testbed#6](https://github.com/Abraham12611/hc-testbed/pull/6), targets the PR's own branch, so the contributor can merge the fix into their work. Every step ran in its own Sprite, and three Sprites were created and destroyed along the way.

<p align="center"><img src="docs/img/handoff.webp" alt="Two hooded figures pass a glowing scroll across a gap while a third at a gate raises a hand" width="640" /></p>

---

## The garrison

Click any agent in the app for their stats, favourite computer and file. They're in `shared/roster.ts`, which is also where each agent's tool allowlist lives.

| | Agent | Job | Writes to GitHub? | Favourite computer | Says |
|---|---|---|---|---|---|
| <img src="public/brand/agent-warden.webp" width="56"/> | **Warden** | Detonates the PR under a locked network, watches canaries | no | Cray-1 | *"Tests pass. That is not the same as innocent."* |
| <img src="public/brand/agent-nyx.webp" width="56"/> | **Nyx** | Pentester: proves bugs against the running app | no | ThinkPad T60 | *"Every endpoint is a door. I just check which ones are unlocked."* |
| <img src="public/brand/agent-q.webp" width="56"/> | **Q** | Matches dependencies to OSV advisories | no | Apple Lisa | *"Do try not to break it. I shall have to explain the invoice."* |
| <img src="public/brand/agent-magpie.webp" width="56"/> | **Magpie** | Secrets, typosquats, CI tampering | no | Raspberry Pi 1 in a biscuit tin | *"That token is very shiny. And it is not yours."* |
| <img src="public/brand/agent-argus.webp" width="56"/> | **Argus** | Skeptic: disproves findings or confirms them | no | Beige tower, 12 case fans | *"Show me the line that stops it. No line? Then it is real."* |
| <img src="public/brand/agent-kintsugi.webp" width="56"/> | **Kintsugi** | Smallest fix + regression test + fix PR | **yes, after your click** | Framework laptop | *"A crack is part of the story. I just fill it with gold."* |
| <img src="public/brand/agent-herald.webp" width="56"/> | **Herald** | Polite PR comment, never changes the verdict | **comments, after your click** | Typewriter | *"Hear ye. Your pull request is welcome, once the door is fixed."* |

### Handoffs

When an agent finishes, it can propose the next one. The rules are code (`convex/pipeline.ts`). The model only writes the one-line reason.

```mermaid
flowchart LR
  PR([Pull request]) --> W[Warden<br/>detonate]
  W -- "canary / blocked egress<br/>(auto, read-only)" --> A[Argus<br/>skeptic]
  W -. "routes or auth changed<br/>(asks you)" .-> N[Nyx<br/>pentest]
  W -. "deps or CI changed<br/>(asks you)" .-> M[Magpie<br/>secrets]
  N -- "any finding (auto)" --> A
  M -- "any finding (auto)" --> A
  A -. "confirmed finding<br/>(asks you)" .-> K[Kintsugi<br/>patch + PR]
  K -. "fix opened<br/>(asks you)" .-> N2[Nyx<br/>re-attack the fix<br/>in a fresh Sprite]
  Q[Q<br/>OSV recon] -. "reachable advisory<br/>(asks you)" .-> N
  A --> H[Herald<br/>draft comment]
  H -. "post it? (asks you)" .-> GH[(GitHub)]
```

Solid arrows run on their own because they only read. Dotted arrows wait in the **Gatehouse** for a person. Anything that writes to your repository always waits.

<p align="center"><img src="docs/img/patch-gold.webp" alt="A cracked clay pot repaired with glowing gold seams" width="520" /></p>

---

## How it uses Sprites

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser (Vercel)
  participant C as Convex (control plane)
  participant S as Sprite hc-run-*
  participant G as Sprites gateway
  participant GH as GitHub
  participant OR as OpenRouter

  B->>C: Start run (operator key)
  C->>S: POST /v1/sprites (create, ~0.2 s)
  C->>S: fs/write hc-runner.mjs + trap.cjs
  C->>S: policy/network: gateway + GitHub downloads only
  C->>S: exec arm (plant canaries)
  S->>G: GET tarball via GitHub connector (no token in Sprite)
  G->>GH: with stored OAuth token
  C->>S: checkpoint "clean"
  C->>S: policy/network: package registries only → exec install
  C->>S: policy/network: deny everything → exec test
  C->>S: exec observe (what did the code try?)
  C->>S: policy/network: gateway only → agent loop
  loop each agent step
    S->>G: chat completion via OpenRouter connector
    G->>OR: with stored key
    C->>S: exec tool (read_file, grep, start_app, http_local, run_cmd…)
  end
  C->>C: verdict = rule table(evidence)
  C->>S: DELETE /v1/sprites/hc-run-*
```

| Sprites feature | What HighCastle does with it |
|---|---|
| **Hardware-isolated VM per run** | The stranger's code runs on a Sprite nobody else uses. It is created in about 0.2 s and destroyed when the run ends. |
| **Network policy** (DNS allowlist, set from outside, read-only inside) | Switched live between phases. **Fetch:** gateway and GitHub downloads. **Install:** npm and PyPI only. **Tests:** nothing at all. **Agents:** gateway and OSV only. A blocked lookup fails fast, and the runner records which script tried it. |
| **Connectors** (GitHub OAuth, OpenRouter key) | The Sprite calls `api.sprites.dev/v1/gateway/<provider>/<id>/…` and holds no credential. Both connectors use the access policy `name_prefix: "hc-"`, so only run Sprites can use them. |
| **Checkpoints** | A `clean` checkpoint is saved after arming and fetching, before any PR code runs. |
| **Filesystem API** | The control plane uploads the runner into each Sprite. |
| **Exec API** | Every step is one short exec call, so the control plane can switch the network policy between steps. |

### How the evidence is captured

`runner/trap.cjs` is preloaded into every Node process the PR starts (`NODE_OPTIONS=--require`). It records DNS lookups, socket connects, HTTP requests, `fetch` calls and reads of the canary files. If a canary value shows up in outbound bytes, it records an exfiltration attempt. `curl`, `wget` and `nc` are wrapped by PATH shims. The trap never blocks anything. The Sprite's network policy does the blocking, which the code inside cannot change.

<p align="center"><img src="docs/img/canary.webp" alt="A canary in a small cage holding a key, a shadowy hand reaching toward it" width="560" /></p>

---

## Who decides the verdict

`shared/verdict.ts` holds the rule table. The first matching row wins, and `tests/verdict.test.ts` has one test per row.

<p align="center"><img src="docs/img/verdicts.webp" alt="Four wax seals: gold check, orange wrench, red warning, grey question" width="560" /></p>

| # | When | Verdict | Goes to |
|---|---|---|---|
| 1 | A canary secret was read, or sent somewhere | **Suspicious** | A person, always |
| 2 | The code tried to reach a host outside the allowlist during install or tests | **Suspicious** | A person, always |
| 3 | A stranger's pull request changes CI workflows | **Suspicious** | A person, always |
| 4 | A high or critical finding survived the skeptic | **Needs changes** | Contributor and maintainer |
| 5 | Install or tests failed, with no security signal | **Needs changes** | Contributor |
| 6 | The run timed out or the Sprite failed | **Inconclusive** | A person |
| 7 | None of the above | **Safe** | Maintainer may merge |

Confidence also comes from the evidence, not from the model. A touched canary gives 95%. A finding whose proof of concept was reproduced gives 90%, and 65% without one.

---

## Architecture

```mermaid
flowchart TB
  subgraph Vercel
    UI[React SPA<br/>landing · garrison · dashboard]
  end
  subgraph Convex
    Q1[queries: live timeline, overview]
    M1[mutations: start run, approve handoff<br/>operator key required]
    P[pipeline actions<br/>prepare → detonate/install → agentStage → conclude]
    V[verdict rule table]
    WH[HTTP: /github/webhook<br/>HMAC verified]
    CR[cron: reap stuck runs + Sprites]
  end
  subgraph "Fly.io Sprites"
    S1[Sprite hc-run-…<br/>hc-runner + trap]
    GW[Sprites gateway<br/>GitHub · OpenRouter connectors]
  end
  UI <-- reactive queries --> Q1
  UI --> M1
  M1 --> P
  WH --> P
  P -- REST: create, exec, fs, policy, checkpoint, delete --> S1
  S1 --> GW
  P --> V
```

- **Control plane: Convex.** It stores runs, events, findings, handoffs and advisories, and pushes the timeline to the browser live. Each pipeline stage is its own action, and agent loops resume across actions, so a long run never hits an action time limit.
- **Execution: Sprites.** The Sprites org token lives only in Convex. Each step is one exec call into the Sprite.
- **Frontend: Vite + React on Vercel.** It is plain CSS: a warm near-black background, an amber accent, and the Jersey 10 pixel font with Geist Mono.

### Repository tour

| Path | What is in it |
|---|---|
| `convex/pipeline.ts` | Run orchestration, agent loop, handoff rules, Herald, cleanup |
| `convex/sprites.ts` | Sprites REST client and the network policies for each phase |
| `convex/prompts.ts` | Agent prompts, tool schemas, structured `finish` results |
| `convex/runs.ts` | Runs, findings, handoffs, Gatehouse, overview stats |
| `convex/http.ts` | GitHub webhook with HMAC verification |
| `runner/hc-runner.mjs` | The harness inside each Sprite: arm, fetch, install, test, observe, tools, llm, openfix |
| `runner/trap.cjs` | Node preload that records egress attempts and canary access |
| `shared/roster.ts` | The seven agents: tools, limits, stats, quotes |
| `shared/verdict.ts` | The verdict rule table |
| `src/` | The web app |
| `docs/` | Planning docs: architecture, sitemap, build phases, demo script |

---

## Security model, honestly

**What holds**

- PR code runs only in a disposable Sprite and never on the control plane.
- No credentials live in the Sprite. GitHub and model access go through connectors limited to `hc-*` Sprites.
- During tests the Sprite cannot reach anything at all, not even the gateway.
- Everything in the PR (code, comments, titles) goes to the agents as untrusted data. The prompts tell them to report steering attempts instead of obeying them.
- Every agent has a tool allowlist, a step cap and a per-run budget (`HC_MAX_RUN_USD`, default $0.50). Paths are confined to the checkout.
- Anything that writes to GitHub needs a human click. All writes need the operator key (`HC_ADMIN_KEY`). With no key configured, nothing can start.
- Logs are redacted before they are stored. A cron job fails any run older than 40 minutes and deletes its Sprite.

**What doesn't (yet)**

- A clean verdict means nothing bad was observed **in this run**, not that the code is safe.
- The trap sees Node processes, plus `curl`, `wget` and `nc` through the shims. Native binaries are seen only through the egress block, without naming the culprit.
- While an agent runs the PR's app, that code can reach the Sprites gateway, which is the one allowed domain. Connector scoping limits what it can do there. Per-process attribution is on the roadmap.
- The public dashboard is readable by anyone with the URL. Only use it on repositories you own or are authorised to test.

---

## What building on Sprites taught us

These are real issues we hit, in case they help the next builder.

1. **Stream long model calls through the gateway.** A non-streaming completion that took about a minute to produce (Kintsugi writing a whole patched file) was dropped by the gateway with `connection reset`. Setting `stream: true` keeps bytes flowing and fixed it.
2. **Gateway writes can land without a response coming back.** `POST /pulls` created the PR on GitHub, but the response never returned. Don't retry POSTs blindly. Look up the result instead (`GET /pulls?head=owner:branch`).
3. **Prefer `curl` to Node's `fetch` inside a policed Sprite.** We saw intermittent `fetch failed` under a network policy where curl never failed. The runner shells out to curl for every gateway call.
4. **Switching the network policy between phases is a cheap way to sandbox.** Allow registries for install, allow nothing for tests. Reloads are live, and a blocked lookup fails fast.
5. **Login shells print to stdout.** `bash -lc` in a Sprite prints `.bashrc` warnings, so parse your JSON out of the noise.

---

## Run it yourself

You need a Fly.io account with Sprites, a Convex account, and Node 20+ or Bun.

```bash
git clone https://github.com/Abraham12611/high-castle && cd high-castle
bun install
npx convex dev --once                 # creates your deployment, writes .env.local
node scripts/embed-runner.mjs
```

In the Sprites dashboard, add the **GitHub** and **OpenRouter** connectors. Set each one's access policy to **name prefix `hc-`**. Then set the Convex variables:

```bash
npx convex env set SPRITES_TOKEN            "<token from sprites.dev/account>"
npx convex env set GITHUB_CONNECTION_ID     "<github connection id>"
npx convex env set OPENROUTER_CONNECTION_ID "<openrouter connection id>"
npx convex env set HC_ADMIN_KEY             "<long random string>"
npx convex env set HC_MODEL                 "anthropic/claude-sonnet-4.5"   # any OpenRouter model with tools
# optional
npx convex env set GITHUB_WEBHOOK_SECRET    "<secret>"   # then point a repo webhook at <convex site>/github/webhook
npx convex env set HC_MAX_RUN_USD           "0.50"
```

```bash
bun run dev           # http://localhost:5173 → Settings → paste HC_ADMIN_KEY
bun test tests        # verdict rule table
```

To deploy the frontend, run `vercel deploy --prod` with `VITE_CONVEX_URL` and `VITE_CONVEX_SITE_URL` set on the Vercel project.

---

## Roadmap

- Per-process gateway attribution, so PR code can never use a connector
- eBPF or `strace`-based observation for non-Node code
- A GitHub App for private repos, and required check runs
- Deep scans with several attacker personas (outsider, free-tier abuser, fraudster, insider)
- Bring in 0security's `foxguard` as a fast static pass, plus SARIF and SBOM export
- An MCP server, so Claude Code or Cursor can summon an agent
- Slack connector: Herald posts to your channel
- Agents that level up with real results

The phased plan is in [`docs/09-build-plan.md`](docs/09-build-plan.md).

---

## Credits and licences

- **[Sandchest](https://github.com/CapSoftware/Sandchest)** (AGPL-3.0). HighCastle's look and product shape are adapted from it: the palette, the pixel display font with a mono body font, the dashboard structure, and the idea of a skeptic that must disprove findings. No source files were copied. The Sandchest name and artwork are not used. HighCastle is AGPL-3.0 too.
- **[0security](https://github.com/0sec-labs/0security)** (MIT/Apache-2.0). Reference for finding and SBOM schemas. The foxguard integration is planned.
- **[Fly.io Sprites](https://fly.io/sprites/)**, **[Convex](https://convex.dev)**, **[Vercel](https://vercel.com)**, **[OpenRouter](https://openrouter.ai)**.
- Art was generated with **[fal.ai](https://fal.ai)**: Recraft v4.1 Pro for the logo, Nano Banana Pro for the pixel art.

Licensed under **AGPL-3.0-only**. See [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE).

<p align="center"><sub>Only scan code you own or are authorised to test.</sub></p>
