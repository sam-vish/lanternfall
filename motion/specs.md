# Motion specs — taken from the reference, mapped onto LANTERNFALL

**Reference:** https://cuberto.com (Awwwards multi-time Agency of the Year / Site of the Day; picked by me because
prompt 05's URL was left as a placeholder — logged in PROGRESS.md).
**Recording:** `scripts/check/ref-record.ts` → `motion/ref/ref.webm`, 1440×900, 30 fps frames in `motion/ref/frames/`,
event log `motion/ref/log.json` (intro, full wheel scroll with reader pauses, then hovering 8 links/buttons).
**Method:** frame-by-frame crops (`motion/ref/head-zoom.png`, `scroll-sheet.png`, `hover-nav.png`), positions read per
2-frame step (66.7 ms) as a fraction of the travel, curves fitted to standard eases. Colours, fonts, images and layout of
the reference are ignored completely — only timing and mechanics are taken.

## What the reference does (every distinct animation found)

| # | name | trigger | what moves | properties | duration | delay / stagger | easing (fitted) |
|---|---|---|---|---|---|---|---|
| R1 | **Word rise in a line mask** | page load; each heading on scroll-in | words, inside an `overflow:hidden` line | translateY 100% → 0 | ≈ 0.80 s | words +0.12 s; line 2 +0.25 s after line 1 | quart out ≈ `cubic-bezier(0.165, 0.84, 0.44, 1)` — measured 0.30 of travel at 83 ms, 0.72 at 250 ms, 0.83 at 333 ms, ≈1 at 800 ms |
| R2 | Paragraph line fade-rise | after its heading, and on scroll-in | lines of body copy | translateY ≈ 30% of line → 0, opacity 0 → 1 | ≈ 0.6 s | +0.08 s per line; starts ≈ 0.3 s after the heading | `cubic-bezier(0.25, 1, 0.5, 1)` (est.) |
| R3 | Card / list lift | scroll-in | service cards, project tiles, stat cards, logos | translateY ≈ 60 px → 0, opacity, the service card also shifts light grey → dark fill | ≈ 0.9 s | +0.1 s | `cubic-bezier(0.22, 1, 0.36, 1)` (est.) |
| R4 | Panel wipe between sections | scroll-linked | the next section as a panel with ≈40 px rounded top corners | slides up over the previous one; corners flatten as it fills | scroll-scrubbed | — | linear with scroll |
| R5 | **Label roll on hover** | pointer enters a nav link / button | the label and a copy of it stacked below | translateY 0 → −100% while the copy comes from +100% → 0 | ≈ 0.28 s (≈ 8 frames) | — | `cubic-bezier(0.76, 0, 0.24, 1)` (in-out, est.) |
| R6 | Lagging cursor dot | pointer move | a small ink dot | follows with lag (≈ 0.15 s), grows over links | continuous | — | spring/lerp |
| R7 | Hero card scale-in | page load | the video card | scale ≈ 0.94 → 1, opacity 0 → 1 | ≈ 1.0 s | after the heading | expo out (est.) |

R1, R5 and R6 were measured; R2, R3, R4, R7 are estimated from the scroll sheet (fewer frames per animation while scrolling).

## The four I took, mapped onto LANTERNFALL (all slowed 15–20%: this is a storybook)

| ours | from | used for | spec (ours) |
|---|---|---|---|
| **M1 Word rise** | R1 | the LANTERNFALL title (per letter) and every landing line (per word) | translateY 105% → 0 inside a per-word mask, **0.95 s**, words +0.07 s (title letters +0.05 s), line delay +0.28 s, `cubic-bezier(0.165, 0.84, 0.44, 1)`. Exit (leaving a landing) = the same words dropping back into their masks, 0.45 s, stagger 0.03 s, `cubic-bezier(0.55, 0, 0.68, 0.53)` |
| **M2 Line fade-rise** | R2 | small info lines: "Aug 31 · Lake Mirelle", "Music on the docks from 7pm…", the footer line | translateY 0.55 em → 0 + opacity, **0.72 s**, +0.1 s per line, starts 0.35 s after its headline, `cubic-bezier(0.25, 1, 0.5, 1)` |
| **M3 Digit roll** | R5 (the roll mechanic) | the lantern counter ticking up ("4,812 lanterns in the sky") | each digit is a column 0–9 that rolls to its new value: translateY to −n em, **0.42 s** per digit, rightmost digit first, +0.05 s per place, `cubic-bezier(0.76, 0, 0.24, 1)` |
| **M4 Brush reveal + landing settle** | R4 + R7 (a wipe, and a scale-in) | transitions between landings: the banner headline is painted in left → right (clip inset 100% → 0), copy blocks settle from scale 0.97 → 1 | clip **1.1 s** `cubic-bezier(0.22, 1, 0.36, 1)`; settle 1.0 s expo out |

Not taken: R3 (we have no card grids), R6 (the pointer is already the wind in our world — a cursor dot would fight it).

## Where it lives
`src/ui/overlay.ts` → `attachMotion(copy, banner)`: splits `[data-split]` into word/letter masks and `[data-line]` into lines;
plays M1/M2 when a block reaches its landing (shown > 0.6, i.e. on the snap) and the exit when it leaves (shown < 0.4).
Because the page snaps to a landing whenever a reader stops near one, a resting page always ends with the text fully in.
`odometer()` (M3) drives the counter in `ui/wish.ts`. Side-by-side strips: `shots/milestones/05-motion/`.
