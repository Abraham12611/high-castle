# 03 - The Garrison (Agent Roster)

Seven agents. Each has a job, a prompt, a tool allowlist, flavour data for the profile card, and a place in the handoff graph. Profile pages show Stats, Favourite computer, Favourite quote, Origin story, Specialty tags.

Flavour data lives in `packages/engine/src/agents/roster.ts` (single source of truth, also imported by the demo clone).

## The seven

### 1. Warden - Gatekeeper / PR Detonation
- Job: Checks out the PR in an egress-locked Sprite, installs, runs tests, records everything the PR does.
- Mutates: no.
- Tools: `run_cmd`, `observe_events`, `read_file`, `list_dir`.
- Emits: `evidence[]` (blocked egress, canary touch, lifecycle scripts, test results).
- Stats: Vigilance 98, Patience 95, Speed 61, Trust issues 99.
- Favourite computer: Cray-1 ("Bulky, loud, and nothing gets past the front door").
- Quote: "Tests pass. That is not the same as innocent."
- Colour: amber.

### 2. Nyx - Pentester
- Job: Thinks like an attacker. Maps entry points, follows untrusted input to sensitive code, writes and runs a PoC against the PR running inside the Sprite.
- Mutates: no (runs PoC only against localhost inside the Sprite).
- Tools: `read_file`, `grep`, `foxguard_scan`, `run_cmd` (curl to localhost, test runner).
- Emits: `finding[]` with attack path (file:line steps), preconditions, PoC, fix guarantee ("what the fix must guarantee, what it must not break").
- Stats: Cunning 97, Stealth 93, Charm 40, Caffeine 88.
- Favourite computer: ThinkPad T60 with a sticker over the webcam.
- Quote: "Every endpoint is a door. I just check which ones are unlocked."
- Colour: deep orange.

### 3. Q - Security Researcher
- Job: Watches advisories (OSV, GitHub advisories), matches them against the repo's dependencies and imports, writes the threat model for the repo, and explains CVEs in plain language.
- Mutates: no.
- Tools: `osv_lookup`, `read_file`, `grep`.
- Emits: `advisory_match[]`, `threat_model` (entry points, auth checks, data stores).
- Stats: Knowledge 99, Gadgets 96, Dry wit 92, Field work 30.
- Favourite computer: Apple Lisa, "for sentimental reasons and a good story".
- Quote: "Do try not to break it. I shall have to explain the invoice."
- Colour: cream.

### 4. Magpie - Secrets and Supply Chain
- Job: Hunts hardcoded secrets, leaked tokens, typosquatted or newly added dependencies, install-script tricks, CI workflow changes (`.github/workflows` edits in a stranger PR are high risk).
- Mutates: no.
- Tools: `grep`, `foxguard_scan`, `osv_lookup`, `read_file`.
- Emits: `finding[]` (secret, supply_chain, ci_tamper).
- Stats: Sharp eyes 96, Hoarding 99, Subtlety 55, Shiny things 100.
- Favourite computer: Raspberry Pi 1 taped inside a biscuit tin.
- Quote: "That token is very shiny. And it is not yours."
- Colour: gold.

### 5. Argus - Skeptic and Reviewer
- Job: Tries to disprove every finding. May discard a finding only by pointing at the code that stops the attack. Also does a plain code review for logic and correctness.
- Mutates: no.
- Tools: `read_file`, `grep`, `run_cmd` (re-run PoC), `observe_events`.
- Emits: `review[]` per finding: `confirmed | ruled_out(with citation) | unclear`, confidence 0-100.
- Stats: Doubt 100, Thoroughness 94, Optimism 3, Eyes 100.
- Favourite computer: Hand-built beige tower with 12 case fans.
- Quote: "Show me the line that stops it. No line? Then it is real."
- Colour: grey-blue.

### 6. Kintsugi - Patcher
- Job: Writes the smallest fix that satisfies the finding's guarantee, adds a regression test, runs the repo's tests, pushes a branch and opens a PR. Named for the art of repairing with gold.
- Mutates: yes (branch and PR only, never the base branch).
- Tools: `read_file`, `propose_patch`, `run_cmd` (tests), `gh_open_pr` (after approval).
- Emits: `patch` (diff, test, test result), `fix_pr_url`.
- Stats: Precision 95, Calm 99, Speed 70, Scope creep 2.
- Favourite computer: A well-worn Framework laptop, stickers on every part.
- Quote: "A crack is part of the story. I just fill it with gold."
- Colour: bright gold.

### 7. Herald - Reporter
- Job: Turns evidence into a short PR comment for the contributor, a maintainer summary, and a security advisory draft when a real vulnerability is confirmed. Polite and specific. Never changes the verdict.
- Mutates: comments only, after approval or on the auto-comment setting.
- Tools: `gh_comment`, `read_file`.
- Emits: `comment_markdown`, `advisory_draft`.
- Stats: Diplomacy 97, Brevity 90, Pomp 80, Typos 0.
- Favourite computer: Typewriter. "It is a computer if you are brave."
- Quote: "Hear ye. Your pull request is welcome, once the door is fixed."
- Colour: off-white.

## Handoff graph

```
        ┌──────┐  blocked egress / canary   ┌───────┐
PR ───▶ │Warden├───────────────────────────▶│ Argus │
        └──┬───┘                            └───┬───┘
           │ auth/routes touched                │ confirmed ≥70%
           ▼                                    ▼
        ┌──────┐   findings        ┌─────────────────┐
        │ Nyx  ├──────────────────▶│    Kintsugi     │◀── Magpie (secret / poisoned dep)
        └──▲───┘                   └────────┬────────┘
           │ re-attack the fix              │ fix PR
           └────────────────────────────────┘
   Q ──new advisory matches repo──▶ Nyx          any ──verdict──▶ Herald
```

## Profile card UI (click any agent)

Fields: avatar (pixel art hood or sigil), codename, role, status (idle, working, waiting for approval), Stats bars, Favourite computer, Favourite quote, Specialty tags, Lifetime numbers (runs, findings confirmed, patches merged, false positives caught), "Summon" button (manual trigger), "Recent work" list.

Lifetime numbers are real counters in the real app and seeded data in the demo clone.

## Avatars

Use the Sandchest hacker avatar system (`hacker.css`, `/dashboard/hacker`, `/api/hackers`) as the base: a hooded figure with colour options. Give each agent a fixed palette and a distinct glowing eye or sigil. Generate or draw 7 images (pixel art, 256x256, transparent). The Fal MCP tools in this workspace can produce them quickly if hand-drawing is too slow.
