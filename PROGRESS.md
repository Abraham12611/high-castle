# HighCastle Progress Tracker

Last updated: (fill in)
Hackathon deadline: midnight PST, Nov 29, 2026

| Phase | Name | Status | Done / Total | Notes |
|-------|------|--------|--------------|-------|
| 0 | Foundation and spikes | in progress | 5 / 8 | Repo, Convex project, brand art, runner done. Needs Sprites token + connectors (0.5, 0.6, 0.8) |
| 1 | Vertical slice: Warden on a Sprite | code written, untested live | 8 / 10 | sprites.ts, runner, trap, pipeline, verdict+tests. Testbed repos not made |
| 2 | Agents and handoffs | code written, untested live | 9 / 12 | Nyx, Argus, Kintsugi, Q, Magpie, Herald, handoffs, Gatehouse. Fix check wired |
| 3 | Look, lore, polish | in progress | 6 / 8 | Design system, landing, garrison, about done. No /demo mode |
| 4 | Submission | not started | 0 / 5 | |
| 5 | Hardening | later | | |
| 6 | GitHub App and multi-tenant | later | | |
| 7 | More agents and surfaces | later | | |
| 8 | Self-hosting and docs | later | | |
| D | Demo clone (separate) | not started | 0 / 9 | see `docs/10-demo-clone-plan.md` |

## Cut line check (required for submission)

- [ ] Sprite per run, destroyed after
- [ ] Sprites connector used, no key in Sprite
- [ ] Warden real signal under locked egress
- [ ] Verdict from rule table in UI
- [ ] One approved handoff (Nyx to Kintsugi)
- [ ] Garrison page, 7 profiles
- [ ] Reskinned dashboard
- [ ] Public repo, README, LICENSE, NOTICE
- [ ] Demo video
- [ ] Posted and submitted

## Log

| Date/time | What happened | Next |
|-----------|---------------|------|
| | | |

## Open questions

- Can a new Sprite start from a checkpoint or copy, or do we need a warm pool?
- Does the gateway identify the Sprite or the calling process?
- Does `git clone` work through the GitHub connector, or only REST?
- Exact network policy endpoint and payload (check `openapi.json`).
