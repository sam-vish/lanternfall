// world.ts — shared coordinates for every scene module (main plane, depth 1).
//
// The world is one long side-on panorama: the market street on the left, a stone slipway
// down to the water, the lake stretching right under the mountains. Each parallax layer has a
// depth d; a layer's local coordinates line up with the main plane when the camera sits at REF
// (the lake-at-dusk shot), and drift by (1-d) as the camera moves away (see layers.ts).
//
// Timing (see story/timeline.ts): Ollo walks at his real waddle speed (~13 units/s), so the
// market is compact around his route. Between landing 2 and 3 the camera lifts to the dusk sky
// and comes down to find him already far out on the lake (he is re-placed while off-screen).

export const VIEW_H = 540;          // world units visible vertically at zoom 1 (landscape)
export const MIN_VIEW_W = 520;      // portrait screens see at least this much width
export const REF = { x: 2600, y: 470 } as const;

export const GROUND = 600;          // market street: where feet land (back lane)
export const LANES = { back: 596, mid: 604, front: 612 } as const;
export const DOCK_Y = 624;          // dock deck top
export const WATER = 640;           // lake surface on the main plane

export const X = {
  market0: -200, market1: 1235,     // market street (houses + stalls); the street ends at the waterfront
  slip0: 1235, slip1: 1280,         // stone slipway from the street (y 600) down into the water (y 640)
  dock0: 1300, dock1: 1560,         // wooden dock (main plane, deck DOCK_Y) out over the water; Ollo sleeps here at the end
  lake0: 1240, lake1: 6000,         // water on the main plane
  ollo0: 1130,                      // where Ollo is when the camera first finds him (walking right)
  olloLake: 2560,                   // where he is swimming when the camera comes down to the lake
} as const;

/** Beat 3: three doors open on the last houses before the waterfront; a giver steps out of each
 *  and stands at `stand` (back lane) to hand a lantern up into Ollo's basket as he waddles past. */
export const DOORS = [1150, 1188, 1224] as const;
export const GIVERS = [1152, 1164, 1176] as const; // just behind Ollo's tail, so Ollo doesn't hide them

export const FS = 0.5;              // townsfolk figure scale (≈ 48 units tall)
export const OLLO_S = 0.66;         // Ollo's figure scale (≈ 63 units tall)
export const SP = 0.75;             // scene pen
export const DP = 0.42;             // detail pen

/** Depths of the standard layers. */
export const DEPTH = {
  skyGrad: 0, sky: 0.04, balloons: 0.12, farRange: 0.1, range: 0.17, hills: 0.25, farShore: 0.32,
  lakeFar: 0.32, townBack: 0.86, town: 1, chars: 1, lakeNear: 1, fore: 1.35,
} as const;

/** Lake surface y in a layer's local coords for an object at depth d (perspective of the water plane). */
export const HORIZON_Y = 540;
export function waterAt(d: number): number {
  return HORIZON_Y + (WATER - HORIZON_Y) * (d - DEPTH.lakeFar) / (1 - DEPTH.lakeFar);
}
