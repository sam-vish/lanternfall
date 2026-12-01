// lanterns/sky.ts — the canvas lantern layer: the floaters on the lake, the midnight lanternfall,
// wish lanterns and lanterns from the database.
//
// Every lantern lives at a parallax depth d with layer-local coords (x, y) and is projected
// through the same camera as the SVG layers (the stack.viewAt maths, inlined), so lanterns sit
// *in* the world. Canvases, back to front:
//   far  (d < 0.17)        slipped into the DOM just under the main range, so the farthest lanterns
//                          rise from behind the ridge
//   mid  (0.17 ≤ d < 0.25) just under the foothills, same trick
//   back (0.25 ≤ d ≤ 1)    under the characters
//   front (d > 1)          over them
//
// Motion: the count and the height of every lanternfall lantern is a pure function of story t
// (setLanterns). The clock only adds sway, bob and flicker. Wish lanterns are clock-animated.
//
// Rendering: pre-rendered sprites drawn with drawImage (CLAUDE.md). Small lanterns (high / far)
// are one drawImage of a glow dot, batched in 'lighter' mode; near ones get glow + ink body, and
// only lanterns near the water get sliced reflections.
import type { Stack, CanvasLayer, Camera } from '../scene/layers.ts';
import { baseViewH } from '../scene/layers.ts';
import { waterAt, REF, HORIZON_Y, DEPTH } from '../scene/world.ts';
import type { Look } from '../style/palette.ts';
import { seeded } from '../lib/motion.ts';

export type LanternKind = 'float' | 'fall' | 'wish' | 'remote';

export interface Lantern {
  id: number;
  d: number;          // depth
  x: number;          // layer-local x
  y: number;          // layer-local y (centre of the lantern body)
  size: number;       // body height in local units
  seed: number;
  hue: number;        // 0..359 (warm by default ≈ 38)
  bob: number;        // phase for floating bob / sway
  alpha: number;      // 0..1 visibility (from story t)
  lit: number;        // 0..1 flame
  onWater: boolean;
  // ---- lanternfall state (optional so add() keeps working with the old fields)
  kind?: LanternKind;
  x0?: number; y0?: number;   // launch point (local coords at d)
  tl?: number;                // launch story t
  amp?: number;               // altitude scale (local units)
  spd?: number;               // rise speed (amp per unit story t)
  ceil?: number;              // altitude it settles at (fraction of amp)
  drift?: number;             // sideways drift per unit altitude (shared breeze)
  air?: number;               // 0 = floating on the water, 1 = flying (blends bob/sway)
  vis?: number;               // clock-driven fade (retire / fade in), multiplies alpha
  visTarget?: number;
  created?: number;           // ms epoch, for "oldest fades first"
  born?: number;              // clock at creation
  riseAt?: number;            // remote rise-in start clock
  gutterAt?: number;          // clock when it started guttering
  handed?: boolean;           // wish: handed over from screen space to world space
  wv0?: number;               // wish: starting screen v
  handAt?: number;
  wu?: number; wv?: number;   // wish: screen-space position (0..1) while anchored
  lift?: number;              // remote rise-in: extra local y offset (down), clock-driven
  dead?: boolean;
}

// ------------------------------------------------------------------------------------------ sprites
const SPR = 96, DOT = 32;
interface Sprites { glow: HTMLCanvasElement; body: HTMLCanvasElement; unlit: HTMLCanvasElement; dot: HTMLCanvasElement }

function lanternPath(b: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number) {
  b.beginPath();
  b.moveTo(cx - w * 0.55, cy - h);
  b.bezierCurveTo(cx - w * 1.2, cy - h * 0.8, cx - w * 1.2, cy + h * 0.8, cx - w * 0.55, cy + h);
  b.lineTo(cx + w * 0.55, cy + h);
  b.bezierCurveTo(cx + w * 1.2, cy + h * 0.8, cx + w * 1.2, cy - h * 0.8, cx + w * 0.55, cy - h);
  b.closePath();
}

