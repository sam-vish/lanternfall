# 02 — Build the world with subagents

The look from 01 is approved. Everyone reuses palette.ts, wash.ts, paper.ts and the lib/ helpers.

Spin up one subagent per area. They run in parallel and each owns only its own files:
1. **Town + market** (`scene/town.ts`, `scene/market.ts`, `scene/dock.ts`): a winding street of 2-3 storey houses with shutters
   and balconies, market stalls with striped awnings and fruit crates, bunting and lantern strings between houses on `hang()` + wind,
   the wooden dock where Ollo sleeps at the end. Doors that can open (beat 3 needs them).
2. **Townsfolk** (`characters/townsfolk.ts`): at least 8 different people, not one figure recoloured. Real gaits from `gait()`,
   arriving on schedules like the village example. Some carry lanterns, umbrellas, baskets. One hands a lantern to Pip (beat 3 gesture).
   Plus `characters/easterEgg.ts`: a tiny pelican riding a bicycle on a loop at the back of the market.
3. **Sky + mountains + lake** (`scene/sky.ts`, `scene/mountains.ts`, `scene/lake.ts`): full day-to-night range from SPEC.md,
   clouds, birds that scatter on click, 3 striped hot air balloons drifting.
4. **Lantern sky** (`lanterns/sky.ts`): canvas layer, up to 5,000 lanterns, each with a seed for drift, sway and rise speed.
   `setLanterns(t)` sets how many are lit and how high. Glow is a pre-rendered sprite.

Rules for every subagent: read CLAUDE.md and the skill's SKILL.md first. Show one piece, check it with frame strips, then build the rest.
Report the element count of your layer.

When all are back: assemble everything in `scene/layers.ts` with parallax depth, run `npm run shots`, fix every integration problem
(scale between layers, people floating above the ground, overlapping, wrong draw order).
