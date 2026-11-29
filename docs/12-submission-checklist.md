# 12 - Submission Checklist and Compliance

Source: https://fly.io/hacksgiving/

## Rules to satisfy

| Rule | Status | How |
|------|--------|-----|
| Window: Nov 23-29, 2026. Project must be built during the week | [ ] | Commit history shows the work. Credit base repos openly (see below) |
| Agent runs on Fly.io Sprites | [ ] | Per-run Sprites, optionally control plane on a Sprite |
| Uses at least one Sprites connector | [ ] | GitHub and OpenRouter connectors |
| Fly.io account | [ ] | Sign up, Free plan |
| One entry per developer | [ ] | |
| Follows Fly.io Terms of Service | [ ] | No abuse, no scanning of code you are not authorised to test |
| Submission: code link, demo, 1-2 sentence description | [ ] | Form linked on the Hacksgiving page |
| Social post tagging @flydotio with short demo | [ ] | Copy in `11-demo-video-script.md` |
| Deadline: midnight PST Sunday Nov 29 | [ ] | Submit early. Do not wait for polish |

Judging is by named judges from Fly, Box, TypeSafe AI, Pinecone, Ollama and Apify. A working Sprite plus connector path matters more than polish. The Weird Uncle Award ($1,000) goes to the strangest agent. The named garrison with profile quotes and favourite computers is the pitch for that.

## Reuse disclosure (be explicit, it protects the entry)

Because the brief says "built during Hacksgiving week", state plainly in the README:

> HighCastle is built on a fork of Sandchest (AGPL-3.0) and uses components from 0security (MIT/Apache-2.0). Sprites integration, the agent garrison, the handoff engine, the verdict rule table, and the open source PR workflow were written during Hacksgiving week.

Keep a `NOTICE` file with: project names, URLs, licences, upstream commit hashes, and a list of the directories reused unchanged vs adapted.

## Licence duties

- Sandchest is AGPL-3.0: HighCastle must be AGPL-3.0, source public, network users can get the source. Add a "Source" link in the footer.
- Sandchest name, logo and artwork are trademarks and not licensed: remove them all.
- 0security: MIT or Apache-2.0. Do not copy `enterprise/`.
- Run `rg -i "sandchest|cap software"` before the final commit. Only `NOTICE` and `LICENSE` should match.

## Safety and acceptable use

- Show "Only scan code you own or are authorised to test" in the product and in the README.
- Test repos used in the demo are your own (`hc-testbed-*`).
- Do not ship a PoC generator that targets anything outside the Sprite's localhost. The `run_cmd` allowlist must block external hosts (egress policy enforces this too).
- Findings visible only to people who can push to the repo. For public repos, post only a check status on the PR, never exploit details.

## Pre-submit checks

- [ ] Fresh browser, public URL loads, sign-in works
- [ ] One real run completes on the deployed app
- [ ] `sprite list` shows no orphan `hc-run-*` Sprites afterwards
- [ ] No secrets in repo (`git log -p | rg -i "token|secret|key"`), `.env` ignored
- [ ] README includes: what it is, screenshot, architecture diagram, Sprites usage (list the connectors), setup steps, licence, disclosure
- [ ] Video under 3 minutes, captions on, disclosure caption present
- [ ] Post published, link copied
- [ ] Form submitted, confirmation saved

## README outline

1. Title, tagline, screenshot
2. What it does (3 bullets)
3. The garrison (table of 7)
4. How it uses Sprites (isolation, egress policy, checkpoints, connectors)
5. Run lifecycle diagram
6. Verdict rule table
7. Quick start (env vars, `bun install`, dev Postgres, run)
8. Roadmap (phases 5-8)
9. Credits and licences
