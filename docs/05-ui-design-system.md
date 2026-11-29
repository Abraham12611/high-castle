# 05 - UI Design System

Derived from the 25 reference screenshots (Sandchest landing page, dashboard Overview, Scans, Findings, CVEs, Repos, Settings). Goal: same feel, HighCastle identity.

Reference folder: `C:\Users\DELL\Pictures\screenshots\` (files `Screenshot 2026-11-29 1504xx` to `1508xx`). Copy values from Sandchest's `globals.css`, `app.css`, `hacker.css`, `rig.css` instead of re-measuring pixels. The values below are approximations from the screenshots.

## Mood

Dark, warm, pixel-art terminal. Near-black brown background, amber as the single accent, cream text. Everything looks like a CRT in a dim room. Dense information, generous row spacing, hairline borders, no rounded corners beyond 2px, no gradients except a soft amber glow behind the primary CTA and the hero.

## Colour tokens (approximate)

| Token | Value | Use |
|-------|-------|-----|
| `--bg` | `#0c0907` | page |
| `--panel` | `#14100c` | cards, windows |
| `--line` | `#2a2117` | hairlines, row dividers |
| `--text` | `#fff1d6` | headings, titles |
| `--muted` | `#b89a6e` | secondary text, nav inactive |
| `--dim` | `#7a6548` | tertiary, timestamps |
| `--amber` | `#ffc244` | primary buttons, active tab underline, numbers |
| `--amber-dark` | `#c98a1e` | button bottom edge (2px "pressed" border) |
| `--sev-critical` | `#ff5a36` | critical |
| `--sev-high` | `#e8743a` | high |
| `--sev-medium` | `#f0a030` | medium |
| `--sev-low` | `#8a7455` | low |
| `--ok` | `#ffc244` | success uses amber, not green |

Verdict colours for HighCastle: Safe = amber outline, Needs changes = orange, Suspicious = critical red-orange filled, Inconclusive = muted.

## Typography

- Display / page titles / big numbers: pixel font (Sandchest uses a bitmap-style heading font; read its `layout.tsx` and `globals.css` for the exact `@font-face` or Google font name and copy it).
- Body, tables, nav, buttons: monospace (JetBrains Mono or the one Sandchest loads).
- Sizes: page title 56px pixel font. Section title 28px pixel. Body 14px mono. Table meta 12px mono muted.

## Components (and where they appear in the screenshots)

| Component | Spec | Seen in |
|-----------|------|---------|
| Top nav | Logo left, links (muted, active = cream with 2px amber underline), agent chip (icon + name in bordered box), amber "Get started" button | all dashboard shots |
| Primary button | Amber fill, dark text, 2px darker amber bottom border, slight glow on hero | "Get started", "Deep scan", "Save" |
| Secondary button | Transparent, 1px `--line` border, cream text | "Try the live demo", "Add repositories" |
| Tabs | Text only, active = cream + amber underline, count in muted (`Open 10`) | Findings, Scans, CVEs |
| Filter chips | Bordered rectangles, small mono (`Critical`, `High`, `Medium`, `Low`, `Low confidence`) | Findings, CVEs |
| Select | Bordered, chevron (`All repositories`) | most lists |
| Severity signal | 4 small vertical bars rising left to right. Filled count = severity (critical 4, high 3, medium 2, low 1). Colour by severity. Followed by label | Findings, Overview, Repos |
| List row | Full width, bottom hairline, left severity + title (cream, bold mono), second line muted `repo path:line`, right relative time | Findings |
| Stat tile | Muted label, huge pixel number in cream, tiny bar sparkline in amber below, muted comparison line | Overview |
| Activity chart | Stacked square blocks per day, amber for reviews, orange-red for deep scans, dotted gridline at max | Overview |
| Open findings meter | Row of small squares, filled per severity colour, then count table below with signal icons | Overview |
| Window card | Title bar with label left and `···` right, hairline border, `--panel` bg | landing step cards ("Install Sandchest", "Your hacker", "Deep scan") |
| Status dot | Small square: hollow = running, filled amber = done | Scans, Recent scans |
| Code block | `--panel` bg, hairline border, line numbers muted, `+` lines highlighted with amber left bar and tinted bg | finding example |
| Comment card | Bot avatar, name, `bot` badge, severity pill (filled), confidence text, CWE tag, bold sentence, numbered attack path with amber file links | finding example |
| Footer | 4 columns, small caps amber headings (PRODUCT, OPEN SOURCE, LEGAL) | landing |
| Hero art | Large pixel-art object (treasure chest with dissolving pixel particles). HighCastle: pixel-art castle on a hill with glowing window and drifting amber pixels | landing |
| Pixel particle sections | Dithered dots forming swooshes and cubes ("Surfacing right now", "Can't push / no shell / no network" box) | landing |
| Counter | Giant pixel number with soft shadow, label underneath | landing |

## HighCastle-specific additions

| Component | Spec |
|-----------|------|
| Agent card | Window card: avatar left, codename in amber pixel font, role muted, status dot, 4 stat bars made of squares, quote in italics at the bottom |
| Agent chip (nav) | Same as Sandchest hacker chip, shows the agent currently running or the last used |
| Handoff banner | Left amber bar, text "Nyx found 2 issues. Send Kintsugi to patch?", right buttons `Approve` (primary) and `Decline` (secondary), est. cost |
| Run timeline | Vertical list. Each step: square status dot, agent name chip, one-line action, elapsed time. Click expands a "receipt" (command, redacted output) |
| Containment counters | 4 tiles: Blocked egress, Canary touched, Scripts flagged, Writes outside workspace |
| Sprite panel | Small window card: `hc-run-9f3a`, state (running/warm/cold), checkpoint list, "Destroyed in 42m" |
| Verdict badge | Large pill with verdict and confidence ("Suspicious · 90%") |
| Chain breadcrumb | `Warden → Argus → Nyx → Kintsugi → Nyx` with current step highlighted |

## Motion

- Loading: block-by-block fill (pixel bars), not spinners.
- New timeline rows slide in 120ms.
- Counters tick up with a short step animation.
- Respect `prefers-reduced-motion`.

## Implementation notes

- Do not introduce Tailwind or a component library. Use Sandchest's CSS files and extend them.
- Put new tokens in `apps/web/src/app/highcastle.css` and import after `globals.css`.
- Rename brand strings and swap the logo. Sandchest's name and logo are trademarks and are not covered by its licence (see `12-submission-checklist.md`). Do not ship their chest artwork, or their hacker art. Redraw or generate new pixel art.
