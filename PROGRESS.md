# LANTERNFALL — build progress

Project root: `lanternfall-kit/` (this folder). Run `npm run dev` → http://localhost:5173
Milestone screenshots for the video: `shots/milestones/<step>/`.
If context is lost: read this file top to bottom, then continue at the first step not marked DONE.

## Conventions decided in step 00 (all later steps rely on these)
- World = one side-on panorama on the main plane (depth 1): market street x 0–2300, dock x 2480–2860, lake x 2560–7200.
  Constants in `src/scene/world.ts` (GROUND 600, WATER 640, REF camera 3600,470, FS 0.5 townsfolk, OLLO_S 0.66).
- Each layer is its own full-viewport `<svg>`/`<canvas>` at depth d (`src/scene/layers.ts`). Camera {x,y,zoom};
  a layer sees centre REF + (cam − REF)·d. Layer-local coords match the main plane when the camera is at REF.
- Colour: every wash uses `fill: var(--c-<name>)`. `palette.ts → layerVars()` grades every named colour per layer
  (ambient light by story t + distance haze), set only when t changes. Ink = `currentColor` = `--ink`, paper = `.pp`.
- `draw.ts`: `plane()` = wash group (url(#wash) turbulence+displacement) under an ink group (url(#ink) wobble).
- Film clock: `beats.ts FILM_KEYS` — 30 s storyboard, trapezoid ramps, 1.5 s holds on each landing. `filmT(s)`, `filmS(t)`.
- URL flags: `?mode=film`, `?t=0.42` (freeze story t), `?debug` (__step), `?clock=2`, `?view=chars`.
- Scripts: `npm run shots [-- --t 0.62 --vp 1920x1080 --out dir --q "view=chars"]` → shots/latest + contact sheets.
  Ad-hoc checks live in `scripts/check/`.

## Blockers known up front
- Prompt 05: the reference URL is a placeholder (`<PASTE URL ...>`). → will pick an award-winning site myself and log which.
- Prompt 06: no Supabase URL/key in env, no Docker for a local Supabase. → client code written against the real schema
  with a local fallback store so the page works; to be wired to the real project by adding `.env`.
- Prompt 07: deploy is done manually by the user (per instructions) — build + vercel.json prepared, not deployed.

---

## 00 — Setup: DONE
Built:
- line-art-animation skill cloned into `.claude/skills/line-art-animation`; SKILL.md, all references/, examples/village read; `lib/` copied to `src/lib/`.
- Vite 8 + TS, deps: roughjs, gsap, lenis, @supabase/supabase-js, fontsource Fraunces + Caveat (self-hosted fonts); Playwright (dev) + Chromium headless shell.
- Every file in CLAUDE.md's structure exists (stubs with a one-line comment), plus `scene/world.ts`, `scene/world-build.ts`, `style/draw.ts`, `characters/sheet.ts`.
- `story(t)` stub pans a placeholder stack (market → lake → tilt up → back) and moves the sky through the 4 SPEC colours.
- `main.ts`: page mode (Lenis, 1200vh), film mode (30 s clock), `?t`, `?debug` stepping in both.
- `scripts/shots.ts` + `npm run shots`.
Checked:
- typecheck clean; shots at 3 viewports: sky goes day blue → orange/violet dusk → night; parallax pan and tilt correct.
- `scripts/check/modes.ts`: wheel scrolling moves t 0.10 → 0.81 over 6 wheel steps; film mode advances t with time.
Problems left: paper mottle too heavy, haze too grey — to tune in 01 Part B (placeholders only).
Shots: `shots/milestones/00-setup/`

## 01 Part A — Ollo + Pip: DONE (self-approved after 3 fix rounds)
Built: `characters/ollo.ts`, `characters/pip.ts`, `characters/parts.ts`, `characters/sheet.ts` (`?view=chars`).
- Ollo: own figure space (feet y=120, facing +x). Planes of paper occluder → bleeding wash (`#wash-char`) → ink.
  Body egg + scalloped wing with black primaries, tail tuft, S-neck with throat ruffles, head with heavy-lidded kind eye
  (random blinks), long hooked beak, soft pouch on a spring, 3 crest feathers on a spring, red blanket with yellow dots and
  scalloped yellow trim, wicker basket (0–6 lanterns pop in), orange webbed feet.
- Waddle: `OLLO_GAIT = gait({kind:'shuffle', period 1.25, stride 16…})`; phase = distance/(speed·period) so feet stay planted;
  bird legs (knee mirrored to bend back); body rocks toward the planted foot through a spring (not a sine).
- Swim: body drops 34, clipped at the waterline, faint submerged body, faint paddling feet (power/recovery stroke), surge
  spring from each push, foam bow wave + drifting wake lines.
- Pip: navy coat, tousled blue hair (6 tufts on springs + wind), red boots dangling on a pendulum, yellow mittens on a bent
  bamboo pole (ribbon with nodes, tip flex spring). Lantern hangs on `pendulum()` forced by the pole tip's real acceleration
  + wind. Lit lantern is a light source (ungraded bright paper, flame flicker, screen-blend glow).
Checked (rounds): r1 flat fills/pole across face/helmet hair/messy swim legs → r2 paper occluders, pole over the head,
tufted hair, faint legs → r3 head lowered, S-neck, clean orange feet, lighter pooled edges, bigger rock → r4 lit lantern fix.
Frame strips: waddle (rock visible, lantern swings), feet on a fixed grid (planted), swim (surge + lantern swing).
Problems left: neck still a touch long; sleep pose exists only as a blend (finish in 03).
Shots: `shots/milestones/01a-characters/` (round1→round3 zooms, final day/dusk sheets, strips).

## 01 Part B — the lake at dusk (?t=0.62): DONE (self-approved after 4 rounds)
Built: `scene/mountains.ts` (far range d0.10, main range d0.17 with ONE snowy peak + sunlit flanks + hatching, foothills d0.25
with pines/round trees), `scene/lake.ts` (lakeFar d0.32: sky-reflecting gradient, mirrored range, far-shore houses mirrored
and broken by a stripe mask, warm streaks under lit windows, drifting ripples; farShore d0.32: village, church, trees, reeds,
lit windows that come on by daynight `lamp`; lakeNear d1: pooled drifting ink ripples, deep-water gradient, character
reflections via <use> + smear filter), `scene/sky.ts` (canvas sky + bloom texture; sun that sets behind the range; two
scalloped cumulus), `lanterns/sky.ts` (canvas lanterns at parallax depths, glow + body sprites, sliced reflections), `draw.ts solidWash`.
Geometry fixed: HORIZON_Y=540; lake camera solved per aspect (landscape zoom 2.1 / portrait 2.4) → horizon ~60%, Ollo ~80%.
`story(t, aspect)` now takes the viewport aspect.
Rounds: r1 mountains huge + muddy pink haze + giant lanterns → r2 rescaled, cool haze, sized lanterns → r3 opaque mountains
(solid under-fill), small far village, scalloped clouds → r4 waterline ink+foam, short sky strokes, soft snow drips, sunlit
flanks, lanterns clustered near Ollo → r5 portrait camera.
Problems left: sunlit flank glazes read slightly like light beams; Ollo's reflection is very faint; sky top a touch pink.
Shots: `shots/milestones/01b-lake-dusk/` (progression-4-rounds.png, finals at 3 viewports, zooms).

## 02 — World with subagents: DONE
4 parallel subagents launched, each owning only its files, each with a preview page `?view=<name>` (src/preview/kit.ts):
- town (`scene/town.ts`, `market.ts`, `dock.ts`, `preview/town.ts`): `buildTown(stack, mobile)` → layers townBack(0.86)+town(1),
  `{doors, setDoors(open[]), windows, draw(P), layers}`; `buildTownFore(stack, mobile)` → layer townFore(1.35).
- townsfolk (`characters/townsfolk.ts`, `easterEgg.ts`, `preview/townsfolk.ts`): `createTownsfolk(parentG, mobile)` →
  `{people, draw({t, look, clock, dt, wind, basketAt, mobile})}`; `createEasterEgg(parentG in townBack)`.
- sky (`scene/sky.ts`, `mountains.ts`, `lake.ts`, `preview/sky.ts`): full day→night, stars/moon, clouds everywhere, birds
  (scatter on click), `buildBalloons(stack, mobile)`; will report needed call order.
- lanterns (`lanterns/sky.ts`, `preview/lanterns.ts`): `setLanterns(t)`, 5,000 cap, `addWish(hue)`, `gutter()`, `addRemote(rows)`, `count()`.
Shared-infra added for them: `registerColours()`, preview router in main.ts, `HANDOFFS` in beats.ts, `DOORS/GIVERS` in world.ts.
Mid-flight change (agents told): Ollo start X.ollo0=1130, DOORS [1150,1188,1224], GIVERS [1176,1192,1207].
Done meanwhile by me (not owned by agents): `sketch/rough.ts` (pencil twins of every layer's ink + noisy reveal mask +
pencil→ink handover; CSS vars --reveal / --ink-a), Ollo/Pip sleep pose (+ z's), `ui/overlay.ts` film title/end card,
real `story/timeline.ts` (Ollo path integrated at real speeds on the film clock, re-placed at T_TO_LAKE 0.556 and
T_TO_DOCK 0.86 while the camera is in the sky; camera = blended shot list; portrait variants), FILM_KEYS rebalanced
(beat 4 gets 6 s). `scripts/check/path.ts` prints Ollo path + camera per t.
NEXT: when agents report → integrate in `scene/world-build.ts` (layer order!), run shots, fix integration; then 03 film.
- Blocker hit (2026-11-29): all four agents stopped at the account's 5-hour usage limit mid-work. Work was saved
  (typecheck clean). After the reset they were resumed with SendMessage to continue from where they stopped.
- Sky agent DONE + integrated (buildBalloons after mountains, buildBirds after lake, mountains.draw on t change).
  Stars/moon/shooting star on canvas, day sun, 2 cloud layers (0.04, skyHigh 0.12), 3 balloons (0.14/0.2/0.27, rise t 0.64–0.81),
  gulls (buildBirds, scatter on click). Its left problems: far range looms when tilted to cy −650; lake gradient hard edge at x1240
  (town should cover); faint hills seam under lake. Shots: shots/milestones/02-world/sky-*.png
- Lanterns agent DONE + integrated (`lanterns.setLanterns(S.t)` before draw). 4,800 seeded + 40 floaters, cap 5,000
  (mobile 2,500), 2.6–3.7 ms/frame at 5,000. Deviation accepted: it adds 2 extra lantern canvases slotted under the main
  range and the foothills so far lanterns rise from behind ridges (same sprite/drawImage technique). Wishes: addWish/gutter/
  addRemote/count ready for 06. Shots: shots/milestones/02-world/lanterns-*.png
- Town agent DONE + integrated: 16 distinct houses, back row (0.86) with bell tower, stalls (fruit/flowers/bread/lanterns/fish/
  books), bunting + lantern strings on pendulums, 179 lit-able windows, 3 opening doors with warm spill, slipway, dock with
  rowboat + lantern post, townFore props. 757 paths. Shots: shots/milestones/02-world/town-*.png
- Townsfolk agent DONE + integrated: 9 ambient walkers (baker, old man+cane, running girl, porter, parasol woman, fisherman,
  accordion player, mother+pram, kite boy) + 3 givers (boy, grandmother, lantern maker), all with poke() reactions;
  easter-egg pelican on a bicycle in the townBack layer. Shots: townsfolk-*.png
- Integration fixes by me: GIVERS moved behind Ollo's tail [1152,1164,1176] (Ollo was hiding them); layers with no ink twin
  (chars, sun/clouds, birds, easter egg) fade in with the colour in beat 1; pencil pass cleaned (no tile/cobble detail,
  lower roughness); footer dock shot zoomed in (2.7).
- Verify: typecheck clean; full shots 15 t × 3 viewports in shots/02-final, looked at every sheet + key frames.
- Problems left: givers still partly overlap each other at the doors; mobile beat-1 sketch leaves lower half bare paper;
  far range looms large when tilted up (sky agent note); kite boy's arm crosses his face.
Shots: shots/milestones/02-world/ (agent shots + integrated-*.png, integrated sheets for 3 viewports).

## 03 — Film: DONE → out/lanternfall-film.mp4 (30.0 s, 1920×1080, 30 fps, H.264 crf16)
Rendering from a production build (`vite build` + `vite preview --port 4173`) so file edits can't reload the page mid-capture.
- Film capture running from the production build (preview :4173) → captures/film → out/lanternfall-film.mp4 (~2.2–2.9 s/frame).

## 04 — Film to page: DONE
Built: `ui/scroll.ts` (Lenis + GSAP ScrollTrigger scrub 0.35 on a 1200vh page; idle-snap to SNAPS within ±0.055 via
lenis.scrollTo; arrow/page keys jump landing to landing; reduced-motion = no smoothing), `ui/copy.ts` (copy anchored at world
points at a parallax depth, computed from each landing's camera; shown only within ±0.012 of its landing, gone by ±0.042 —
snap radius > fade radius so a resting page never shows half text; portrait-only L2 headline), `scene/banner.ts` (cloth
banner on a rope from the end house to a pole on the dock, swings on a pendulum; headline painted in only at L2, blank in film
and portrait), `scene/leanout.ts` (click a window → someone rises in it, waves, ducks back; clipped to the window).
Checked: landings 0/0.24/0.42/0.62/0.8/1 at 1920 + 390 (shots/04-copy-r1..r3); interactions via scripts/check/interact.ts
(window lean-out strip, townsperson poke) — shots/04-interact/. Pointer = wind already feeds bunting/lanterns/Pip.

## 06 — Wish lanterns: DONE (local store; Supabase-ready — see blocker)
- BLOCKER: no Supabase URL/anon key in env, and creating a project on the user's account is outward-facing → not done.
  `data/supabase.ts` uses Supabase when VITE_SUPABASE_URL/ANON_KEY are set (RPC release_lantern, public_lanterns count/latest/since)
  and otherwise a localStorage store with the same interface (stores id/hue/time only, never the wish). To go live: run
  supabase/schema.sql on a project, put the two keys in .env, rebuild.
- sakuga-vfx input + button installed with `npx shadcn add finktheartist/sakuga-vfx/{input,button}` → public/sakuga-vfx/
  (checked: no raster data, no network calls); retinted via --sk-* vars; 140-char max on the shadow input.
- `ui/wish.ts`: release fires the RPC without waiting; paper card with the words → flaps fold → ink lantern draws on → flame
  lights → canvas lantern (`addWish(hue, start)`) takes the same spot and rises; failure → flame gutters, line explains;
  success → button.done(). 30 s cooldown (localStorage), button disabled while sending; load count + latest 2,000; poll 15 s.
  Counter = 4,800 festival lanterns + released ones.
- Test (scripts/check/wish.ts, ?nocooldown): 5 releases → counter 4,805, sky +5; reload → 4,805, sky +5 ✓; ?failrelease → guttered + note ✓.
  Fixed a double count (poll saw my own row before it was marked mine). Shots: shots/06-wish/.

## 05 — Motion rip: DONE
- BLOCKER worked around: the prompt's reference URL was a placeholder. Picked https://cuberto.com (multi-time Awwwards Agency of
  the Year, known for text reveals + hover rolls). Recorded with scripts/check/ref-record.ts (intro, full wheel scroll with
  pauses, 8 hovers) → motion/ref/ (webm, 1,805 frames @30fps, log.json).
- motion/specs.md: 7 reference animations (trigger, what moves, properties, duration, stagger, fitted cubic-bezier; R1 word
  rise measured as quart-out cubic-bezier(0.165,0.84,0.44,1) 0.8 s, R5 hover label roll ≈0.28 s in-out). Took 4, slowed 15–20%:
  M1 word/letter rise in masks (titles + landing lines), M2 line fade-rise (info lines), M3 digit-roll odometer (lantern
  counter), M4 banner brush reveal + settle (landing transitions). Not taken: card lifts, cursor dot (pointer is our wind).
- Implemented in ui/overlay.ts `attachMotion(copy, banner)` + `odometer()`; plays in when a block reaches its landing
  (shown>0.6, i.e. on the snap), drops out when it leaves (<0.4).
- Verified with deterministic strips (scripts/check/motion-rec.ts pauses GSAP's global timeline and steps 1/30 s).
Shots: shots/milestones/05-motion/ (M1..M4 reference-vs-ours side-by-sides + reference sheets).
Problem left: gulls fly through the L2 info lines.

### 03 details
- Real story(t): Ollo integrated at real speeds on the film clock (walk 13.2 u/s, swim 22.4 u/s), stops on every hold,
  down the slipway into the water, re-placed out on the lake (T_TO_LAKE 0.556) and asleep on the dock (T_TO_DOCK 0.86)
  only while the camera is up in the sky. Beat 1: Rough.js pencil → noisy watercolour reveal → pencil-to-ink handover.
- Camera: one continuous move from a shot list (market glide → wide L1 → push-in on the hand-offs → banner L2 → follow to the
  water → rise into the dusk sky → lake L3 → tilt up for lanternfall → slow drift/pull-back → down to the dock).
- Render: capture.ts from a production build (vite preview :4173), 900 frames, then ffmpeg (CLAUDE.md command).
- v1 → v2 fixes after looking at the 1 fps sheet: 8 s near-static stretch (added wide L1 + hand-off close-up), camera lifted
  before Ollo entered the water (follow held until 0.527), static night sky (drift + pull-back).
- Checked: 1 fps contact sheets v1 + v2; frame-difference pop detector (no isolated spikes; the only big diffs are the
  continuous market glide); slipway entry strip at 30 fps.
- Problems left: the banner pole stands in the footer dock shot; the 3.7 s lantern rise is fast (lantern agent note).
Shots: shots/milestones/03-film/ (contact sheets v1/v2, key frames, hand-off strip).
- Disk filled up (312 MB free) during 04. Deleted only this run's regenerable intermediates: captures/film (900 PNG frames, already encoded in out/lanternfall-film.mp4) and motion/ref/frames (re-extractable from motion/ref/ref.webm). ~3.7 GB freed.

### 04 completion
- notes/film.md written from the film (carrying idea, elements, pauses → landings).
- Real wheel-scroll recordings (scripts/scrollrec.ts, now in headed Chrome): first run exposed a real bug — the render loop
  died after my perf "hoist" moved nodes that characters reorder each frame (the scene stayed on the title while the page
  scrolled). Fixed: loop catches a bad frame and keeps going; hoisting limited to scenery. Final recording plays the whole
  story top to bottom; no paused-with-half-text samples. Shots: shots/milestones/04-page/real-scroll-sheet-final.png.

## 07 — Polish, verify, ship: DONE (deploy left to the user, as instructed)
- Performance (real headed Chrome, M1 Air, 1440×900 @2x; the laptop was hot after ~1 h of renders, numbers swing ±10 fps):
  start 1.4–39 fps at rest / 4–14 scrolling → now ≈ 30–60 at rest, ≈ 16–35 scrolling on desktop; mobile 390×844 @3x:
  47–60 at rest and scrolling. Found by experiment: SVG filter passes (≈200 filtered groups) + every module animating off
  screen. Fixes: page-mode lite filters (bleed only; film keeps the full watercolour), culling of town/townsfolk/banner when
  off screen, townsfolk + animated scenery unfiltered in page mode, unchanged attributes never rewritten, beat-1 reveal as a
  cheap wash fade on the page (film keeps the noisy patch reveal), per-module timing (?prof).
  Desktop does NOT yet hold 55+ fps everywhere while scrolling — see "still to improve".
- Zero-asset proof (scripts/check/assets.ts → notes/zero-asset-proof.json): dist = JS, CSS, woff/woff2 fonts, sakuga-vfx
  scripts, and og.png (rendered by the page's own code at build time; never requested by the page). Load + scroll requests:
  document, scripts, stylesheet, 3 fonts — 0 image/video/audio/model requests.
- Loader: Ollo draws himself in pencil stroke by stroke (≈1.3 s, never over 2 s), world builds behind the finished sketch.
- Meta: title, description, theme colour, Open Graph + Twitter cards, og.png from beat 5 (scripts/og.ts, non-fatal on CI).
- vercel.json, .env.example. Not deployed (user deploys manually).
Shots: shots/milestones/07-polish/ (final sheets ×3 viewports, loader strip, page-vs-film quality, OG image, perf json).
- README.md (kit file) was briefly overwritten by my run notes; restored verbatim, notes moved to RUNNING.md.

## 08 — After user feedback (scroll too fast, glitch while scrolling): DONE
- Glitch = page-mode beat-1 colour-in made solid fills translucent, so the lake/far-shore layers showed through the houses.
  Fix: while sketching, solid shapes stay opaque as plain paper (`.layer.sketching .under`), only the wash fades in.
- Scroll was too fast: page 1200vh → 2600vh, Lenis lerp 0.09 → 0.07, wheelMultiplier 0.85 → 0.6, touch 0.8.
- Also: "scroll to begin ↓" hint on the title; L2 info lines moved onto the water under the banner (gulls crossed them);
  footer Ollo moved clear of the banner pole. Shots: shots/08-fix/.

## 09 — Glitch still reported during the pencil → watercolour moment: DONE
- Reproduced with a real wheel scroll in headed Chrome: (1) scenery flashed out for a frame (whole town missing) — Chrome
  couldn't re-rasterise big filtered SVG layers fast enough while the camera moved; (2) the lake showed through the
  translucent street paving while the colour faded in; (3) short pauses near the top snapped the page back to the title.
- Fixes: page mode carries no SVG filters on scenery (film keeps full watercolour; characters keep theirs); a paper backing
  under the street; snapping never pulls back to the very top.
- Verified: beat-1 real scroll (15 steps) and a full top-to-bottom real scroll (154 wheel steps) — no flashing, no
  show-through, text fully in at every stop. Shots: shots/milestones/09-glitch-fix/.
- Note: shots/09-beat1/ holds two mixed test runs (a cleanup rm was blocked by a safety check) — safe to delete by hand.
