// timeline.ts — story(t): the single source of truth.
// t ∈ [0,1] sets the camera, time of day, characters, doors, lanterns and the beat-1 sketch.
// Idle motion (gait cycles, wind, water, bobbing) reads the global clock elsewhere.
//
// Ollo moves at his REAL pace. His path is integrated once on the 30 s film clock (s): he walks
// at the waddle's speed, eases to a stop on every landing hold, walks down the slipway, swims
// at paddling speed. story(t) looks that path up at s = filmS(t), so the same t gives the same
// frame in film and page mode, and his feet stay planted at any scroll speed (gait phase comes
// from distance). He is re-placed twice, both times while the camera is up in the sky:
// out onto the open lake (beat 4) and asleep on the dock (footer).
import { look, type Look } from '../style/palette.ts';
import type { Camera } from '../scene/layers.ts';
import { X, WATER, LANES, DOCK_Y, OLLO_S } from '../scene/world.ts';
import { beatAt, filmS, FILM_KEYS, HANDOFFS, type Beat } from './beats.ts';
import type { OlloState } from '../characters/ollo.ts';
import { OLLO_GAIT, SWIM } from '../characters/ollo.ts';

export interface StoryState {
  t: number;
  beat: Beat;
  cam: Camera;
  look: Look;
  ollo: Omit<OlloState, 'wind'>;
  /** beat 1: pencil strength, watercolour reveal, clean ink */
  sketch: { pencil: number; colour: number; ink: number };
  /** the three beat-3 doors, 0 closed … 1 open */
  doors: number[];
}

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const sm = (e0: number, e1: number, x: number) => { const u = clamp((x - e0) / (e1 - e0)); return u * u * (3 - 2 * u); };

// ------------------------------------------------------------------ Ollo's path on the film clock
const WALK_V = OLLO_GAIT.speed * OLLO_S;   // ≈ 13.2 units/s
const SWIM_V = SWIM.speed * OLLO_S;        // ≈ 22.4 units/s
const SLIP_Y = (x: number) => LANES.front + clamp((x - X.slip0) / (X.slip1 - X.slip0)) * (WATER - LANES.front);
const SWIM_AT = (x: number) => sm(X.slip0 + 16, X.slip0 + 34, x);

/** Story t when Ollo is re-placed out on the lake, and asleep on the dock. */
export const T_TO_LAKE = 0.556, T_TO_DOCK = 0.86;
const S_TO_LAKE = filmS(T_TO_LAKE);

/** 0 during landing holds, easing in/out over 0.55 s around them. */
function goAt(s: number): number {
  let g = 1;
  for (let i = 0; i < FILM_KEYS.length - 1; i++) {
    const [a, ta] = FILM_KEYS[i], [b, tb] = FILM_KEYS[i + 1];
    if (ta !== tb) continue;
    if (s >= a && s <= b) return 0;
    if (s < a) g = Math.min(g, sm(a, a - 0.55, s));
    else g = Math.min(g, sm(b, b + 0.55, s));
  }
  return g;
}

interface PathPt { x: number; dist: number; go: number }
const DT = 1 / 120;
const PATH: PathPt[] = [];
{
  let x = X.ollo0, dist = 0, placed = false;
  for (let s = 0; s <= 30 + DT; s += DT) {
    if (s >= S_TO_LAKE && !placed) { x = X.olloLake + 50; placed = true; } // re-placed out on the lake
    const go = s < FILM_KEYS[1][0] ? 0 : goAt(s);
    const sw = placed ? 1 : SWIM_AT(x);
    const v = lerp(WALK_V, SWIM_V, sw) * go;
    PATH.push({ x, dist, go });
    x += v * DT; dist += v * DT;
  }
}
function olloAt(s: number): PathPt {
  const i = clamp(s / DT, 0, PATH.length - 1);
  const i0 = Math.floor(i), i1 = Math.min(PATH.length - 1, i0 + 1), u = i - i0;
  const a = PATH[i0], b = PATH[i1];
  if (Math.abs(b.x - a.x) > 40) return u < 0.5 ? a : b; // the re-placement is a jump, never an in-between
  return { x: lerp(a.x, b.x, u), dist: lerp(a.dist, b.dist, u), go: lerp(a.go, b.go, u) };
}