function makeBody(hue: number, lit: boolean): HTMLCanvasElement {
  const body = document.createElement('canvas');
  body.width = SPR; body.height = SPR;
  const b = body.getContext('2d')!;
  const cx = SPR / 2, cy = SPR / 2, w = SPR * 0.3, h = SPR * 0.4;
  const paper = b.createRadialGradient(cx, cy + h * 0.15, 2, cx, cy, h * 1.1);
  if (lit) {
    paper.addColorStop(0, `hsl(${hue + 10},100%,90%)`);
    paper.addColorStop(0.55, `hsl(${hue + 2},100%,70%)`);
    paper.addColorStop(1, `hsl(${hue - 10},88%,52%)`);
  } else { // a dead paper lantern: dull, dark, faintly warm
    paper.addColorStop(0, `hsl(${hue},22%,42%)`);
    paper.addColorStop(1, `hsl(${hue - 10},26%,24%)`);
  }
  b.fillStyle = paper;
  lanternPath(b, cx, cy, w, h);
  b.fill();
  b.strokeStyle = 'rgba(43,42,51,0.85)';
  b.lineWidth = SPR * 0.03;
  b.stroke();
  b.lineWidth = SPR * 0.018;
  b.strokeStyle = lit ? 'rgba(120,60,20,0.45)' : 'rgba(30,24,28,0.5)';
  for (const k of [-0.5, 0, 0.5]) { b.beginPath(); b.moveTo(cx + w * k * 0.9, cy - h); b.quadraticCurveTo(cx + w * k * 1.7, cy, cx + w * k * 0.9, cy + h); b.stroke(); }
  b.fillStyle = 'rgba(43,42,51,0.9)';
  b.fillRect(cx - w * 0.6, cy - h - SPR * 0.04, w * 1.2, SPR * 0.05);
  b.fillRect(cx - w * 0.55, cy + h - SPR * 0.01, w * 1.1, SPR * 0.045);
  return body;
}

function makeSprites(hue = 38): Sprites {
  // glow: a soft warm disk (additive)
  const glow = document.createElement('canvas');
  glow.width = glow.height = SPR * 2;
  const g = glow.getContext('2d')!;
  const rg = g.createRadialGradient(SPR, SPR, 0, SPR, SPR, SPR);
  rg.addColorStop(0, `hsla(${hue + 8},100%,82%,0.95)`);
  rg.addColorStop(0.18, `hsla(${hue + 4},100%,72%,0.5)`);
  rg.addColorStop(0.5, `hsla(${hue},100%,62%,0.14)`);
  rg.addColorStop(1, `hsla(${hue},100%,60%,0)`);
  g.fillStyle = rg;
  g.fillRect(0, 0, SPR * 2, SPR * 2);
  // dot: a far lantern is just a hot point with a halo (one drawImage)
  const dot = document.createElement('canvas');
  dot.width = dot.height = DOT;
  const dg = dot.getContext('2d')!;
  const c = DOT / 2;
  const rd = dg.createRadialGradient(c, c, 0, c, c, c);
  rd.addColorStop(0, `hsla(${hue + 14},100%,94%,1)`);
  rd.addColorStop(0.14, `hsla(${hue + 8},100%,80%,0.95)`);
  rd.addColorStop(0.3, `hsla(${hue + 2},100%,66%,0.42)`);
  rd.addColorStop(0.6, `hsla(${hue},100%,58%,0.1)`);
  rd.addColorStop(1, `hsla(${hue},100%,55%,0)`);
  dg.fillStyle = rd;
  dg.fillRect(0, 0, DOT, DOT);
  return { glow, body: makeBody(hue, true), unlit: makeBody(hue, false), dot };
}

const spriteCache = new Map<number, Sprites>();
/** Sprites per 15° hue bucket (the default amber 38 keeps its own exact set: the approved look). */
function spritesFor(hue: number): Sprites {
  const h = ((hue % 360) + 360) % 360;
  const key = Math.abs(h - 38) < 1e-6 ? 38 : (Math.round(h / 15) * 15) % 360;
  let s = spriteCache.get(key);
  if (!s) { s = makeSprites(key); spriteCache.set(key, s); }
  return s;
}

// ------------------------------------------------------------------------------------------ helpers
/** mulberry32: well-mixed per-lantern randomness from an integer seed. */
function rand32(seed: number): (a?: number, b?: number) => number {
  let s = seed >>> 0;
  return (a = 0, b = 1) => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return a + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (b - a);
  };
}
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sstep = (e0: number, e1: number, x: number) => { const u = clamp01((x - e0) / (e1 - e0)); return u * u * (3 - 2 * u); };

