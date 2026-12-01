// palette.ts — LANTERNFALL colour tokens, the sky by story t, and per-depth grading.
//
// Every wash in the scene is a *named* colour (`fill: var(--c-roof)`). Each parallax layer
// gets its own graded value of every name per frame (time-of-day light + distance haze),
// so far layers are paler and bluer and the whole world turns to dusk and night together.
import { palette as dayNight, mix, toRGB, rgb, type RGB, type Palette } from '../lib/daynight.ts';

export const TOKENS = {
  paper: '#F3EBDD', ink: '#2B2A33',
  skyDay: '#8EC3E6', dusk: '#F2A86B', violet: '#7A5BA6', night: '#1E2448',
  lake: '#6FA8D6', mountain: '#4F6FA8', snow: '#EEF2F7', foliage: '#6BAA5A',
  roof: '#D9573B', wall: '#F6E3B4', shutter: '#3E74B8', awning: '#F2C94C',
  lantern: '#FFC861', glow: '#FFE3A1', beak: '#F2A33A',
} as const;

/** Named wash colours. Tokens plus a few shades derived from them (shadow sides, wood, clothes). */
export const COLOURS: Record<string, string> = {
  paper: TOKENS.paper,
  white: '#FBF7EF',            // Ollo's feathers: almost paper
  shade: '#C3CCE0',            // cool shadow wash on white things
  roof: TOKENS.roof, roofDk: '#B8432C',
  wall: TOKENS.wall, wallDk: '#E7CB92',
  shutter: TOKENS.shutter, shutterDk: '#2F5C97',
  awning: TOKENS.awning, awningDk: '#D9AE33',
  foliage: TOKENS.foliage, foliageDk: '#4F8A45', grass: '#93C27A',
  mountain: TOKENS.mountain, mountainDk: '#3E5A92', mountainLt: '#7F98C6', snow: TOKENS.snow,
  lake: TOKENS.lake, lakeDk: '#4F86BA', lakeLt: '#A9CBE6',
  wood: '#B98A5E', woodDk: '#8C6440', stone: '#CFC6B4', stoneDk: '#A99E8A',
  beak: TOKENS.beak, beakDk: '#D98522', pouch: '#F6C27A',
  navy: '#2E3A66', hair: '#3E74B8', skin: '#F4D6BC', cheek: '#EE9E88',
  lantern: TOKENS.lantern, glow: TOKENS.glow, flame: '#FF9B3D',
  plum: '#8A4F7D', teal: '#3F8F8A', rose: '#E58C8A', moss: '#7E9C4E', cream: '#FBF0D6', orange: '#EE8A3C',
};
export type ColourName = keyof typeof COLOURS;
/** Modules add their own named wash colours at import time (graded per layer like every other). */
export function registerColours(map: Record<string, string>): void { Object.assign(COLOURS, map); }

// ------------------------------------------------------------------ sky by story t
// SPEC: day #8EC3E6 → dusk #F2A86B (t≈0.55) → violet #7A5BA6 (t≈0.65) → night #1E2448 (t≥0.72)
type Key = [t: number, top: string, horizon: string];
const SKY: Key[] = [
  [0.00, '#7FB8E2', '#DCEBF2'],
  [0.40, '#86BDE4', '#E6EEEA'],
  [0.48, '#8EC3E6', '#F4DDB6'],
  [0.55, '#B49AC2', '#F2A86B'],
  [0.60, '#8E68AE', '#F2A86B'],
  [0.65, '#7A5BA6', '#E08A78'],
  [0.69, '#3D3A73', '#8E6A9E'],
  [0.72, '#1E2448', '#3A3D72'],
  [1.00, '#1A1F40', '#33386A'],
];
const smooth = (x: number) => x * x * (3 - 2 * x);
function sampleSky(t: number): { top: RGB; horizon: RGB } {
  t = Math.max(0, Math.min(1, t));
  let i = 0;
  while (i < SKY.length - 2 && SKY[i + 1][0] <= t) i++;
  const [t0, a0, b0] = SKY[i], [t1, a1, b1] = SKY[i + 1];
  const u = smooth(Math.max(0, Math.min(1, (t - t0) / (t1 - t0))));
  return { top: mix(toRGB(a0), toRGB(a1), u), horizon: mix(toRGB(b0), toRGB(b1), u) };
}

