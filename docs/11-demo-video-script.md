# 11 - Demo Video Script

Length target: 2:45. Format: screen recording of the demo clone with voiceover, plus a 25 s real-run insert. Numbers match `10-demo-clone-plan.md`. Adapted from the Airlock and 0.security transcripts (hook with the problem, show the proof, close with the tagline).

Before recording: speed 1x for scenario A, 2x for B except the approval clicks. Browser at 1440x900, dark mode, zoom 110%. Reset the clone (`?reset=1`). Close notifications.

On-screen disclosure (bottom-left caption, 0:05 and again at 2:00): "Dashboard footage uses seeded demo data. Real run shown at 2:05."

---

## 0:00 - 0:15 Hook (landing page)

Screen: Landing hero, castle art, counter ticking.

> Anyone on the internet can send your open source project a pull request. Tests pass, the diff looks fine, and it still steals your keys. AI reviewers read the diff and guess. HighCastle runs the pull request first.

## 0:15 - 0:35 The garrison

Screen: Scroll to the garrison strip, then open `/garrison`. Click Nyx: stats, favourite computer, quote. Click Q briefly.

> HighCastle is a garrison of seven AI security agents. Warden detonates pull requests. Nyx is the pentester. Q is the researcher. Magpie hunts secrets, Argus tries to prove every finding wrong, Kintsugi patches, and Herald writes it up. Each one works inside its own throwaway Fly.io Sprite.

## 0:35 - 0:55 The Keep (overview)

Screen: `/dashboard`. Pause on tiles, activity chart, open findings, Gatehouse count.

> Here is a month on the lanternjs project. 142 pull requests examined. 19 attacks contained. 163 Sprites created and destroyed. Seven findings fixed. Three runs wait in the Gatehouse for a human. The verdict is never decided by the model. A rule table in code decides, from what the sandbox observed.

## 0:55 - 1:25 Scenario A: the stranger's pull request

Screen: New run, `lantern-cli`, PR #2210, Warden. Click Start. Run detail timeline streams. Highlight the Sprite panel, the flagged postinstall, the blocked `telemetry-cdn.xyz`, the canary counter. Test result 12 / 12. Argus appears. Verdict badge: Suspicious · 90%.

> A stranger sends pull request 2210, a telemetry helper. Warden spins up a Sprite, locks the network, plants fake secrets, and runs it. All twelve tests pass. But the postinstall script read the npm token and tried to call an unknown host. The Sprite blocked it. Argus confirms the code path. Verdict: suspicious, ninety percent, and it waits for me.

## 1:25 - 2:00 Scenario B: find, approve, patch, verify

Screen: Run on `lantern-core`, PR #2204, Nyx. Show routes mapped, the PoC, the finding card with attack path. Verdict Needs changes · 88%. Handoff banner appears. Click **Approve**. Kintsugi streams, fix PR #2211 opens. Second banner. Click **Approve**. Nyx replays PoC in a fresh Sprite: 404. Finding becomes Fixed.

> Pull request 2204 adds an export endpoint. Nyx follows the org ID from the URL to the database and finds that any member can export any organisation. She writes a proof of concept and runs it. Argus reproduces it. Nyx proposes the next step: send Kintsugi to patch. I click approve. Kintsugi writes the smallest fix with a regression test, and opens a pull request. Then Nyx attacks the fix in a brand new Sprite. Four-oh-four. The path is closed.

## 2:00 - 2:25 Real run (insert from the real app)

Screen: Terminal or real dashboard. Show a real Sprite listed (`sprite list` or the Sprites dashboard), a real run page, the GitHub connector in the Sprites dashboard, the policy JSON, and a real checkpoint restore.

> This is the real thing. Each run is a Sprite. GitHub and OpenRouter are Sprites connectors, so no token ever enters the box. The egress policy is a DNS allowlist. A checkpoint takes about a second, and restore brings the disk back clean.

## 2:25 - 2:40 Honest limits (About page)

Screen: `/about`, rule table.

> The About page is the honest version. Seven rules decide the verdict. A clean result means nothing bad was observed in this run, not that the code is safe forever.

## 2:40 - 2:45 Close

Screen: Castle logo, tagline, repo URL, Fly.io and Sprites logos.

> HighCastle. Run the pull request before you trust it. Built on Fly.io Sprites.

---

## Shot list checklist

- [ ] Landing hero with counter
- [ ] Garrison grid, Nyx profile, Q profile
- [ ] Keep with all tiles
- [ ] Scenario A start to verdict
- [ ] Scenario B including both Approve clicks
- [ ] Real run insert
- [ ] About page
- [ ] End card

## Post copy (X / Bluesky / LinkedIn / Reddit)

> Stranger PRs are scary. HighCastle runs them first, inside a throwaway @flydotio Sprite with egress locked and fake secrets planted. Seven named AI agents (Warden, Nyx, Q, Magpie, Argus, Kintsugi, Herald) find, prove, patch, and re-attack. You approve every handoff. #Hacksgiving [repo link] [video]

## Submission blurb (1-2 sentences)

> HighCastle is a garrison of seven AI security agents that run stranger pull requests inside disposable Fly.io Sprites, using Sprites connectors for GitHub and model access so no credentials enter the sandbox. Agents hand work to each other (pentest, verify, patch, re-attack) only after the maintainer approves, and a rule table, not the model, decides the verdict.