/** Rise then settle: straight up at full speed, then easing into its own ceiling c (continuous
 *  velocity at the join), so after the release the sky stays evenly full at every camera height. */
const settle = (q: number, c: number) => (q < 0.75 * c ? q : c * (1 - 0.25 * Math.exp(-(q - 0.75 * c) / (0.25 * c))));
/** After 0.86 everything keeps creeping up slowly (fraction of amp). */
const creep = (t: number) => (t > 0.86 ? (t - 0.86) * 0.5 : 0);
/** Lift-off ramp: constant acceleration for TAU, then constant speed (no jump in velocity). */
const TAU = 0.02;
const ramp = (p: number) => (p <= 0 ? 0 : p < TAU ? (p * p) / (2 * TAU) : p - TAU / 2);

/** Where a lantern at depth d launches from (local y), hidden behind the layer in front for far ones. */
const launchY = (d: number) => (d < DEPTH.hills ? HORIZON_Y + 80 : d < DEPTH.lakeFar ? HORIZON_Y - 5 : waterAt(d));
/** Altitude that carries a lantern at depth d from its launch point to the top of the highest camera
 *  (cam y −700, zoom ≥ 1, plus room for a portrait phone's taller slice). */
const ampFor = (d: number) => launchY(d) - REF.y + 1170 * d + 380;
/** Typical lantern body height at depth d (local units; far layers are already perspective-scaled). */
const sizeAt = (d: number) => 7.4 * Math.pow(d, 1.15);

/** Altitude above the launch point at story t (local units). */
const altOf = (l: Lantern, t: number) => {
  const p = t - l.tl!;
  if (p <= 0) return 0;
  return l.amp! * (settle(l.spd! * ramp(p), l.ceil!) + creep(t) * Math.min(1, p / 0.05));
};

const DOT_LO = 3.8, DOT_HI = 5.2;
const BAND_FAR = DEPTH.range, BAND_MID = DEPTH.hills;
const bandOf = (d: number) => (d < BAND_FAR ? 0 : d < BAND_MID ? 1 : d <= 1 ? 2 : 3);
/** Wishes are the hero: projected at their depth but drawn last, on the front canvas (band 4). */
const bandOfL = (l: Lantern) => (l.kind === 'wish' ? 4 : bandOf(l.d));

// ------------------------------------------------------------------------------------------ API
export interface LanternSky {
  lanterns: Lantern[];
  back: CanvasLayer; front: CanvasLayer;
  add(l: Partial<Lantern> & { d: number; x: number; y: number }): Lantern;
  /** scatter n floating lanterns on the water around x (local coords of each depth) */
  scatterOnWater(n: number, x0: number, x1: number, seed: number, avoid?: [number, number]): Lantern[];
  /** story t → which lanternfall lanterns are up and how high. Call each frame before draw. */
  setLanterns(t: number): void;
  /** a wish lantern rising from the bottom-centre of the frame (clock-animated) */
  /** start: screen fraction [u, v] where the lantern appears (default: bottom-centre, below the frame) */
  addWish(hue: number, start?: [number, number]): Lantern;
  /** the wish fails: the flame flickers out and the lantern fades */
  gutter(l: Lantern): void;
  /** lanterns from the database, at seeded positions in the sky */
  addRemote(rows: Array<{ id: number; hue: number; created_at: string }>, opts?: { rise?: boolean }): void;
  /** lanterns currently in the sky (for the counter UI) */
  count(): number;
  draw(cam: Camera, L: Look, clock: number, dt: number): void;
}

