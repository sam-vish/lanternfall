# LANTERNFALL — project bible

Read this before every task. SPEC.md has the story and the beats.

## What this is
A one-page scroll site for LANTERNFALL, a fictional lantern festival in a lakeside storybook town.
Everything on screen is drawn live in code: SVG ink line art with watercolor washes, plus a canvas layer for the lantern sky.
The pipeline is film first, page second: we make a 30s film in code, then turn that film into the scroll page.

## Hard rules
- ZERO image, model, video or audio files. Every drawing is SVG built from TypeScript, every texture is an SVG filter or canvas code.
  Web fonts are the only allowed download.
- One story timeline drives everything: `story(t)` with `t` in [0,1] sets the camera (SVG viewBox / layer transforms),
  time of day, character positions, lantern count and UI state.
  - Film mode (`?mode=film`): t comes from time. This is what gets rendered to MP4.
  - Page mode (default): t comes from scroll.
  Idle motion (walk cycles, wind, water, lantern bob) reads global time and is fine outside the timeline.
- Never say a task is done without running the verify loop and looking at the frames yourself.

## Stack
- Vite + TypeScript, no framework. Node 22.18+.
- **line-art-animation** skill + its `lib/` (ink.ts, gait.ts, motion.ts, daynight.ts): characters, walk/ride cycles, springs, wind,
  day-to-night palette, deterministic frame capture. Install: `git clone https://github.com/JDhruv14/line-art-animation .claude/skills/line-art-animation`
  and copy its `lib/` into `src/lib/`. Follow its SKILL.md rules (two-stroke limbs, planted feet, gait() not sine bobbing, one figure approved before the rest).
- **Rough.js**: the pencil-sketch layer for the opening beat.
- **Canvas 2D** layer for the lantern sky (thousands of lanterns; SVG can't hold that many).
- **GSAP + ScrollTrigger + Lenis**: scroll scrubbing, snapping, text motion.
- **sakuga-vfx** `input` and `button` only, for the wish form. Skip the toggle (it embeds painted frames).
- **Supabase** for the wish lanterns. **ffmpeg** for video. Deploy on **Vercel**.

### Override of one line-art-animation rule
The skill says "the component is a card, the page never changes colour." Not here. LANTERNFALL is full-bleed:
the scene fills the viewport and the sky colour change across the page is the point. Every other rule of the skill applies.

## Art direction: a picture book drawn in ink
- Thin warm-black ink lines on paper, curved and slightly wobbly, never ruler-straight.
- Colour is a watercolor wash under the ink: flat fills pushed through an SVG `feTurbulence` + `feDisplacementMap` filter
  so edges bleed a little past the lines, plus a faint paper grain over everything.
- Depth comes from layers: far mountains, lake, far shore, mid town, near street, foreground. Each layer moves at its own rate.
  Far layers are paler and bluer.
- Palette tokens (src/style/palette.ts). Use these as the wash colours and feed them into daynight.ts:
  - paper `#F3EBDD`, ink `#2B2A33`
  - sky day `#8EC3E6`, dusk `#F2A86B`, violet `#7A5BA6`, night `#1E2448`
  - lake `#6FA8D6`, mountain `#4F6FA8`, snow `#EEF2F7`, foliage `#6BAA5A`
  - roof red `#D9573B`, wall cream `#F6E3B4`, shutter blue `#3E74B8`, awning yellow `#F2C94C`
  - lantern `#FFC861`, lantern glow `#FFE3A1`, Ollo beak `#F2A33A`

## Performance budget
- 60fps on an M1 MacBook Air at 1440p. Keep under ~4,000 live SVG path elements; anything bigger becomes canvas.
- Lanterns: one canvas, pre-rendered glow sprite drawn with drawImage, max 5,000.
- Mobile (< 768px): half the townsfolk and lanterns, no displacement filter on far layers.

## File structure
```
src/
  main.ts                 boot, mode switch, run loop
  lib/                    copied from line-art-animation
  story/timeline.ts       story(t): single source of truth
  story/beats.ts          beat ranges + landing points from SPEC.md
  style/palette.ts  style/wash.ts (watercolor filter)  style/paper.ts
  scene/layers.ts         parallax layer stack + camera
  scene/sky.ts  scene/mountains.ts  scene/lake.ts  scene/town.ts  scene/market.ts  scene/dock.ts
  characters/ollo.ts  characters/pip.ts  characters/townsfolk.ts  characters/easterEgg.ts
  lanterns/sky.ts         canvas lantern layer + wish lanterns
  sketch/rough.ts         pencil pass for beat 1
  ui/overlay.ts  ui/wish.ts
  data/supabase.ts
scripts/
  shots.ts                stills at every beat, 3 viewports
  scrollrec.ts            real scroll recorded at 20fps for review
  (capture.ts comes from line-art-animation)
```

## Verify loop (after every change)
1. `npm run typecheck`.
2. `npm run shots`: PNGs at t = 0, 0.1 ... 1.0 for 1440x900, 1920x1080, 390x844. Open and look at every one.
3. Anything that moves: use `?debug` + `window.__step()` and make a zoomed frame strip. Check feet don't slide, limbs don't break,
   nothing pops between frames.
4. Fix, re-run, then report what you checked.