/** Story t → the lib's time of day τ (0.25 dawn, 0.5 noon, 0.75 dusk), so lamps, stars and ink follow daynight.ts. */
export function tauOf(t: number): number {
  const K: Array<[number, number]> = [[0, 0.40], [0.40, 0.62], [0.48, 0.69], [0.55, 0.735], [0.62, 0.748], [0.65, 0.756], [0.72, 0.80], [1, 0.93]];
  for (let i = 0; i < K.length - 1; i++) if (t <= K[i + 1][0]) {
    const u = (t - K[i][0]) / (K[i + 1][0] - K[i][0]);
    return K[i][1] + (K[i + 1][1] - K[i][1]) * u;
  }
  return K[K.length - 1][1];
}

// Ambient light that multiplies every wash: white by day, warm at dusk, violet, then moonlit blue.
const AMBIENT: Key[] = [
  [0.00, '#FFFFFF', ''], [0.44, '#FFFDF8', ''], [0.52, '#FFEBD6', ''], [0.58, '#FCDCC2', ''],
  [0.63, '#F0CBBE', ''], [0.67, '#B5A6CC', ''], [0.72, '#6E78AA', ''], [1.00, '#6A73A6', ''],
];
function ambientAt(t: number): RGB {
  let i = 0;
  while (i < AMBIENT.length - 2 && AMBIENT[i + 1][0] <= t) i++;
  const [t0, a0] = AMBIENT[i], [t1, a1] = AMBIENT[i + 1];
  return mix(toRGB(a0), toRGB(a1), smooth(Math.max(0, Math.min(1, (t - t0) / (t1 - t0)))));
}

export interface Look {
  t: number;
  top: RGB; horizon: RGB; ambient: RGB;
  /** daynight.ts palette at the mapped τ: lamp, night, inkT, sunset. */
  dn: Palette;
  ink: RGB; paper: RGB;
}

const INK_DAY = toRGB(TOKENS.ink), INK_NIGHT = toRGB('#E4DDF0');
export function look(t: number): Look {
  const { top, horizon } = sampleSky(t);
  const dn = dayNight(tauOf(t));
  const ambient = ambientAt(t);
  // ink lifts toward pale lavender only once it is properly dark (picture-book night: pale lines on blue washes)
  const inkT = Math.max(0, Math.min(1, (t - 0.655) / 0.06));
  const ink = mix(INK_DAY, INK_NIGHT, smooth(inkT) * 0.82);
  const paper = mul(toRGB(TOKENS.paper), ambient);
  return { t, top, horizon, ambient, dn, ink, paper };
}

export const mul = (a: RGB, b: RGB): RGB => [a[0] * b[0] / 255, a[1] * b[1] / 255, a[2] * b[2] / 255];

/** Distance haze 0…1 for a parallax depth (1 = the street, 0.1 = the far range). */
export const hazeOf = (depth: number): number => Math.max(0, Math.min(0.6, Math.pow(Math.max(0, 1 - depth), 1.7) * 0.62));

/** The colour of distance: cool, a little lighter than the upper sky (so far ranges go pale and blue). */
export function airOf(L: Look): RGB {
  return mix(mix(L.top, L.horizon, 0.3), [196, 210, 238], 0.35 * (1 - L.dn.night * 0.7));
}

const cache = new Map<string, RGB>();
const base = (hex: string): RGB => { let c = cache.get(hex); if (!c) { c = toRGB(hex); cache.set(hex, c); } return c; };

/** One wash colour as seen at this depth and time. */
export function grade(hex: string, L: Look, depth: number, extraHaze = 0): RGB {
  const lit = mul(base(hex), L.ambient);
  const h = Math.min(0.85, hazeOf(depth) + extraHaze);
  // haze pulls toward a lifted horizon colour: paler and bluer with distance
  return mix(lit, airOf(L), h);
}

/** CSS custom properties for one layer: --c-<name> for every named colour, plus --paper and the ink colour. */
export function layerVars(L: Look, depth: number, extraHaze = 0): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k in COLOURS) out[`--c-${k}`] = rgb(grade(COLOURS[k], L, depth, extraHaze));
  const h = Math.min(0.85, hazeOf(depth) + extraHaze);
  const air = airOf(L);
  out['--paper'] = rgb(mix(L.paper, air, h));
  out['--ink'] = rgb(mix(L.ink, air, h * 0.7));
  return out;
}

export { rgb, mix, toRGB, type RGB };