export function createLanternSky(stack: Stack, back: CanvasLayer, front: CanvasLayer): LanternSky {
  const mobile = stack.size.mobile;
  const CAP = mobile ? 2500 : 5000;
  const FALL_N = mobile ? 2400 : 4800;
  const defaultSprites = spritesFor(38);

  // Two extra canvases slipped behind the main range / foothills so far lanterns rise from behind them.
  const behind = (name: string, layerName: string, depth: number): CanvasLayer => {
    const c = stack.canvas(name, depth);
    const target = stack.layers.find((l) => l.name === layerName);
    if (target && target.el.parentNode === c.el.parentNode) target.el.parentNode!.insertBefore(c.el, target.el);
    else back.el.parentNode?.insertBefore(c.el, back.el);
    return c;
  };
  const far = behind('lanternsFar', 'range', 0.12);
  const mid = behind('lanternsMid', 'hills', 0.2);
  const canvases: CanvasLayer[] = [far, mid, back, front];
  const bands: Lantern[][] = [[], [], [], [], []];
  const dirty = [true, true, true, true];

  const lanterns: Lantern[] = [];
  const sprites = new Map<number, Sprites>(); // lantern id → sprites (only non-default hues)
  const floaters: Lantern[] = [];
  const fall: Lantern[] = [];
  const extras: Lantern[] = []; // wishes + remote, for the cap
  const remoteIds = new Set<number>();
  let nextId = 1;
  let lastClock = 0, storyT = 0, inSky = 0;

  const insert = (lan: Lantern) => {
    lanterns.push(lan);
    const arr = bands[bandOfL(lan)];
    let lo = 0, hi = arr.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m].d <= lan.d) lo = m + 1; else hi = m; }
    arr.splice(lo, 0, lan);
    if (Math.abs(lan.hue - 38) > 1e-6) sprites.set(lan.id, spritesFor(lan.hue));
  };
  const remove = (lan: Lantern) => {
    lan.dead = true;
    const rm = (arr: Lantern[]) => { const i = arr.indexOf(lan); if (i >= 0) arr.splice(i, 1); };
    rm(lanterns); rm(bands[bandOfL(lan)]); rm(extras);
    sprites.delete(lan.id);
  };

  const add: LanternSky['add'] = (l) => {
    const r = seeded((l.seed ?? nextId) * 7 + 3);
    const lan: Lantern = { id: nextId++, size: 7, seed: l.seed ?? nextId, hue: 38, bob: r(0, 6.28), alpha: 1, lit: 1, onWater: false, ...l };
    insert(lan);
    return lan;
  };

  // ---------------------------------------------------------------- the lanternfall population
  // Index-based seeds: the mobile set is the first half of the desktop set.
  const gauss = (r: () => number) => (r() + r() + r() - 1.5) / 0.5; // ≈ N(0,1), bounded ±3
  for (let i = 0; i < FALL_N; i++) {
    const r = rand32(i * 2654435761 + 977);
    const d = 0.08 + 1.22 * Math.pow(r(), 1.8); // many more far ones
    const amp = ampFor(d) * r(0.9, 1.1);
    const drift = r(0.05, 0.13);
    let x0: number, y0: number;
    if (d >= 0.86 && r() < 0.14) { // from the town and the waterfront, drifting in on the breeze
      x0 = r(760, 1260); y0 = 600 - r(0, 46);
    } else {
      const c = 2600 + 200 * d + 60 - drift * amp * 0.45; // centred on the lanternfall camera after drift
      x0 = Math.max(1150, Math.min(4300, c + gauss(r) * (230 + 270 * d)));
      y0 = launchY(d) - (d >= DEPTH.lakeFar ? 0.3 : 0);
    }
    const late = r() < 0.1;
    const tl = late ? 0.8 + 0.16 * r() : 0.672 + 0.12 * Math.pow(r(), 1.2);
    const lan: Lantern = {
      id: nextId++, kind: 'fall', d, x: x0, y: y0, x0, y0, size: Math.max(0.3, sizeAt(d) * r(0.8, 1.22)), seed: i,
      hue: 38, bob: r(0, 6.28), alpha: 0, lit: 1, onWater: false,
      tl, amp, spd: 0, ceil: r(0.1, 1.15), drift, air: 0, vis: 1, visTarget: 1, created: i,
    };
    lan.spd = (lan.ceil! + 0.2) * r(0.75, 1.3) / 0.13; // high flyers climb faster: all settle ≈ 0.12–0.2 after launch
    const hr = r();
    if (hr < 0.22) lan.hue = 30; else if (hr < 0.4) lan.hue = 45; // amber family, a few sprite sets
    fall.push(lan);
    insert(lan);
  }

  // ---------------------------------------------------------------- the cap: oldest fade first
  const enforceCap = () => {
    const live = extras.filter((l) => l.visTarget !== 0).sort((a, b) => (a.created ?? 0) - (b.created ?? 0));
    const room = CAP - floaters.length;
    let over = live.length - room;
    for (const l of live) { if (over <= 0) break; l.visTarget = 0; over--; }
    const extrasLive = Math.min(live.length, room);
    const fallBudget = Math.max(0, Math.min(FALL_N, room - extrasLive));
    const retire = FALL_N - fallBudget; // lowest index = oldest
    for (let i = 0; i < fall.length; i++) fall[i].visTarget = i < retire ? 0 : 1;
  };

  // ---------------------------------------------------------------- story t → heights
  const setLanterns = (t: number) => {
    storyT = t;
    let n = 0;
    for (let i = 0; i < fall.length; i++) {
      const l = fall[i];
      const tl = l.tl!;
      if (t < tl - 0.015) { l.alpha = 0; continue; }
      const alt = altOf(l, t);
      l.alpha = sstep(tl - 0.015, tl, t);
      l.x = l.x0! + alt * l.drift! + Math.sin(alt * 0.004 + l.bob) * 10 * l.d;
      l.y = l.y0! - alt;
      l.air = clamp01(alt / (3 * l.size));
      if (alt > 4 * l.size && l.vis! > 0.05) n++;
    }
    for (const l of floaters) {
      const alt = altOf(l, t);
      const base = l.y0!;
      l.y = base - alt;
      l.x = l.x0! + alt * l.drift!;
      l.air = l.onWater ? clamp01((alt - 1) / 18) : 1;
      if (alt > 20) n++;
    }
    const gate = sstep(0.64, 0.7, t);
    for (const l of extras) {
      if (l.kind === 'remote') {
        const alt = altOf(l, t);
        l.alpha = sstep(l.tl! - 0.015, l.tl!, t);
        l.x = l.x0! + alt * l.drift!;
        l.y = l.y0! - alt;
        l.air = 1;
        if (l.alpha > 0.5 && alt > 4 * l.size && l.visTarget) n++;
      } else {
        l.alpha = gate;
        if (gate > 0.5 && l.gutterAt === undefined) n++;
      }
    }
    inSky = n;
  };

  // ---------------------------------------------------------------- wishes + remote
  const addWish = (hue: number, start?: [number, number]): Lantern => {
    const r = rand32(nextId * 7919 + 31);
    const d = 0.9;
    const lan: Lantern = {
      id: nextId++, kind: 'wish', d, x: 0, y: 0, size: sizeAt(d) * 1.7, seed: nextId, hue, bob: r(0, 6.28),
      alpha: sstep(0.64, 0.7, storyT), lit: 1, onWater: false, air: 1, vis: 1, visTarget: 1,
      created: Date.now(), born: lastClock, wu: start ? start[0] : 0.5 + r(-0.035, 0.035), wv: start ? start[1] : 1.12, wv0: start ? start[1] : 1.12, handed: false, drift: r(0.15, 0.35),
    };
    insert(lan);
    extras.push(lan);
    enforceCap();
    return lan;
  };

  const gutter = (l: Lantern) => { if (l.gutterAt === undefined) l.gutterAt = lastClock; };

  const addRemote: LanternSky['addRemote'] = (rows, opts = {}) => {
    for (const row of rows) {
      if (remoteIds.has(row.id)) continue;
      remoteIds.add(row.id);
      const r = rand32((row.id * 2246822519) ^ 0x5bd1e995);
      const d = 0.3 + 0.9 * Math.pow(r(), 1.6);
      const amp = ampFor(d) * r(0.9, 1.1);
      const drift = r(0.05, 0.13);
      const c = 2660 + 200 * d - drift * amp * 0.45;
      const x0 = Math.max(1150, Math.min(4300, c + gauss(r) * (300 + 340 * d)));
      const created = Date.parse(row.created_at);
      const lan: Lantern = {
        id: nextId++, kind: 'remote', d, x: x0, y: launchY(d), x0, y0: launchY(d), size: sizeAt(d) * r(0.95, 1.25), seed: row.id,
        hue: row.hue, bob: r(0, 6.28), alpha: 0, lit: 1, onWater: false, air: 1,
        tl: 0.685 + 0.11 * r(), amp, spd: 0, ceil: r(0.15, 1.1), drift,
        vis: 0, visTarget: 1, created: Number.isFinite(created) ? created : Date.now(), born: lastClock,
        riseAt: opts.rise ? lastClock : undefined,
      };
      lan.spd = (lan.ceil! + 0.2) * r(0.8, 1.25) / 0.13;
      insert(lan);
      extras.push(lan);
    }
    enforceCap();
    setLanterns(storyT);
  };

  // ---------------------------------------------------------------- draw
  const H0 = () => baseViewH(stack.size.aspect);

  // body-level drawing (the Part B look): reflection, glow, ink body
  function drawBody(ctx: CanvasRenderingContext2D, S: Sprites, lan: Lantern, x: number, y: number, s: number, k: number, vy: number, clock: number, alpha: number, lit: number, flick: number) {
    if (lan.d >= DEPTH.lakeFar) {
      const wy = waterAt(lan.d);
      const above = wy - lan.y;
      const reach = lan.kind === 'float' ? 70 : 12 * lan.size;
      if (above > -2 && above < reach) {
        const ry = (wy + above * 0.75 - vy) * k, wyPx = (wy - vy) * k;
        const fade = alpha * 0.55 * (1 - above / reach);
        const slices = 6, sh = s * 1.1 / slices;
        ctx.globalAlpha = fade;
        for (let i = 0; i < slices; i++) {
          const off = Math.sin(clock * 2.2 + i * 1.7 + lan.bob) * s * 0.18 * (1 + i * 0.3);
          const sy = ry - s * 0.25 + i * sh * 1.35;
          if (sy < wyPx) continue;
          ctx.drawImage(S.body, 0, (SPR * 0.1) + (i / slices) * SPR * 0.8, SPR, SPR * 0.8 / slices, x - s * 0.65 + off, sy, s * 1.3, sh * 0.75);
        }
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = fade * 0.8 * flick * lit;
        ctx.drawImage(S.glow, x - s * 1.3, ry - s * 0.6, s * 2.6, s * 1.8);
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    if (lit > 0.01) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(1, alpha * lit * 0.75 * flick);
      const gs = s * 3.4;
      ctx.drawImage(S.glow, x - gs / 2, y - gs / 2, gs, gs);
      if (lan.kind === 'wish') {
        // your own lantern: a wider, breathing halo so you can follow it up into the crowd
        const hs = s * (7 + Math.sin(clock * 2.2) * 0.6);
        ctx.globalAlpha = Math.min(1, alpha * lit * 0.55);
        ctx.drawImage(S.glow, x - hs / 2, y - hs / 2, hs, hs);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    const bs = s * 1.3;
    if (lit < 0.99) { ctx.globalAlpha = alpha; ctx.drawImage(S.unlit, x - bs / 2, y - bs / 2, bs, bs); }
    ctx.globalAlpha = alpha * (lit < 0.99 ? lit : 1);
    if (ctx.globalAlpha > 0.003) ctx.drawImage(S.body, x - bs / 2, y - bs / 2, bs, bs);
  }

  const bodyQ: Array<[Lantern, number, number, number, number, number, number, number]> = [];

  const draw: LanternSky['draw'] = (cam, L, clock, dt) => {
    lastClock = clock;
    const aspect = stack.size.aspect, h0 = H0();
    let removed = false;

    // wishes: screen-anchored while rising, then handed over to the world at d 0.9
    for (const l of extras) {
      if (l.kind === 'remote') {
        const tv = l.visTarget ?? 1;
        l.vis = tv > l.vis! ? Math.min(tv, l.vis! + dt / 1.2) : Math.max(tv, l.vis! - dt / 1.5);
        if (tv === 0 && l.vis! <= 0) removed = true;
        // rise in from below over a few seconds (an offset on top of the story-t height)
        if (l.riseAt !== undefined) { const u = clamp01((clock - l.riseAt) / 4.5); const e = 1 - (1 - u) * (1 - u) * (1 - u); l.lift = (1 - e) * (240 + 320 * l.d); }
        continue;
      }
      const age = clock - l.born!;
      const gAge = l.gutterAt !== undefined ? clock - l.gutterAt : -1;
      if (!l.handed) {
        const pa = gAge >= 0 ? l.gutterAt! - l.born! : age; // a guttering wish stops rising
        const p = clamp01(pa / 7);
        const e = 1 - (1 - p) * (1 - p) * (1 - p);
        const v0 = l.wv0 ?? 1.12;
        l.wv = v0 - (v0 - 0.38) * e + (gAge > 0 ? gAge * gAge * 0.006 : 0);
        const z = 1 + (cam.zoom - 1) * l.d, hh = h0 / z, ww = hh * aspect;
        const vx = REF.x + (cam.x - REF.x) * l.d - ww / 2, vy = REF.y + (cam.y - REF.y) * l.d - hh / 2;
        const sway = Math.sin(age * 0.8 + l.bob) * 0.012 * Math.min(1, age / 2);
        l.x = vx + (l.wu! + sway) * ww;
        l.y = vy + l.wv * hh;
        if (p >= 1 && gAge < 0) { l.handed = true; l.handAt = clock; l.x0 = l.x; l.y0 = l.y; }
      } else {
        const a = clock - l.handAt!;
        const climb = (a * a) / (a + 8) * 1.6; // eases from rest into a slow climb
        l.x = l.x0! + climb * l.drift!;
        l.y = l.y0! - climb + (gAge > 0 ? gAge * gAge * 1.4 : 0);
      }
      l.lit = 1;
      if (gAge >= 0) {
        const n = 0.5 + 0.5 * Math.sin(clock * 37 + l.bob * 9) * Math.sin(clock * 23.7 + l.bob * 3);
        l.lit = Math.pow(clamp01(1 - gAge / 1.6), 0.7) * (0.35 + 0.65 * n);
        l.vis = clamp01(1 - (gAge - 1.2) / 1.6);
        if (gAge > 2.9) removed = true;
      } else {
        // fade in as it enters, retire when over the cap
        const tv = l.visTarget ?? 1;
        l.vis = tv > l.vis! ? Math.min(tv, l.vis! + dt / 0.5) : Math.max(tv, l.vis! - dt / 1.5);
        if (tv === 0 && l.vis! <= 0) removed = true;
      }
    }
    for (const l of fall) {
      const tv = l.visTarget!;
      if (l.vis !== tv) l.vis = tv > l.vis! ? Math.min(tv, l.vis! + dt / 1.5) : Math.max(tv, l.vis! - dt / 1.5);
    }
    if (removed) {
      for (const l of extras.slice()) {
        const g = l.gutterAt !== undefined ? clock - l.gutterAt : -1;
        if (g > 2.9 || (l.visTarget === 0 && (l.vis ?? 0) <= 0)) remove(l);
      }
      enforceCap();
    }

    for (let b = 0; b < 5; b++) {
      const ci = b < 4 ? b : 3;
      const layer = canvases[ci];
      const { ctx } = layer;
      const W = layer.el.width, H = layer.el.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (b < 4 && dirty[ci]) { ctx.clearRect(0, 0, W, H); dirty[ci] = false; }
      const arr = bands[b];
      if (!arr.length) continue;
      // per-depth view: recomputed only when d changes (arrays are sorted by d)
      let lastD = -1, k = 1, vx = 0, vy = 0;
      bodyQ.length = 0;
      ctx.globalCompositeOperation = 'lighter';
      let drew = false;
      for (let i = 0; i < arr.length; i++) {
        const lan = arr[i];
        const alpha = lan.alpha * (lan.vis ?? 1);
        if (alpha <= 0.01) continue;
        if (lan.d !== lastD) {
          lastD = lan.d;
          const z = 1 + (cam.zoom - 1) * lan.d, hh = h0 / z, ww = hh * aspect;
          vx = REF.x + (cam.x - REF.x) * lan.d - ww / 2; vy = REF.y + (cam.y - REF.y) * lan.d - hh / 2;
          k = W / ww;
        }
        const s = lan.size * k; // body height px
        // idle life: bob + sway blend from floating (small, quick) to flying (slower, wider)
        const air = lan.air ?? (lan.onWater ? 0 : 1);
        const sc = lan.kind === 'float' ? 1 : lan.size / 5.6;
        const bobY = ((1 - air) * Math.sin(clock * 1.3 + lan.bob) * 0.45 + air * Math.sin(clock * 0.7 + lan.bob) * 1.2) * sc;
        const sway = Math.sin(clock * 0.9 + lan.bob * 2) * (0.4 + 1.2 * air) * sc;
        const x = (lan.x + sway - vx) * k, y = (lan.y + (lan.lift ?? 0) + bobY - vy) * k;
        // level of detail: a glow dot below DOT_LO px, the ink body above DOT_HI, crossfaded between
        const wd = lan.kind === 'wish' || s >= DOT_HI ? 0 : s <= DOT_LO ? 1 : (DOT_HI - s) / (DOT_HI - DOT_LO);
        if (wd > 0) {
          // a far / high lantern: one glow dot
          const ds = Math.max(2.6, s * 3.2);
          if (x < -ds || x > W + ds || y < -ds || y > H + ds) continue;
          const tw = 0.78 + 0.22 * Math.sin(clock * (1.1 + (lan.seed % 7) * 0.23) + lan.bob * 3);
          const S = lan.hue === 38 ? defaultSprites : (sprites.get(lan.id) ?? defaultSprites);
          ctx.globalAlpha = Math.min(1, alpha * tw * (0.45 + s * 0.16) * lan.lit) * wd;
          ctx.drawImage(S.dot, x - ds / 2, y - ds / 2, ds, ds);
          drew = true;
          // a dot just over the water gets a squashed reflection
          if (lan.d >= DEPTH.lakeFar) {
            const wy = waterAt(lan.d), above = wy - lan.y, reach = 12 * lan.size;
            if (above > -2 && above < reach) {
              ctx.globalAlpha *= 0.5 * (1 - above / reach);
              ctx.drawImage(S.dot, x - ds * 0.6, (wy + above * 0.75 - vy) * k - ds * 0.3, ds * 1.2, ds * 0.6);
            }
          }
          if (wd >= 1) continue;
        }
        if (x < -s * 6 || x > W + s * 6 || y < -s * 6 || y > H + s * 6) continue;
        bodyQ.push([lan, x, y, s, k, vy, alpha * (1 - wd), lan.lit]);
      }
      ctx.globalCompositeOperation = 'source-over';
      for (const [lan, x, y, s, kk, vyy, alpha, lit] of bodyQ) {
        const flick = 0.88 + 0.12 * Math.sin(clock * 11 + lan.bob * 5) * Math.sin(clock * 6.3 + lan.bob);
        const S = lan.hue === 38 ? defaultSprites : (sprites.get(lan.id) ?? defaultSprites);
        drawBody(ctx, S, lan, x, y, s, kk, vyy, clock, alpha, lit, flick);
        drew = true;
      }
      ctx.globalAlpha = 1;
      if (drew) dirty[ci] = true;
    }
    void L;
  };

  return {
    lanterns, back, front, add,
    scatterOnWater(n, x0, x1, seed, avoid) {
      const r = seeded(seed);
      const out: Lantern[] = [];
      for (let i = 0; i < n; i++) {
        const d = 0.36 + Math.pow(r(), 0.8) * 0.86; // 0.36 … 1.22: far across the lake to just in front of Ollo
        const c = (x0 + x1) / 2;
        // spread wider for nearer depths so they fill the frame at every depth
        let x = c + (r(x0, x1) - c) * (0.6 + d * 0.5);
        // keep the nearest ones out of the swimmer's path (avoid = [x0, x1] on the main plane)
        if (avoid && d > 0.9 && x > avoid[0] && x < avoid[1]) x = r() < 0.5 ? avoid[0] - r(10, 60) : avoid[1] + r(10, 80);
        const lifted = r() < 0.28;
        const alt = lifted ? r(6, 30) : 2.2;
        const lan = add({ d, x, y: waterAt(d) - alt, size: 5.6 + r(-0.8, 1.2), onWater: !lifted, seed: seed * 100 + i });
        // midnight: the floaters lift off too (the already-lifted ones first, just after 0.66)
        const q = rand32(seed * 1000 + i * 17 + 5);
        lan.kind = 'float'; lan.x0 = x; lan.y0 = lan.y;
        lan.tl = lifted ? q(0.655, 0.675) : q(0.67, 0.75);
        lan.amp = ampFor(d) * q(0.85, 1.05); lan.ceil = q(0.35, 1.1); lan.spd = (lan.ceil + 0.2) * q(0.8, 1.2) / 0.13; lan.drift = q(0.04, 0.1);
        lan.air = lifted ? 1 : 0;
        floaters.push(lan);
        out.push(lan);
      }
      enforceCap();
      return out;
    },
    setLanterns,
    addWish, gutter, addRemote,
    count: () => inSky,
    draw,
  };
}
