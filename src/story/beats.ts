// beats.ts — beat ranges and landing points from SPEC.md, plus the film clock.
//
// The film is authored on a 30 s storyboard clock `s`. filmT(s) maps it to story t with a
// trapezoid velocity (short ramps, ~1.5 s holds on every landing), so the film breathes
// exactly where the page will stop. During a hold t is constant, so story(t) is identical.

export interface Beat { n: number; name: string; t0: number; t1: number; landing?: number }

export const BEATS: Beat[] = [
  { n: 1, name: 'sketch', t0: 0.0, t1: 0.12 },
  { n: 2, name: 'market', t0: 0.12, t1: 0.3, landing: 0.24 },
  { n: 3, name: 'wishes', t0: 0.3, t1: 0.48, landing: 0.42 },
  { n: 4, name: 'lake', t0: 0.48, t1: 0.68, landing: 0.62 },
  { n: 5, name: 'lanternfall', t0: 0.68, t1: 0.86, landing: 0.8 },
  { n: 6, name: 'release', t0: 0.86, t1: 0.96 },
  { n: 7, name: 'footer', t0: 0.96, t1: 1.0 },
];

export const LANDINGS = [0.24, 0.42, 0.62, 0.8] as const;
/** Page snap points: the four landings, plus the release form and the footer. */
export const SNAPS = [0, 0.24, 0.42, 0.62, 0.8, 0.91, 1] as const;

export const beatAt = (t: number): Beat => BEATS.find((b) => t < b.t1) ?? BEATS[BEATS.length - 1];

export const FILM_SECONDS = 30;

/** Beat 3: townsfolk hand Pip a lantern at a door; each one lands in Ollo's basket at t1. */
/** Doors swing open over t ∈ [doorT0, doorT0 + 0.025]; givers step out to their stand spot by t0. */
export const HANDOFFS: Array<{ door: number; doorT0: number; t0: number; t1: number }> = [
  { door: 0, doorT0: 0.245, t0: 0.3, t1: 0.335 },
  { door: 1, doorT0: 0.26, t0: 0.335, t1: 0.37 },
  { door: 2, doorT0: 0.275, t0: 0.37, t1: 0.405 },
];

/** Storyboard keys [s, t]. Equal t on consecutive keys is a hold. */
export const FILM_KEYS: Array<[number, number]> = [
  [0, 0], [1.2, 0],          // title over the pencil sketch
  [5.6, 0.24], [7.1, 0.24],  // landing 1
  [10.9, 0.42], [12.4, 0.42],// landing 2
  [18.4, 0.62], [19.9, 0.62],// landing 3 (beat 4 gets 6 s: Ollo must reach the water at his real pace)
  [23.5, 0.8], [25.0, 0.8],  // landing 4
  [28.6, 1], [30, 1],        // footer
];
const RAMP = 0.75; // seconds to ease in/out of a hold

function trapezoid(u: number, r: number): number {
  const v = 1 / (1 - r);
  if (u < r) return (v * u * u) / (2 * r);
  if (u > 1 - r) return 1 - (v * (1 - u) * (1 - u)) / (2 * r);
  return v * (u - r / 2);
}

/** Film seconds → story t. */
export function filmT(s: number): number {
  const K = FILM_KEYS;
  if (s <= K[0][0]) return K[0][1];
  for (let i = 0; i < K.length - 1; i++) {
    const [s0, t0] = K[i], [s1, t1] = K[i + 1];
    if (s <= s1) {
      if (t0 === t1) return t0;
      const D = s1 - s0, r = Math.min(0.4, RAMP / D);
      return t0 + (t1 - t0) * trapezoid((s - s0) / D, r);
    }
  }
  return K[K.length - 1][1];
}

/** Story t → film seconds (the start of a hold when t sits on a landing). */
export function filmS(t: number): number {
  const K = FILM_KEYS;
  for (let i = 0; i < K.length - 1; i++) {
    const [s0, t0] = K[i], [s1, t1] = K[i + 1];
    if (t0 === t1) { if (t === t0) return s0; continue; }
    if (t >= t0 && t <= t1) {
      let lo = s0, hi = s1;
      for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (filmT(m) < t) lo = m; else hi = m; }
      return (lo + hi) / 2;
    }
  }
  return t <= 0 ? 0 : FILM_SECONDS;
}
