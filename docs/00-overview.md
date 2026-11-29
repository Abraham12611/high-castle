# 00 - Overview

## One line

HighCastle runs a stranger's pull request inside a disposable Fly.io Sprite, lets a team of named AI security agents attack, inspect and patch it, and gives the maintainer a proven verdict.

## Problem

Open source maintainers receive PRs from people they have never met. Reading a diff is not enough. A PR can pass every test and still ship a malicious `postinstall`, read a CI secret, call out to an unknown host, or add a broken-access-control bug. Maintainers are often solo and unpaid. Existing AI reviewers read the diff and guess.

## Solution

Run the PR before trusting it, in a box that is safe to wreck.

- Each PR gets its own Sprite (hardware-isolated Linux VM). Egress is locked by a Sprites network policy. Canary secrets are planted. Everything the PR does is observed.
- Specialist agents work in that Sprite: one detonates and watches, one pentests, one researches CVEs, one hunts secrets and supply-chain tricks, one challenges findings, one patches, one writes the report.
- An agent that finishes can propose the next agent ("Nyx found 2 issues. Send Kintsugi to patch?"). The maintainer approves with one click.
- The verdict (Safe, Needs changes, Suspicious, Inconclusive) is chosen by a rule table in code from observed evidence. Models only write the explanation.

## Users

| User | Need |
|------|------|
| Solo open source maintainer | Safe triage of stranger PRs without reading every line |
| Small OSS org with a few reviewers | One queue of PRs that need a human, with evidence attached |
| Vibe coder shipping an AI-written repo | Attack-and-patch pass before release |
| Contributors | Clear, polite feedback and a fix suggestion rather than a silent rejection |

## Primary use case (the demo path)

1. Maintainer connects a GitHub repo (read-only).
2. A stranger opens PR #418.
3. Warden detonates it in a Sprite. Tests pass, but the sandbox logs a blocked outbound call to an unknown host and a touched canary key.
4. Argus (skeptic) confirms the signal. Verdict: Suspicious, routed to the maintainer, confidence 90%.
5. For a second PR with a real bug, Nyx finds a broken access control path with a runnable PoC. HighCastle proposes "Send Kintsugi to patch". Maintainer clicks Approve.
6. Kintsugi opens a fix PR with a regression test. Nyx re-attacks the fix in a fresh Sprite and confirms the attack path is closed.
7. Herald posts a short comment on the PR and updates the dashboard.

Other use cases the same system covers: dependency bump PRs, AI-written PRs, scheduled deep scans, new-CVE watch (Q to Nyx).

## Hacksgiving fit

| Requirement | How HighCastle meets it |
|-------------|-------------------------|
| Agent runs on a Sprite | Every agent run executes in its own Sprite. The web control plane can also live on a Sprite (port 8080 URL). |
| Uses at least one Sprites connector | GitHub connector (clone, comment, open PR, no token in the Sprite). OpenRouter connector (model calls with no key in the Sprite). Custom API connector for OSV advisories (optional). |
| Built during the week | Fork-and-adapt work is done during the week. Disclose reused code, see `12-submission-checklist.md`. |
| Demo and code link | Public repo plus recorded video (script in `11`). |
| Weird Uncle Award angle | Named agents with stats, favourite computers and quotes. A castle theme. |

## Scope

In scope for the hackathon MVP:
- GitHub repo connection (OAuth via Sprites connector, or a personal token to start).
- PR-triggered and manual runs.
- Agents: Warden, Nyx, Argus, Kintsugi, Herald (Q and Magpie are lighter, see build plan).
- Approval-gated handoffs.
- Dashboard: Overview, Runs, Findings, Agents, Repos, Settings.
- Roster pages with agent profiles.

Out of scope until later: billing, teams and SSO, GitLab and Bitbucket, private-repo GitHub App at scale, self-hosting docs, fine-tuned models.

## Honest limits (to state in the product and the About page)

- A clean verdict means "nothing bad observed in this run", not "safe forever".
- Dynamic detonation only catches behaviour that triggers in the test or install paths we exercise.
- The model never changes a verdict. If the model is wrong, the evidence tab still shows what was observed.
- Only scan code you own or are authorised to test.

## Name and theme

HighCastle: a keep on a hill. Seven agents are the garrison. Pages use castle words lightly (Keep = overview, Garrison = agents, Ramparts = runs, Gatehouse = approval queue, Armory = fix PRs). Keep nav labels plain for clarity, use castle words in headings and flavour text only.