// ------------------------------------------------------------------ camera shots
type Shot = (t: number, o: PathPt, portrait: boolean) => Camera;
const marketGlide: Shot = (t, _o, p) => ({ x: lerp(p ? 330 : 420, 1060, sm(0.0, 0.22, t)), y: p ? 430 : 458, zoom: lerp(1.15, 1.35, sm(0.05, 0.22, t)) });
const followWide: Shot = (_t, o, p) => (p ? { x: o.x - 6, y: 452, zoom: 1.55 } : { x: o.x - 34, y: 462, zoom: 1.36 });
const handoffClose: Shot = (t, o, p) => (p ? { x: o.x - 12, y: 548, zoom: 2.4 } : { x: o.x - 16 + 6 * sm(0.3, 0.4, t), y: 530, zoom: 2.25 });
const follow: Shot = (t, o, p) => ({ x: o.x + (p ? 4 : 38), y: p ? 452 : 468 + 28 * sm(0.44, 0.52, t), zoom: p ? 1.7 : 1.5 + 0.12 * sm(0.44, 0.52, t) });
const rise: Shot = (t, _o, p) => ({ x: lerp(1500, 2400, sm(0.52, 0.6, t)), y: p ? -260 : -150, zoom: 1.12 });
const lakeShot: Shot = (_t, o, p) => (p ? { x: o.x + 32, y: 530, zoom: 2.4 } : { x: o.x + 95, y: 562.6, zoom: 2.1 });
const skyShot: Shot = (t, _o, p) => ({ x: 2830 + 150 * sm(0.78, 0.96, t), y: (p ? -420 : -270) - 80 * sm(0.8, 0.95, t), zoom: 1.08 - 0.08 * sm(0.8, 0.96, t) });
const dockShot: Shot = (_t, _o, p) => (p ? { x: 1508, y: 560, zoom: 2.7 } : { x: 1520, y: 574, zoom: 2.7 });

/** [shot, fully-in-from t, fully-out-at t] in order; consecutive shots cross-blend over the gap. */
const SHOTS: Array<[Shot, number, number]> = [
  [marketGlide, 0, 0.15],
  [followWide, 0.205, 0.255],
  [handoffClose, 0.295, 0.38],
  [follow, 0.415, 0.527],
  [rise, 0.552, 0.565],
  [lakeShot, 0.6, 0.675],
  [skyShot, 0.775, 0.93],
  [dockShot, 0.985, 1],
];
function camAt(t: number, o: PathPt, oLake: PathPt, portrait: boolean): Camera {
  const src = (k: number) => (k >= 5 ? oLake : o);
  for (let i = 0; i < SHOTS.length; i++) {
    const [shot, tin, tout] = SHOTS[i];
    if (t <= tout || i === SHOTS.length - 1) {
      if (t >= tin || i === 0) return shot(t, src(i), portrait);
      const [prev, , pout] = SHOTS[i - 1];
      const u = sm(pout, tin, t);
      const a = prev(t, src(i - 1), portrait), b = shot(t, src(i), portrait);
      // zoom eases in log space so pushes feel even
      return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), zoom: Math.exp(lerp(Math.log(a.zoom), Math.log(b.zoom), u)) };
    }
  }
  return SHOTS[SHOTS.length - 1][0](t, o, portrait);
}

// ------------------------------------------------------------------ story
export function story(t: number, aspect = 16 / 9): StoryState {
  t = clamp(t);
  const portrait = aspect < 1;
  const s = filmS(t);
  const o = olloAt(s);
  // the camera's lake shots always track the lake-side Ollo (so blends don't swing back to the shore)
  const oLake = s >= S_TO_LAKE ? o : olloAt(S_TO_LAKE + 0.01);

  let ollo: StoryState['ollo'];
  const lit = sm(0.5, 0.56, t);
  const basket = HANDOFFS.reduce((n, h) => n + 2 * clamp((t - (h.t1 - 0.008)) / 0.008), 0);
  if (t >= T_TO_DOCK) {
    // asleep on the dock (the footer)
    ollo = { x: 1502, y: DOCK_Y, dir: 1, scale: OLLO_S, mode: 'sleep', swim: 0, sleep: 1, dist: 0, go: 0, basket: 0, lit: 0.55 };
  } else if (s >= S_TO_LAKE) {
    ollo = { x: o.x, y: WATER, dir: 1, scale: OLLO_S, mode: 'swim', swim: 1, dist: o.dist, go: o.go, basket: 6 * (1 - sm(0.68, 0.74, t)), lit };
  } else {
    const sw = SWIM_AT(o.x);
    ollo = { x: o.x, y: lerp(SLIP_Y(o.x), WATER, sw), dir: 1, scale: OLLO_S, mode: sw > 0.5 ? 'swim' : 'walk', swim: sw, dist: o.dist, go: o.go, basket, lit };
  }

  const cam = camAt(t, o, oLake, portrait);
  const sketch = { pencil: 1 - sm(0.07, 0.115, t), colour: sm(0.028, 0.1, t), ink: sm(0.06, 0.11, t) };
  const doors = HANDOFFS.map((h) => sm(h.doorT0, h.doorT0 + 0.025, t));
  return { t, beat: beatAt(t), cam, look: look(t), ollo, sketch, doors };
}

/** For checks: Ollo's path sample at story t. */
export const _olloAt = (t: number) => olloAt(filmS(t));
