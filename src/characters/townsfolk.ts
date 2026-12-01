// townsfolk.ts — the people of the market street, and the three who hand Pip a wish lantern.
//
// Every person is drawn in figure space (≈95 tall, feet on y 120, facing +x, standing at x 40)
// and placed with place(g, x, y, dir, FS). Each has a real gait from gait(); ambient walkers move
// at exactly gait.speed × FS so the planted foot stays still. Clothes are drawn around the solved
// legs (skirt/apron/coat hems from the forward knee and both ankles). Arms swing opposite the
// legs through springs; bags, baskets, lanterns, kites, rods and parasols hang or tilt on springs
// and pendulums driven by the body's motion and the pointer wind. Faceless heads: character
// comes from hair, scarves and hats.
//
// Planes per person (back to front): back (far arm, things behind the body) · legs · body ·
// front (near arm, held props). Each plane is paper occluder → bleeding wash → ink (parts.ts).
//
// The beat-3 hand-off is a pure function of story t: see createGiver().
import { f, joint, shoe, place, toScene, hang, type Vec, type Limb } from '../lib/ink.ts';
import { gait, type Gait, type Pose } from '../lib/gait.ts';
import { spring, pendulum, clamp, lerp, smooth, ease, seeded } from '../lib/motion.ts';
import { registerColours, type Look } from '../style/palette.ts';
import { cplane, fill, pn, bl, wsh, cLimb, rot, mk, type CPlane, type Fill } from './parts.ts';
import { ellipseD, closedSmooth, openSmooth, pt2 } from './ollo.ts';
import { LANES, DOORS, GIVERS, FS } from '../scene/world.ts';
import { HANDOFFS, filmS } from '../story/beats.ts';

registerColours({
  tfBrick: '#B9553F', tfApron: '#F8F1E2', tfScarf: '#E9B949', tfBread: '#D89A55', tfBreadDk: '#B87638', tfWicker: '#C89A62',
  tfTweed: '#8A6A4A', tfCap: '#6F7351', tfGrey: '#8C8A94', tfGreyLt: '#B9B6BE', tfCane: '#6B4A30',
  tfPink: '#EE9DB0', tfPinkDk: '#D9768F', tfMary: '#C2463A',
  tfStripe: '#F3EEE2', tfTrouser: '#3B4A6B', tfBeanie: '#3F8F8A', tfCrate: '#C49A6A', tfOrange: '#EE8A3C',
  tfDress: '#3E74B8', tfParasol: '#E58C8A', tfDot: '#FBF4E6',
  tfSlicker: '#F2C94C', tfBoot: '#4D6B4A', tfBucket: '#9AA3AE', tfFish: '#8FB3C9',
  tfVest: '#8A4F7D', tfShirt: '#F4EEE0', tfHanky: '#D9573B', tfBellows: '#E9DCC0', tfAccord: '#C0392B',
  tfCoat: '#7E9C4E', tfBeret: '#D9573B', tfPram: '#2E3A66', tfPramBody: '#F2E6CC',
  tfTee: '#F2C94C', tfShorts: '#3E74B8', tfKite: '#D9573B', tfKite2: '#F2C94C', tfRedCap: '#D9573B',
  tfShawl: '#C76F86', tfSkirtG: '#5B4A6E', tfBoater: '#E8D29A', tfJumper: '#D9573B', tfDenim: '#5B7DB1',
  tfShirtB: '#9CC0D9',
  skin1: '#F4D6BC', skin2: '#E8BF9C', skin3: '#C99470', skin4: '#9C6B4E',
  hairDk: '#3A2E2A', hairGrey: '#D4CFC6', hairRed: '#B5552E', hairBlond: '#E2C178', hairBrown: '#6B4A33',
});

const PEN = 1.25, DET = 0.66;
const RAD = Math.PI / 180;

// ------------------------------------------------------------------ small helpers
const E = (c: Vec, rx: number, ry: number, deg = 0) => ellipseD(c, rx, ry, deg);
const L2 = (a: Vec, b: Vec, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const add = (a: Vec, x: number, y: number): Vec => [a[0] + x, a[1] + y];
const M = (...p: Vec[]) => 'M' + p.map(pt2).join('L');
/** x of a leg's centre line at height y (hip → knee → ankle). */
function legX(hip: Vec, knee: Vec, ankle: Vec, y: number): number {
  if (y <= knee[1]) { const u = clamp((y - hip[1]) / Math.max(0.01, knee[1] - hip[1]), 0, 1); return lerp(hip[0], knee[0], u); }
  const u = clamp((y - knee[1]) / Math.max(0.01, ankle[1] - knee[1]), 0, 1); return lerp(knee[0], ankle[0], u);
}
/** Arm hanging from a shoulder at `deg` (0 = straight down, + forward), elbow bent a little forward. */
const swingArm = (sh: Vec, deg: number, up: number, lo: number, bend = 14): [Vec, Vec, Vec] => { const e = hang(sh, up, deg); return [sh, e, hang(e, lo, deg + bend)]; };
/** Two-bone arm to a hand target; elbow bends down/back (bend -1) or forward (1). */
const reach = (sh: Vec, hand: Vec, up: number, lo: number, bend: 1 | -1 = -1): [Vec, Vec, Vec] => [sh, joint(sh, hand, up, lo, bend), hand];
/** Keyed envelope: 0 → 1 over [a, a+i], hold, 1 → 0 over [b-o, b]. */
const env = (x: number, a: number, i: number, b: number, o: number) => (x < a || x > b ? 0 : Math.min(ease((x - a) / i), ease((b - x) / o)));
/** Trapezoid velocity profile (ramps r): position 0…1 and normalised speed 0…1. */
function trap(u: number, r = 0.22): { s: number; v: number } {
  u = clamp(u, 0, 1);
  const vm = 1 / (1 - r);
  if (u < r) return { s: (vm * u * u) / (2 * r), v: u / r };
  if (u > 1 - r) return { s: 1 - (vm * (1 - u) * (1 - u)) / (2 * r), v: (1 - u) / r };
  return { s: vm * (u - r / 2), v: 1 };
}
const notePath = (c: Vec, s = 1) => `${E(c, 1.5 * s, 1.1 * s, -20)} M${f(c[0] + 1.3 * s)} ${f(c[1] - 0.3 * s)} L${f(c[0] + 1.3 * s)} ${f(c[1] - 6 * s)} Q${f(c[0] + 3.4 * s)} ${f(c[1] - 4.6 * s)} ${f(c[0] + 3.6 * s)} ${f(c[1] - 2.8 * s)}`;

// ------------------------------------------------------------------ rig
interface Rig { g: SVGGElement; back: CPlane; legs: SVGGElement; body: CPlane; front: CPlane; glow: SVGGElement }
function rig(parent: Element, glow: SVGGElement, kind: string): Rig {
  const g = mk('g', { class: `tf tf-${kind}`, filter: 'url(#ink-char)' }, parent);
  return { g, back: cplane(g), legs: mk('g', {}, g), body: cplane(g), front: cplane(g), glow: mk('g', {}, glow) };
}

interface LegSet { draw(p: Pose): void; l: Array<{ g: SVGGElement; l: Limb; s: SVGPathElement | Fill }> }
/** Two legs (each its own group so the leading one can be drawn on top), with ink shoes or coloured boots. */
function legs(R: Rig, width: number, colour: string | null, boot?: { colour: string; h: number; len: number }): LegSet {
  const l = [0, 1].map(() => {
    const g = mk('g', {}, R.legs);
    const lb = cLimb(g, width, PEN, colour);
    let s: SVGPathElement | Fill;
    if (boot) { const p: CPlane = { g, occ: mk('g', {}, g), wash: mk('g', { filter: 'url(#wash-char)' }, g), ink: mk('g', {}, g) }; s = fill(p, boot.colour, PEN * 0.85); }
    else s = bl(g);
    return { g, l: lb, s };
  });
  return {
    l,
    draw(p) {
      p.feet.forEach((fo, i) => {
        l[i].l.draw([p.hip, fo.knee, fo.ankle], [0.3, 0.8]);
        const s = l[i].s;
        if ('set' in s) {
          const r = fo.pitch * RAD, c = Math.cos(r), sn = Math.sin(r), a = fo.ankle, h = boot!.h, n = boot!.len;
          const S = (x: number, y: number): Vec => [a[0] + x * c - y * sn, a[1] + x * sn + y * c];
          s.set(`M${pt2(S(-2.2, -h))} L${pt2(S(2.2, -h))} L${pt2(S(2.4, -0.4))} Q${pt2(S(n, -0.6))} ${pt2(S(n, 1.6))} L${pt2(S(-2.4, 1.7))} Q${pt2(S(-2.9, 0))} ${pt2(S(-2.2, -h))}Z`);
        } else shoe(s, fo.ankle, fo.pitch);
      });
      R.legs.appendChild(l[p.front].g);
    },
  };
}

/** A paper lantern (body, ribs, caps, flame) with its glow on the screen-blended glow group. */
interface Lantern { g: SVGGElement; draw(top: Vec, ang: number, lit: number, clock: number, toW: (p: Vec) => Vec, s?: number): Vec; hide(h: boolean): void }
function lantern(parent: Element, glowG: SVGGElement, colour = 'lantern'): Lantern {
  const g = mk('g', {}, parent);
  const p: CPlane = { g, occ: mk('g', {}, g), wash: mk('g', { filter: 'url(#wash-char)' }, g), ink: mk('g', {}, g) };
  const string_ = pn(p, DET * 0.8);
  const body = fill(p, colour, PEN * 0.85);
  const ribs = pn(p, DET * 0.7);
  const caps = bl(p);
  const flame = mk('path', { style: 'fill:var(--c-flame)', opacity: 0 }, p.ink);
  const tassel = pn(p, DET * 0.8);
  const glow = mk('circle', { r: 16, fill: 'url(#g-lantern)', style: 'mix-blend-mode:screen', opacity: 0 }, glowG);
  return {
    g,
    hide(h) { g.style.display = h ? 'none' : ''; glow.style.display = h ? 'none' : ''; },
    draw(top, ang, lit, clock, toW, s = 1) {
      const L = 6 * s, deg = -ang / RAD;
      const c: Vec = [top[0] + Math.sin(ang) * (L + 6 * s), top[1] + Math.cos(ang) * (L + 6 * s)];
      const R = (x: number, y: number): Vec => rot([c[0] + x * s, c[1] + y * s], c, deg);
      string_.setAttribute('d', `M${pt2(top)} L${pt2(R(0, -6.6))}`);
      body.set(`M${pt2(R(-3, -5.4))} Q${pt2(R(-6.8, -4.2))} ${pt2(R(-6.6, 0))} Q${pt2(R(-6.8, 4.2))} ${pt2(R(-3, 5.4))} L${pt2(R(3, 5.4))} Q${pt2(R(6.8, 4.2))} ${pt2(R(6.6, 0))} Q${pt2(R(6.8, -4.2))} ${pt2(R(3, -5.4))}Z`);
      ribs.setAttribute('d', `M${pt2(R(0, -5.4))} L${pt2(R(0, 5.4))} M${pt2(R(-2.8, -5.2))} Q${pt2(R(-4.5, 0))} ${pt2(R(-2.8, 5.2))} M${pt2(R(2.8, -5.2))} Q${pt2(R(4.5, 0))} ${pt2(R(2.8, 5.2))}`);
      caps.setAttribute('d', `M${pt2(R(-3.2, -5.4))} L${pt2(R(3.2, -5.4))} L${pt2(R(2.7, -7))} L${pt2(R(-2.7, -7))}Z M${pt2(R(-3, 5.2))} L${pt2(R(3, 5.2))} L${pt2(R(2.5, 6.6))} L${pt2(R(-2.5, 6.6))}Z`);
      tassel.setAttribute('d', `M${pt2(R(0, 6.6))} l${f(Math.sin(ang) * -1.6)} ${f(4 * s)}`);
      const flick = 0.85 + 0.15 * Math.sin(clock * 13) * Math.sin(clock * 7.3);
      flame.setAttribute('d', `M${pt2(R(0, 2))} Q${pt2(R(-1.7, 1))} ${pt2(R(0, -2.2 - flick * 0.7))} Q${pt2(R(1.7, 1))} ${pt2(R(0, 2))}Z`);
      flame.setAttribute('opacity', f(lit * 0.9));
      const lc = `rgb(255,${Math.round(214 + 18 * flick)},${Math.round(130 + 30 * flick)})`;
      body.wash.setAttribute('style', lit > 0.05 ? `fill:${lc}` : `fill:var(--c-${colour})`);
      const w = toW(c);
      glow.setAttribute('cx', f(w[0])); glow.setAttribute('cy', f(w[1]));
      glow.setAttribute('opacity', f(lit * (0.75 + 0.25 * flick)));
      return c;
    },
  };
}

// ------------------------------------------------------------------ characters
export interface Ctx {
  p: Pose; go: number; b: number; ph: number; dt: number; clock: number; wind: number; lamp: number;
  /** seconds since poke (−1 = not reacting) */
  react: number;
  dir: 1 | -1; x: number; y: number;
  /** −1…1: near-leg swing (foot 0 forward = +1) */
  swing: number;
  /** figure-local → scene */
  toW(p: Vec): Vec;
  /** scene → figure-local */
  toL(p: Vec): Vec;
  /** giver only: hand-off state */
  hold?: Hold;
}
export interface Hold {
  /** 0 lantern hangs at the side … 1 held up high */
  raise: number;
  /** null while in the hand; 0…1 progress along the arc while flying */
  flight: number | null;
  /** basket mouth, figure space */
  target: Vec;
  /** lantern delivered (hidden) */
  gone: boolean;
  /** 0…1 waving */
  wave: number;
}
interface Char {
  gait: Gait;
  /** length of the poke reaction (s), and when the walker is stopped during it */
  reactDur: number; stopFor: [number, number] | null;
  /** figure lifted (hop) this frame, figure units */
  hop?(react: number): number;
  draw(c: Ctx): void;
}
type Factory = (R: Rig, rnd: (a?: number, b?: number) => number) => Char;

// ============================================================== 1. the baker
// Sturdy woman in a brick-red dress and a white apron, yellow headscarf knotted at the nape
// (tails on springs), a wicker basket of loaves on her near hip that bounces with each step.
// Poke: she stops and waves her free hand high over her head.
const baker: Factory = (R) => {
  const G = gait({ kind: 'walk', period: 1.04, stride: 22, lift: 3 });
  const skin = 'skin2';
  const farArm = cLimb(R.back.ink, 3.6, PEN, skin);
  const farSleeve = fill(R.back, 'tfBrick', PEN);
  const farHand = fill(R.back, skin, DET);
  const lg = legs(R, 4.0, null);
  const skirt = fill(R.body, 'tfBrick', PEN);
  const skirtFold = pn(R.body, DET);
  const torso = fill(R.body, 'tfBrick', PEN);
  const apron = fill(R.body, 'tfApron', PEN * 0.85);
  const apronLines = pn(R.body, DET);
  const neck = cLimb(R.body.ink, 3.8, PEN, skin);
  const head = fill(R.body, skin, PEN);
  const hair = bl(R.body);
  const scarfTails = fill(R.body, 'tfScarf', DET * 1.2);
  const scarf = fill(R.body, 'tfScarf', PEN);
  const scarfDots = wsh(R.body, 'tfBrick');
  const loaves = fill(R.front, 'tfBread', PEN * 0.85);
  const loafCuts = pn(R.front, DET);
  const basket = fill(R.front, 'tfWicker', PEN);
  const weave = pn(R.front, DET * 0.8);
  const nearArm = cLimb(R.front.ink, 3.6, PEN, skin);
  const nearSleeve = fill(R.front, 'tfBrick', PEN);
  const nearHand = fill(R.front, skin, DET);
  const aS = [spring(60, 9), spring(60, 9)], tails = spring(40, 4), bounce = spring(90, 7);
  return {
    gait: G, reactDur: 2.6, stopFor: [0, 2.2],
    draw(c) {
      const { p, b, dt, go } = c;
      const H: Vec = [40, p.hip[1] - b];
      const T = (q: Vec): Vec => { const r = rot(q, H, 2 * go); return [r[0], r[1] + b]; };
      lg.draw(p);
      // skirt: waist → over the front knee → hem from front ankle to rear ankle
      const fr = p.feet[p.front], rr = p.feet[1 - p.front];
      const hemY = 103.5;
      const fx = Math.max(51.6, legX(p.hip, fr.knee, fr.ankle, hemY) + 4.4);
      const bx = Math.min(28.4, legX(p.hip, rr.knee, rr.ankle, hemY) - 4);
      const wB = T([33.4, 65.6]), wF = T([47, 65.6]);
      const kx = Math.max(fr.knee[0] + 3, 49.6);
      skirt.set(`M${pt2(wB)} L${pt2(wF)} Q${f(kx)} ${f(fr.knee[1] - 8)} ${f(Math.max(kx, fx - 0.5))} ${f(fr.knee[1] + 2)} Q${f(fx + 0.4)} ${f(hemY - 4)} ${f(fx)} ${f(hemY)} Q${f((fx + bx) / 2)} ${f(hemY + 1.6)} ${f(bx)} ${f(hemY)} Q${f(31.4)} ${f(82 + b * 0.5)} ${pt2(wB)}Z`);
      skirtFold.setAttribute('d', `M${f(rr.knee[0] + 1)} ${f(rr.knee[1] - 3)} Q${f(rr.knee[0])} ${f(rr.knee[1] + 7)} ${f(Math.max(bx + 3, rr.ankle[0] + 1.5))} ${f(hemY - 0.4)} M${f(lerp(bx, fx, 0.45))} ${f(78 + b)} q-0.8 8 ${f(-0.4)} ${f(hemY - 79)}`);
      // apron skirt: a panel down the front of the skirt
      const aF = Math.max(fx - 0.8, 47), aTop = T([47.2, 66.4]);
      apron.set(`M${pt2(T([38.6, 66.4]))} L${pt2(aTop)} Q${f(kx - 0.6)} ${f(fr.knee[1] - 7)} ${f(Math.max(kx - 0.8, aF - 0.8))} ${f(fr.knee[1] + 1)} Q${f(aF)} ${f(hemY - 6)} ${f(aF)} ${f(hemY - 3.2)} Q${f(aF - 6)} ${f(hemY - 2)} ${f(aF - 12)} ${f(hemY - 3.4)} Q${f(lerp(aF - 12, 38.6, 0.5) - 1)} ${f(86)} ${pt2(T([38.6, 66.4]))}Z M${pt2(T([42.6, 51.6]))} L${pt2(T([47.3, 52]))} Q${pt2(T([47.6, 59]))} ${pt2(T([47.2, 66.4]))} L${pt2(T([42.4, 66.4]))}Z`);
      apronLines.setAttribute('d', `M${pt2(T([43, 52]))} Q${pt2(T([40, 48]))} ${pt2(T([39.6, 44.6]))} M${pt2(T([36, 66]))} q-2.4 1.2 -3.8 4.6 M${f(aF - 5)} ${f(hemY - 6)} q0.6 -4 0 -8`);
      // bodice
      torso.set(closedSmooth([T([33.8, 66]), T([33, 57]), T([34, 48.6]), T([36.8, 45]), T([41.4, 44]), T([46, 45.2]), T([49.4, 51]), T([48.2, 57.6]), T([47.4, 66])]));
      // neck, head, scarf
      neck.draw([T([41.4, 45.4]), T([41.8, 40])], [0.2, 0.2]);
      const hc = T([42.6, 35]);
      head.set(E(hc, 5, 5.8));
      hair.setAttribute('d', E(add(hc, -5.4, 3.6), 2.4, 2.2));
      const tl = tails.step(-4 - 3 * go - c.wind * 3 + Math.sin(c.clock * 7) * 0.5, dt);
      const kn = add(hc, -5.4, 2);
      scarfTails.set(`M${pt2(kn)} Q${pt2(add(kn, -2 + tl * 0.3, 2.6))} ${pt2(add(kn, -3 + tl * 0.6, 6.4))} L${pt2(add(kn, -0.6 + tl * 0.5, 5.6))} Q${pt2(add(kn, -0.4, 3))} ${pt2(add(kn, 0.8, 0.6))}Z M${pt2(kn)} Q${pt2(add(kn, -3 + tl * 0.2, 0.4))} ${pt2(add(kn, -5.4 + tl * 0.5, 3.2))} L${pt2(add(kn, -3.4 + tl * 0.4, 4))}Z`);
      scarf.set(`M${pt2(add(hc, 4.6, -2.4))} Q${pt2(add(hc, 4.4, -7.6))} ${pt2(add(hc, -0.6, -7.4))} Q${pt2(add(hc, -6.6, -6.6))} ${pt2(add(hc, -6.2, 0.8))} Q${pt2(add(hc, -5.8, 3.4))} ${pt2(add(hc, -4.2, 3))} Q${pt2(add(hc, -2.6, 0.6))} ${pt2(add(hc, -1.6, -1.4))} Q${pt2(add(hc, 1.4, -3.2))} ${pt2(add(hc, 4.6, -2.4))}Z`);
      scarfDots.setAttribute('d', [[-1, -5], [-4, -2.6], [2, -5.4], [-4.4, 1], [-2, -2]].map(([x, y]) => E(add(hc, x, y), 0.55, 0.5)).join(' '));
      // poke: wave the far hand high over the head
      const wv = c.react >= 0 ? env(c.react, 0.3, 0.45, 2.3, 0.5) : 0;
      // arms swing opposite the legs, through springs
      const fa = aS[0].step(-c.swing * 18 * go, dt), na = aS[1].step(c.swing * 6 * go, dt);
      const shF = T([38.6, 46.2]);
      let farA = swingArm(shF, fa, 16.5, 15.5);
      if (wv > 0) {
        const wave = Math.sin(c.react * 11) * 16;
        const up = swingArm(shF, 168 - wave * 0.3, 16.5, 15.5, -10 + wave);
        farA = [shF, L2(farA[1], up[1], wv), L2(farA[2], up[2], wv)];
      }
      farArm.draw(farA, [0.2, 0.5]);
      farSleeve.set(closedSmooth([add(shF, -2.6, -1.4), add(shF, 2.4, -1.6), L2(shF, farA[1], 0.34).map((v, i) => v + (i ? 0 : 2.6)) as Vec, L2(shF, farA[1], 0.36).map((v, i) => v - (i ? 0 : 2.6)) as Vec]));
      farHand.set(E(farA[2], 1.9, 1.6));
      // basket on the near hip: bounces on a spring with the walk
      const bo = bounce.step(b * 1.4, dt);
      const bc: Vec = [48.6, 71.2 + bo];
      basket.set(`M${pt2(add(bc, -8.4, -3.4))} Q${pt2(add(bc, 0, -1.6))} ${pt2(add(bc, 8.6, -3.6))} Q${pt2(add(bc, 8.4, 3.4))} ${pt2(add(bc, 5.4, 5.6))} Q${pt2(add(bc, 0, 7))} ${pt2(add(bc, -5.6, 5.6))} Q${pt2(add(bc, -8.6, 3.4))} ${pt2(add(bc, -8.4, -3.4))}Z`);
      weave.setAttribute('d', `M${pt2(add(bc, -7.6, 0))} Q${pt2(add(bc, 0, 1.6))} ${pt2(add(bc, 7.8, -0.2))} M${pt2(add(bc, -6.6, 3.2))} Q${pt2(add(bc, 0, 4.6))} ${pt2(add(bc, 6.8, 3))} M${pt2(add(bc, -3, -2.2))} l-0.4 8.6 M${pt2(add(bc, 1, -2))} l0 8.8 M${pt2(add(bc, 5, -2.8))} l0.4 8`);
      loaves.set(`${E(add(bc, -3.6, -4.2), 4.6, 2.6, -8)} ${E(add(bc, 3.4, -4.6), 3.8, 2.8, 6)} M${pt2(add(bc, -1, -3))} L${pt2(add(bc, -6.6, -13.4))} Q${pt2(add(bc, -8.4, -14))} ${pt2(add(bc, -8.2, -12))} L${pt2(add(bc, -3.6, -2.4))}Z`);
      loafCuts.setAttribute('d', `M${pt2(add(bc, -6, -5.4))} q1 -0.8 1.8 -0.2 M${pt2(add(bc, -3, -6))} q1 -0.8 1.8 -0.2 M${pt2(add(bc, 2.2, -6.2))} q1 -0.9 2 -0.3 M${pt2(add(bc, -5.4, -11))} l1.4 -0.4 M${pt2(add(bc, -4.4, -8))} l1.4 -0.4`);
      // near arm: down to the basket rim, forearm over it
      const shN = T([42.4, 46.6]);
      const hand: Vec = add(bc, 4.8 + na * 0.02, -3.2);
      const nA = reach(shN, hand, 16, 14.5, -1);
      nearArm.draw(nA, [0.2, 0.5]);
      nearSleeve.set(closedSmooth([add(shN, -2.8, -1.4), add(shN, 2.6, -1.2), L2(shN, nA[1], 0.36).map((v, i) => v + (i ? 0 : 2.8)) as Vec, L2(shN, nA[1], 0.38).map((v, i) => v - (i ? 0 : 2.4)) as Vec]));
      nearHand.set(E(hand, 2, 1.7));
    },
  };
};

// ------------------------------------------------------------------ shared figure helpers
const mkT = (H: Vec, b: number, deg: number) => (q: Vec): Vec => { const r = rot(q, H, deg); return [r[0], r[1] + b]; };
/** A short sleeve: a band around the upper arm from the shoulder to fraction k of the way to the elbow. */
function sleeveD(sh: Vec, el: Vec, k = 0.4, w = 2.7): string {
  const dx = el[0] - sh[0], dy = el[1] - sh[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
  const e: Vec = [sh[0] + dx * k, sh[1] + dy * k], s0: Vec = [sh[0] - (dx / l) * 1.6, sh[1] - (dy / l) * 1.6];
  return closedSmooth([[s0[0] + nx * w * 0.9, s0[1] + ny * w * 0.9], [e[0] + nx * w, e[1] + ny * w], [e[0] - nx * w, e[1] - ny * w], [s0[0] - nx * w * 0.9, s0[1] - ny * w * 0.9]]);
}
let clipN = 0;
/** Horizontal stripes clipped to a shape (striped shirts). */
function stripes(p: CPlane, colour: string, w: number): { set(shape: string, y0: number, y1: number, x0: number, x1: number, gap: number): void } {
  const id = `tf-clip-${clipN++}`;
  const cp = mk('clipPath', { id }, p.ink);
  const cpath = mk('path', {}, cp);
  const lines = mk('path', { fill: 'none', style: `stroke:var(--c-${colour})`, 'stroke-width': w, 'clip-path': `url(#${id})` }, p.ink);
  return {
    set(shape, y0, y1, x0, x1, gap) {
      cpath.setAttribute('d', shape);
      const d: string[] = [];
      for (let y = y0; y < y1; y += gap) d.push(`M${f(x0)} ${f(y)} Q${f((x0 + x1) / 2)} ${f(y + 0.6)} ${f(x1)} ${f(y - 0.3)}`);
      lines.setAttribute('d', d.join(''));
    },
  };
}
/** Lantern-carrier's switch: 0 by day, 1 once the lamps are on. */
const litOf = (lamp: number) => smooth(0.45, 0.62, lamp);

// ============================================================== 2. old man with a flat cap and a cane
// Stooped (13°), slow short steps (duty 0.68, stride 13). The cane's tip moves with his far foot,
// so it is planted exactly while that foot is. His free hand rests on the small of his back.
// Poke: he stops, leans on the cane and lifts his cap with the free hand.
const oldman: Factory = (R) => {
  const G = gait({ kind: 'walk', period: 1.36, duty: 0.68, stride: 13, lift: 2, heelOff: 8 });
  const skin = 'skin1';
  const farArm = cLimb(R.back.ink, 3.8, PEN, 'tfTweed');
  const farHand = fill(R.back, skin, DET);
  const lg = legs(R, 4.8, 'tfGrey');
  const jacket = fill(R.body, 'tfTweed', PEN);
  const jacketLines = pn(R.body, DET);
  const neck = cLimb(R.body.ink, 3.6, PEN, skin);
  const head = fill(R.body, skin, PEN);
  const hair = fill(R.body, 'hairGrey', DET);
  const tash = fill(R.body, 'hairGrey', DET);
  const cap = fill(R.body, 'tfCap', PEN);
  const capLine = pn(R.body, DET);
  const cane = pn(R.front, PEN * 1.15);
  const nearArm = cLimb(R.front.ink, 3.8, PEN, 'tfTweed');
  const nearHand = fill(R.front, skin, DET);
  const sway = spring(30, 6);
  return {
    gait: G, reactDur: 2.8, stopFor: [0, 2.4],
    draw(c) {
      const { p, b, go } = c;
      const H: Vec = [40, p.hip[1] - b];
      const tip = c.react >= 0 ? env(c.react, 0.4, 0.5, 2.5, 0.5) : 0;
      const T = mkT(H, b, 13 - tip * 5);
      lg.draw(p);
      // jacket: shoulders → hem just below the hip, the front edge pushed by the forward thigh
      const fr = p.feet[p.front];
      const hemY = 88 + b * 0.4;
      const fx = Math.max(legX(p.hip, fr.knee, fr.ankle, hemY) + 3.6, 47);
      jacket.set(`M${pt2(T([34.2, 49]))} Q${pt2(T([36, 44.8]))} ${pt2(T([41, 44.4]))} Q${pt2(T([46.4, 45]))} ${pt2(T([47.6, 52]))} Q${pt2(T([48.4, 62]))} ${pt2(T([47.6, 72]))} Q${f(fx)} ${f(80 + b)} ${f(fx)} ${f(hemY)} Q${f(lerp(fx, 33, 0.5))} ${f(hemY + 1.4)} ${f(33)} ${f(hemY - 0.6)} Q${pt2(T([33, 66]))} ${pt2(T([34.2, 49]))}Z`);
      jacketLines.setAttribute('d', `M${pt2(T([44.6, 46]))} L${pt2(T([45.6, 54]))} L${pt2(T([47, 60]))} M${pt2(T([43, 64]))} l3.4 0.2 M${f(lerp(fx, 33, 0.45))} ${f(hemY - 9)} q0.4 4 0 8.4 M${pt2(T([36.6, 50]))} q1 6 0.2 12`);
      neck.draw([T([42, 45.6]), T([43, 40.4])], [0.2, 0.2]);
      const hc = T([43.4, 35.6]);
      head.set(E(hc, 4.8, 5.6, 10));
      hair.set(`M${pt2(add(hc, -4.6, -1))} Q${pt2(add(hc, -6, 3))} ${pt2(add(hc, -3.6, 5))} Q${pt2(add(hc, -2.4, 2))} ${pt2(add(hc, -2.6, -1))}Z`);
      tash.set(`M${pt2(add(hc, 3.2, 2))} Q${pt2(add(hc, 6, 1.8))} ${pt2(add(hc, 5.6, 3.8))} Q${pt2(add(hc, 3.8, 3.6))} ${pt2(add(hc, 2.6, 3))}Z`);
      // cap: lifted and tilted by the free hand when poked
      const lift = tip * 5, cc = add(hc, 0, -lift);
      const CR = (x: number, y: number): Vec => rot(add(cc, x, y), cc, -tip * 18);
      cap.set(`M${pt2(CR(-5.4, -1))} Q${pt2(CR(-5.6, -6.4))} ${pt2(CR(-0.4, -6.8))} Q${pt2(CR(4.6, -6.6))} ${pt2(CR(6.2, -3.6))} L${pt2(CR(9.4, -2.4))} Q${pt2(CR(8.6, -1.2))} ${pt2(CR(5.2, -1.6))} Q${pt2(CR(0, -2.2))} ${pt2(CR(-5.4, -1))}Z`);
      capLine.setAttribute('d', `M${pt2(CR(-3, -6))} Q${pt2(CR(2, -6.4))} ${pt2(CR(5.4, -3.2))}`);
      // free arm behind the back (or up to the cap)
      const shF = T([38.6, 47.4]);
      const sw = sway.step(Math.sin(c.ph * Math.PI * 4) * 1.2 * go, c.dt);
      const back = reach(shF, T([32.6 + sw * 0.2, 69]), 15.5, 15, -1);
      const toCap = reach(shF, CR(4, -5), 15.5, 15, 1);
      const fA: [Vec, Vec, Vec] = [shF, L2(back[1], toCap[1], tip), L2(back[2], toCap[2], tip)];
      farArm.draw(fA, [0.2, 0.5]);
      farHand.set(E(fA[2], 2, 1.7));
      // cane: tip with the far foot (planted while it is), handle in the near hand
      const f0 = p.feet[0];
      const ctip: Vec = [f0.ankle[0] + 13.5, 120 - (G.ankleY - f0.ankle[1]) * 1.1];
      const hand: Vec = [ctip[0] - 3.4, 78.6 + b * 0.6];
      cane.setAttribute('d', `M${pt2(ctip)} Q${f(lerp(ctip[0], hand[0], 0.5) + 0.4)} ${f(lerp(ctip[1], hand[1], 0.5))} ${pt2(add(hand, 0.2, -1))} Q${pt2(add(hand, 0.6, -4.6))} ${pt2(add(hand, 4, -3.8))} Q${pt2(add(hand, 5.4, -3))} ${pt2(add(hand, 4.8, -1.6))}`);
      const shN = T([42.6, 47.8]);
      const nA = reach(shN, add(hand, 0.4, -1.4), 16, 15.5, -1);
      nearArm.draw(nA, [0.2, 0.5]);
      nearHand.set(E(add(hand, 0.4, -1.4), 2, 1.8));
    },
  };
};

// ============================================================== 3. girl running with a lantern on a stick
// A child (run gait, flight phase, heel kick), pink dress, two pigtails with red ribbons on springs
// that bounce with every landing, red shoes. The lantern hangs off a stick on a pendulum forced by
// her bounce and the wind; after dusk it is lit. Poke: two hops — the pigtails fly.
const girl: Factory = (R) => {
  const G = gait({ kind: 'run', period: 0.56, stride: 13 });
  const skin = 'skin3';
  const farArm = cLimb(R.back.ink, 3.0, PEN, skin);
  const farHand = fill(R.back, skin, DET);
  const tailsB = fill(R.back, 'hairDk', DET);
  const lg = legs(R, 3.3, skin, { colour: 'tfMary', h: 1.4, len: 4.2 });
  const dress = fill(R.body, 'tfPink', PEN);
  const dressLines = pn(R.body, DET);
  const collar = fill(R.body, 'tfDot', DET);
  const head = fill(R.body, skin, PEN);
  const hair = fill(R.body, 'hairDk', DET);
  const tailN = fill(R.body, 'hairDk', DET);
  const ribbons = fill(R.body, 'tfMary', DET * 0.8);
  const stick = pn(R.front, PEN * 0.9);
  const lan = lantern(R.front.g, R.glow);
  const nearArm = cLimb(R.front.ink, 3.0, PEN, skin);
  const nearHand = fill(R.front, skin, DET);
  const pt = [spring(70, 5), spring(70, 5)], aS = spring(80, 10), lp = pendulum(14, 1.2);
  let prevB = 0, prevV = 0;
  return {
    gait: G, reactDur: 1.2, stopFor: null,
    hop: (r) => (r < 0.5 ? Math.sin(Math.PI * r / 0.5) : r > 0.58 && r < 1.08 ? Math.sin(Math.PI * (r - 0.58) / 0.5) : 0) * 11,
    draw(c) {
      const { p, b, dt } = c;
      const H: Vec = [40, p.hip[1] - b];
      const T = mkT(H, b, 8);
      lg.draw(p);
      const v = (b - prevB) / Math.max(dt, 1e-3), acc = (v - prevV) / Math.max(dt, 1e-3); prevB = b; prevV = v;
      const hopping = c.react >= 0 && c.react < 1.1;
      // dress: A-line, front edge over the forward thigh
      const fr = p.feet[p.front], rr = p.feet[1 - p.front];
      const hemY = 102 + b * 0.6;
      const fx = Math.max(legX(p.hip, fr.knee, fr.ankle, hemY) + 3.6, 47.4), bx = Math.min(legX(p.hip, rr.knee, rr.ankle, hemY) - 3, 33);
      dress.set(`M${pt2(T([35.2, 76]))} Q${pt2(T([37.4, 72.6]))} ${pt2(T([40.6, 72.4]))} Q${pt2(T([44.6, 72.6]))} ${pt2(T([45.6, 77]))} Q${pt2(T([46.2, 84]))} ${f(fx)} ${f(hemY)} Q${f(lerp(fx, bx, 0.5))} ${f(hemY + 2 + (hopping ? -2 : 0))} ${f(bx)} ${f(hemY)} Q${pt2(T([34.8, 85]))} ${pt2(T([35.2, 76]))}Z`);
      dressLines.setAttribute('d', `M${f(lerp(fx, bx, 0.3))} ${f(hemY - 9)} q-0.4 4 -0.6 8.6 M${f(lerp(fx, bx, 0.66))} ${f(hemY - 8)} q0.4 4 0.2 8.4`);
      collar.set(`M${pt2(T([37.6, 73]))} Q${pt2(T([40.6, 76.4]))} ${pt2(T([44.4, 73.2]))} Q${pt2(T([41, 74.4]))} ${pt2(T([37.6, 73]))}Z`);
      // head + hair, pigtails on springs (they lag every landing and fly on a hop)
      const hc = T([42.4, 64.6]);
      head.set(E(hc, 5.8, 6.2));
      hair.set(`M${pt2(add(hc, 5.2, -2.6))} Q${pt2(add(hc, 3.6, -7.4))} ${pt2(add(hc, -1.4, -6.8))} Q${pt2(add(hc, -6.6, -5.6))} ${pt2(add(hc, -6.2, 1))} Q${pt2(add(hc, -5.4, 3.4))} ${pt2(add(hc, -3.6, 2.4))} Q${pt2(add(hc, -2.2, -2))} ${pt2(add(hc, 1, -3.4))} Q${pt2(add(hc, 3.4, -3.8))} ${pt2(add(hc, 5.2, -2.6))}Z`);
      const pa = pt[0].step(-acc * 0.004 - 18 - c.wind * 8 + (hopping ? 30 : 0), dt), pb = pt[1].step(-acc * 0.005 - 26 - c.wind * 8 + (hopping ? 36 : 0), dt);
      const tail = (root: Vec, a: number, len: number) => { const tp = hang(root, len, -90 - a); const m = hang(root, len * 0.55, -90 - a + 12); return { d: `M${pt2(add(root, 0, -1.6))} Q${pt2(add(m, 0, -2.2))} ${pt2(tp)} Q${pt2(add(m, 0.6, 2.2))} ${pt2(add(root, 0.4, 1.6))}Z`, root }; };
      const tN = tail(add(hc, -4.6, -2.6), pa, 8), tB = tail(add(hc, -3.2, -5.6), pb, 7.4);
      tailN.set(tN.d); tailsB.set(tB.d);
      ribbons.set(`${E(add(tN.root, -0.6, 0), 1.2, 1.8, 20)} ${E(add(tB.root, -0.4, 0), 1.1, 1.7, 30)}`);
      // far arm pumps, near arm holds the lantern stick forward and up
      const fa = aS.step(-c.swing * 50, dt);
      const shF = T([39.4, 76]);
      const fA = swingArm(shF, fa, 8.2, 8, 40);
      farArm.draw(fA, [0.2, 0.5]); farHand.set(E(fA[2], 1.6, 1.4));
      const shN = T([41.8, 76.4]);
      const hand: Vec = T([48.6, 82.6]);
      const nA = reach(shN, hand, 8.4, 8, -1);
      nearArm.draw(nA, [0.2, 0.5]);
      nearHand.set(E(hand, 1.7, 1.5));
      const stipL: Vec = add(hand, 11, -19 + b * 0.3);
      stick.setAttribute('d', `M${pt2(add(hand, -1.4, 2.4))} Q${pt2(add(hand, 6, -8))} ${pt2(stipL)} q1.6 -0.4 1.8 1.4`);
      if (c.react >= 0 && c.react < dt * 1.5) lp.kick(-3);
      const ang = lp.step(-acc * 0.012 - c.wind * 0.5 - G.speed * 0.004, dt);
      lan.draw(add(stipL, 1.8, 1.4), ang, litOf(c.lamp), c.clock, c.toW, 0.72);
    },
  };
};

// ============================================================== 4. porter with a crate on his shoulder
// Striped shirt, braces, dark trousers, teal beanie, dark beard. A crate of oranges rides on his
// far shoulder, steadied by the far hand on its top; it lags each step on a spring. Heavier,
// shorter steps. Poke: he stops and gives a cheery salute with his free hand.
const porter: Factory = (R) => {
  const G = gait({ kind: 'walk', period: 1.12, stride: 19, lift: 2.8 });
  const skin = 'skin4';
  const farArm = cLimb(R.back.ink, 3.9, PEN, skin);
  const oranges = fill(R.back, 'tfOrange', DET);
  const crate = fill(R.back, 'tfCrate', PEN);
  const slats = pn(R.back, DET);
  const farHand = fill(R.back, skin, DET);
  const lg = legs(R, 5.2, 'tfTrouser');
  const shirt = fill(R.body, 'tfStripe', PEN);
  const st = stripes(R.body, 'navy', 0.9);
  const shirtLine = pn(R.body, PEN);
  const braces = pn(R.body, PEN * 0.9);
  const belt = fill(R.body, 'tfTrouser', DET);
  const neck = cLimb(R.body.ink, 4.2, PEN, skin);
  const head = fill(R.body, skin, PEN);
  const beard = fill(R.body, 'hairDk', DET);
  const beanie = fill(R.body, 'tfBeanie', PEN);
  const beanieRib = pn(R.body, DET);
  const nearArm = cLimb(R.front.ink, 3.9, PEN, skin);
  const nearSleeve = fill(R.front, 'tfStripe', PEN * 0.9);
  const nearHand = fill(R.front, skin, DET);
  const aS = spring(60, 9), cr = spring(70, 6);
  return {
    gait: G, reactDur: 2.4, stopFor: [0, 2.0],
    draw(c) {
      const { p, b, dt, go } = c;
      const H: Vec = [40, p.hip[1] - b];
      const T = mkT(H, b, 3 * go);
      lg.draw(p);
      const torsoD = closedSmooth([T([34, 74]), T([33.2, 62]), T([34.2, 50]), T([37, 45.4]), T([41.6, 44.4]), T([46.4, 45.6]), T([48.6, 52]), T([48.2, 63]), T([47, 74])]);
      shirt.set(torsoD, null);
      st.set(torsoD, 40 + b, 76 + b, 30, 52, 2.6);
      shirtLine.setAttribute('d', torsoD);
      braces.setAttribute('d', `M${pt2(T([44.6, 45.6]))} Q${pt2(T([46.6, 58]))} ${pt2(T([45.6, 72]))} M${pt2(T([38, 45.6]))} Q${pt2(T([36.2, 58]))} ${pt2(T([37.4, 72]))}`);
      belt.set(`M${pt2(T([33.8, 71.6]))} L${pt2(T([47.2, 71.6]))} L${pt2(T([47, 74.6]))} L${pt2(T([34, 74.6]))}Z`);
      neck.draw([T([41.4, 45.6]), T([42, 40])], [0.2, 0.2]);
      const hc = T([42.8, 35]);
      head.set(E(hc, 5.2, 5.8));
      beard.set(`M${pt2(add(hc, 4.8, 1))} Q${pt2(add(hc, 5.6, 5.6))} ${pt2(add(hc, 1.6, 6.2))} Q${pt2(add(hc, -2.4, 6))} ${pt2(add(hc, -4.4, 2.6))} Q${pt2(add(hc, -1, 3.6))} ${pt2(add(hc, 1.4, 2.4))} Q${pt2(add(hc, 3.4, 2.6))} ${pt2(add(hc, 4.8, 1))}Z`);
      beanie.set(`M${pt2(add(hc, -5.6, -0.6))} Q${pt2(add(hc, -6.4, -8.6))} ${pt2(add(hc, 0, -8.8))} Q${pt2(add(hc, 5.6, -8.4))} ${pt2(add(hc, 5.6, -1.8))} L${pt2(add(hc, 5.4, 0))} Q${pt2(add(hc, 0, -1.4))} ${pt2(add(hc, -5.8, 1.2))}Z`);
      beanieRib.setAttribute('d', `M${pt2(add(hc, -5.8, -2))} Q${pt2(add(hc, 0, -3.6))} ${pt2(add(hc, 5.6, -3.4))} M${pt2(add(hc, -2, -2.8))} l-0.2 2.6 M${pt2(add(hc, 1.6, -3.2))} l0 2.4`);
      // crate on the far shoulder, lagging the bob on a spring
      const lag = cr.step(b * 1.6, dt);
      const cb = T([35.4, 44.6 + lag * 0.6]);
      const CR = (x: number, y: number): Vec => rot(add(cb, x, y + lag * 0.3), cb, -4 + lag * 1.2);
      crate.set(`M${pt2(CR(-11, 0))} L${pt2(CR(8, 0))} L${pt2(CR(8.6, -12.6))} L${pt2(CR(-10.6, -12.6))}Z`);
      slats.setAttribute('d', `M${pt2(CR(-10.8, -4.2))} L${pt2(CR(8.2, -4.2))} M${pt2(CR(-10.7, -8.4))} L${pt2(CR(8.4, -8.4))} M${pt2(CR(-7.4, -0.4))} L${pt2(CR(-7.2, -12.4))} M${pt2(CR(5, -0.4))} L${pt2(CR(5.2, -12.4))}`);
      oranges.set([[-7, -13.4], [-3, -14.6], [1, -13.6], [4.6, -14.2], [-5, -15.8]].map(([x, y]) => E(CR(x, y), 2.3, 2.1)).join(' '));
      const fh = CR(7.4, -13.4);
      const shF = T([38.6, 47.6]);
      farArm.draw(reach(shF, fh, 14, 13, 1), [0.2, 0.5]);
      farHand.set(E(fh, 2.1, 1.7, 20));
      // near arm swings; poke: salute to the brow
      const sal = c.react >= 0 ? env(c.react, 0.25, 0.4, 2.1, 0.45) : 0;
      const na = aS.step(c.swing * 16 * go, dt);
      const shN = T([42.8, 47.6]);
      const sw = swingArm(shN, na, 16.5, 15.5);
      const up = reach(shN, add(hc, 4.4, -3.8 + Math.sin(c.react * 6) * 0.3), 16.5, 15.5, 1);
      const nA: [Vec, Vec, Vec] = [shN, L2(sw[1], up[1], sal), L2(sw[2], up[2], sal)];
      nearArm.draw(nA, [0.2, 0.5]);
      nearSleeve.set(sleeveD(shN, nA[1], 0.42, 2.9));
      nearHand.set(E(nA[2], 2.1, 1.8));
    },
  };
};

// ============================================================== 5. woman with a polka-dot parasol
// Long blue dress with white dots (shuffle gait: short, low steps), copper hair in a low bun.
// The parasol rests on her shoulder; its tilt is a spring pushed by her steps and the pointer
// wind. After dusk she carries a lantern on a short pole instead. Poke: she stops and twirls it.
const parasol: Factory = (R) => {
  const G = gait({ kind: 'shuffle', period: 0.95, stride: 16 });
  const skin = 'skin1';
  const canopyG = mk('g', {}, R.back.g);
  const cp: CPlane = { g: canopyG, occ: mk('g', {}, canopyG), wash: mk('g', { filter: 'url(#wash-char)' }, canopyG), ink: mk('g', {}, canopyG) };
  const canopy = fill(cp, 'tfParasol', PEN);
  const dots = wsh(cp, 'tfDot');
  const ribs = pn(cp, DET * 0.8);
  const ferrule = bl(cp);
  const farArm = cLimb(R.back.ink, 3.3, PEN, 'tfDress');
  const farHand = fill(R.back, skin, DET);
  const lg = legs(R, 3.8, null);
  const dress = fill(R.body, 'tfDress', PEN);
  const dDots = wsh(R.body, 'tfDot');
  const dLines = pn(R.body, DET);
  const neck = cLimb(R.body.ink, 3.4, PEN, skin);
  const head = fill(R.body, skin, PEN);
  const hair = fill(R.body, 'hairRed', PEN * 0.9);
  const bun = fill(R.body, 'hairRed', PEN * 0.9);
  const shaft = pn(R.front, PEN * 0.85);
  const lan = lantern(R.front.g, R.glow);
  const nearArm = cLimb(R.front.ink, 3.3, PEN, 'tfDress');
  const nearHand = fill(R.front, skin, DET);
  const tilt = spring(26, 4), aS = spring(60, 9), lp = pendulum(12, 1.1);
  let spin = 0;
  return {
    gait: G, reactDur: 2.6, stopFor: [0, 2.2],
    draw(c) {
      const { p, b, dt, go } = c;
      const H: Vec = [40, p.hip[1] - b];
      const tw = c.react >= 0 ? env(c.react, 0.3, 0.4, 2.4, 0.5) : 0;
      const T = mkT(H, b, 1.5 * go);
      lg.draw(p);
      // dress to the ankle, opening into an A with the stride
      const fr = p.feet[p.front], rr = p.feet[1 - p.front];
      const hemY = 113.2;
      const fx = Math.max(fr.ankle[0] + 4.4, 47.6), bx = Math.min(rr.ankle[0] - 3, 31.2);
      const kx = Math.max(fr.knee[0] + 2.8, 47);
      dress.set(`M${pt2(T([37, 45.2]))} Q${pt2(T([41.4, 43.8]))} ${pt2(T([45, 45.4]))} Q${pt2(T([47.6, 50]))} ${pt2(T([46.4, 56]))} Q${pt2(T([45.4, 62]))} ${pt2(T([46, 66]))} Q${f(kx)} ${f(fr.knee[1] - 6)} ${f(kx)} ${f(fr.knee[1] + 1)} Q${f(fx - 0.6)} ${f(hemY - 6)} ${f(fx)} ${f(hemY)} Q${f(lerp(fx, bx, 0.5))} ${f(hemY + 1.2)} ${f(bx)} ${f(hemY)} Q${f(31.6)} ${f(86 + b * 0.5)} ${pt2(T([34.6, 66]))} Q${pt2(T([34.4, 60]))} ${pt2(T([35, 55]))} Q${pt2(T([34.2, 48.6]))} ${pt2(T([37, 45.2]))}Z`);
      dDots.setAttribute('d', [[38, 52], [43, 49], [42, 60], [37, 70], [43, 76], [38, 86], [44, 92], [40, 102], [35, 96], [45, 106]].map(([x, y]) => E(T([x, y]), 0.9, 0.8)).join(' '));
      dLines.setAttribute('d', `M${pt2(T([34.8, 64.6]))} Q${pt2(T([40.4, 66]))} ${pt2(T([46, 64.8]))} M${f(rr.knee[0] + 1)} ${f(rr.knee[1] - 3)} Q${f(rr.knee[0] - 0.2)} ${f(rr.knee[1] + 8)} ${f(Math.max(bx + 3, rr.ankle[0] + 1))} ${f(hemY - 0.4)}`);
      neck.draw([T([41.2, 45]), T([41.8, 39.8])], [0.2, 0.2]);
      const hc = T([42.6, 34.6]);
      head.set(E(hc, 4.8, 5.6));
      hair.set(`M${pt2(add(hc, 4.4, -2.6))} Q${pt2(add(hc, 3.4, -7))} ${pt2(add(hc, -1.6, -6.4))} Q${pt2(add(hc, -6.2, -5))} ${pt2(add(hc, -5.4, 1.6))} Q${pt2(add(hc, -4.2, 3))} ${pt2(add(hc, -3, 1.6))} Q${pt2(add(hc, -1.4, -2.6))} ${pt2(add(hc, 4.4, -2.6))}Z`);
      bun.set(E(add(hc, -5.6, 1.4), 2.8, 2.6));
      // far arm swings
      const fa = aS.step(-c.swing * 12 * go, dt);
      const fA = swingArm(T([38.6, 46.6]), fa, 15.5, 15);
      farArm.draw(fA, [0.2, 0.5]); farHand.set(E(fA[2], 1.8, 1.6));
      // near hand holds the shaft in front of the chest
      const shN = T([42.4, 46.6]);
      const hand: Vec = T([47.8, 62 - tw * 2]);
      const nA = reach(shN, hand, 15, 14, -1);
      nearArm.draw(nA, [0.2, 0.5]);
      nearHand.set(E(hand, 1.9, 1.7));
      const lit = litOf(c.lamp);
      const night = lit > 0.02;
      canopyG.style.display = night ? 'none' : '';
      lan.hide(!night);
      if (!night) {
        const ta = tilt.step(-26 + Math.sin(c.ph * Math.PI * 4) * 3 * go - c.wind * 9 + tw * 10, dt);
        const apex = add(hand, Math.sin(ta * RAD) * 44, -Math.cos(ta * RAD) * 44);
        shaft.setAttribute('d', `M${pt2(add(hand, -Math.sin(ta * RAD) * 5, Math.cos(ta * RAD) * 5))} L${pt2(apex)}`);
        spin += (tw * 9 + 0.2) * dt;
        const C = (x: number, y: number): Vec => rot(add(apex, x, y), apex, ta);
        canopy.set(`M${pt2(C(-24, 11))} Q${pt2(C(-22, -1.6))} ${pt2(C(0, -3.6))} Q${pt2(C(22, -1.6))} ${pt2(C(24, 11))} Q${pt2(C(20, 8.6))} ${pt2(C(16, 10.4))} Q${pt2(C(12, 8.4))} ${pt2(C(8, 10))} Q${pt2(C(4, 8.2))} ${pt2(C(0, 9.8))} Q${pt2(C(-4, 8.2))} ${pt2(C(-8, 10))} Q${pt2(C(-12, 8.4))} ${pt2(C(-16, 10.4))} Q${pt2(C(-20, 8.6))} ${pt2(C(-24, 11))}Z`);
        const rib: string[] = [];
        for (let k = 0; k < 7; k++) { const u = ((k / 6 + spin * 0.16) % 1 + 1) % 1; const xx = -24 * Math.cos(Math.PI * u); rib.push(`M${pt2(C(0, -3.2))} Q${pt2(C(xx * 0.6, 1 - Math.abs(xx) * 0.06))} ${pt2(C(xx, 9.6 - Math.abs(xx) * 0.06 + (Math.abs(xx) > 22 ? 1 : 0)))}`); }
        ribs.setAttribute('d', rib.join(''));
        const dd: string[] = [];
        for (let k = 0; k < 9; k++) { const u = ((k / 9 + spin * 0.16) % 1 + 1) % 1; const xx = -20 * Math.cos(Math.PI * u), yy = 2 + (k % 3) * 2.4 + Math.abs(xx) * 0.06; if (Math.abs(xx) < 19) dd.push(E(C(xx, yy), 1.3 * Math.sin(Math.PI * u) + 0.3, 1.1)); }
        dots.setAttribute('d', dd.join(' '));
        ferrule.setAttribute('d', `M${pt2(C(-0.9, -3.4))} L${pt2(C(0, -7))} L${pt2(C(0.9, -3.4))}Z`);
      } else {
        const tip = add(hand, 13, -10);
        shaft.setAttribute('d', `M${pt2(add(hand, -1, 1))} Q${pt2(add(hand, 7, -7))} ${pt2(tip)}`);
        const ang = lp.step(-Math.sin(c.ph * Math.PI * 4) * 1.6 * go - c.wind * 0.5, dt);
        lan.draw(tip, ang, lit, c.clock, c.toW, 0.8);
      }
    },
  };
};

// ============================================================== 6. fisherman
// Yellow oilskin to the knee, sou'wester, green wellies, white beard. Rod over his far shoulder
// (the tip flexes on a spring, the line and float hang on a pendulum); a bucket with a fish tail in
// his near hand on its own pendulum. Poke: he stops and lifts the bucket to show off the catch.
const fisher: Factory = (R) => {
  const G = gait({ kind: 'walk', period: 1.06, stride: 21, lift: 3 });
  const skin = 'skin2';
  const rod = pn(R.back, PEN * 0.8);
  const line = pn(R.back, DET * 0.6);
  const float = fill(R.back, 'roof', DET);
  const farArm = cLimb(R.back.ink, 3.9, PEN, 'tfSlicker');
  const farHand = fill(R.back, skin, DET);
  const lg = legs(R, 5, 'tfBoot', { colour: 'tfBoot', h: 2, len: 5.4 });
  const coat = fill(R.body, 'tfSlicker', PEN);
  const coatLines = pn(R.body, DET);
  const toggles = bl(R.body);
  const head = fill(R.body, skin, PEN);
  const beard = fill(R.body, 'tfDot', PEN * 0.8);
  const hat = fill(R.body, 'tfSlicker', PEN);
  const hatLine = pn(R.body, DET);
  const fishTail = fill(R.front, 'tfFish', DET);
  const bucket = fill(R.front, 'tfBucket', PEN);
  const bucketLines = pn(R.front, DET);
  const nearArm = cLimb(R.front.ink, 3.9, PEN, 'tfSlicker');
  const nearHand = fill(R.front, skin, DET);
  const flex = spring(60, 5), lp = pendulum(9, 0.9), bp = pendulum(16, 1.6), aS = spring(60, 9);
  return {
    gait: G, reactDur: 2.8, stopFor: [0, 2.4],
    draw(c) {
      const { p, b, dt, go } = c;
      const H: Vec = [40, p.hip[1] - b];
      const T = mkT(H, b, 2 * go);
      lg.draw(p);
      const show = c.react >= 0 ? env(c.react, 0.35, 0.5, 2.5, 0.5) : 0;
      // rod over the far shoulder; tip flexes with the bob
      const fl = flex.step(-b * 2.4, dt);
      const butt = T([47.4, 58]), sh = T([38, 44]);
      const dx = sh[0] - butt[0], dy = sh[1] - butt[1], l = Math.hypot(dx, dy);
      const tip: Vec = [butt[0] + (dx / l) * 62, butt[1] + (dy / l) * 62 + fl];
      const mid: Vec = [butt[0] + (dx / l) * 38, butt[1] + (dy / l) * 38 - 1];
      rod.setAttribute('d', `M${pt2(butt)} Q${pt2(mid)} ${pt2(tip)}`);
      const la = lp.step(-Math.cos(c.ph * Math.PI * 4) * 1.2 * go - c.wind * 0.8, dt);
      const fp = hang(tip, 14, la * 57.3);
      line.setAttribute('d', `M${pt2(tip)} L${pt2(fp)}`);
      float.set(`${E(add(fp, 0, 1.6), 1.4, 2)}`);
      const shF = T([38.8, 47]);
      farArm.draw(reach(shF, butt, 15.5, 14.5, -1), [0.2, 0.5]);
      farHand.set(E(butt, 2, 1.8));
      // oilskin to the knee, front edge over the forward knee
      const fr = p.feet[p.front];
      const hemY = 97 + b * 0.3;
      const fx = Math.max(legX(p.hip, fr.knee, fr.ankle, hemY) + 4, 48);
      const kx = Math.max(fr.knee[0] + 3.2, 48);
      coat.set(`M${pt2(T([36, 45.6]))} Q${pt2(T([41.6, 43.8]))} ${pt2(T([46.4, 45.6]))} Q${pt2(T([49, 52]))} ${pt2(T([48.6, 62]))} Q${pt2(T([48.4, 70]))} ${f(kx)} ${f(Math.min(fr.knee[1] - 4, 88))} Q${f(fx + 0.4)} ${f(hemY - 4)} ${f(fx)} ${f(hemY)} Q${f(lerp(fx, 31, 0.5))} ${f(hemY + 1.6)} ${f(31)} ${f(hemY - 0.4)} Q${f(31.6)} ${f(80 + b)} ${pt2(T([33, 62]))} Q${pt2(T([32.8, 50]))} ${pt2(T([36, 45.6]))}Z`);
      coatLines.setAttribute('d', `M${pt2(T([46.6, 46.4]))} Q${pt2(T([47.6, 60]))} ${f(Math.min(kx - 1, fx - 1.4))} ${f(hemY - 0.6)} M${pt2(T([34, 70]))} L${pt2(T([42, 70.4]))}`);
      toggles.setAttribute('d', [52, 58, 64].map((y) => E(T([47.6, y]), 0.7, 0.6)).join(' '));
      const hc = T([43, 35.4]);
      head.set(E(hc, 5, 5.6));
      beard.set(`M${pt2(add(hc, 4.8, 2.6))} Q${pt2(add(hc, 6, 6.6))} ${pt2(add(hc, 2.6, 8))} Q${pt2(add(hc, -0.6, 7.6))} ${pt2(add(hc, -2.6, 4.4))} Q${pt2(add(hc, 0.6, 5.4))} ${pt2(add(hc, 2.6, 4))} Q${pt2(add(hc, 3.8, 3.4))} ${pt2(add(hc, 4.8, 2.6))}Z`);
      hat.set(`M${pt2(add(hc, -9, 2.4))} Q${pt2(add(hc, -6.4, -1))} ${pt2(add(hc, -5.4, -4))} Q${pt2(add(hc, -4.6, -8.8))} ${pt2(add(hc, 0.4, -8.6))} Q${pt2(add(hc, 5.4, -8.2))} ${pt2(add(hc, 5.6, -3.4))} Q${pt2(add(hc, 8.4, -2.8))} ${pt2(add(hc, 8.8, -1.6))} Q${pt2(add(hc, 2, -2.6))} ${pt2(add(hc, -3.6, -1.6))} Q${pt2(add(hc, -6, 0.8))} ${pt2(add(hc, -9, 2.4))}Z`);
      hatLine.setAttribute('d', `M${pt2(add(hc, -5.4, -4))} Q${pt2(add(hc, 0, -5))} ${pt2(add(hc, 5.6, -3.4))}`);
      // near arm: the bucket (swinging), or lifted to show the fish
      const na = aS.step(c.swing * 10 * go, dt);
      const shN = T([43, 47.6]);
      const sw = swingArm(shN, na, 16.5, 15.5, 10);
      const upH: Vec = T([55, 52]);
      const up = reach(shN, upH, 16.5, 15.5, -1);
      const nA: [Vec, Vec, Vec] = [shN, L2(sw[1], up[1], show), L2(sw[2], up[2], show)];
      const ba = bp.step(-Math.cos(c.ph * Math.PI * 4) * 2.2 * go - c.wind * 0.3, dt) * (1 - show);
      const h = nA[2];
      const BR = (x: number, y: number): Vec => rot(add(h, x, y), h, -ba * 57.3);
      const flap = show * Math.sin(c.clock * 18) * 12 + Math.sin(c.clock * 2.3) * 3;
      const tb = BR(0.6, 3.6);
      const TR = (x: number, y: number): Vec => rot(add(tb, x, y), tb, flap - 20);
      fishTail.set(`M${pt2(TR(-1, 1))} Q${pt2(TR(-1.4, -4))} ${pt2(TR(-4, -7))} Q${pt2(TR(-0.6, -6))} ${pt2(TR(0.4, -4.6))} Q${pt2(TR(1.8, -6.6))} ${pt2(TR(4.6, -6.6))} Q${pt2(TR(1.8, -3.6))} ${pt2(TR(1.4, 1))}Z`);
      bucket.set(`M${pt2(BR(-5.2, 3.6))} L${pt2(BR(5.2, 3.6))} L${pt2(BR(4.2, 12.6))} Q${pt2(BR(0, 13.6))} ${pt2(BR(-4.2, 12.6))}Z`);
      bucketLines.setAttribute('d', `M${pt2(BR(-5, 3.6))} Q${pt2(BR(0, -3.4))} ${pt2(BR(5, 3.6))} M${pt2(BR(-4.8, 6.4))} Q${pt2(BR(0, 7.2))} ${pt2(BR(4.8, 6.4))}`);
      nearArm.draw(nA, [0.2, 0.5]);
      nearHand.set(E(h, 2, 1.8));
    },
  };
};

// ============================================================== 7. accordion player
// Plum waistcoat over a white shirt, bowler hat, red neckerchief, a strolling walk. The bellows
// breathe in and out as he plays and little notes drift up. Poke: he stops, stretches the
// bellows wide for a flourish (a burst of notes) and bows.
const accordion: Factory = (R) => {
  const G = gait({ kind: 'walk', period: 1.2, stride: 18, lift: 3.2 });
  const skin = 'skin3';
  const farArm = cLimb(R.back.ink, 3.7, PEN, 'tfShirt');
  const lg = legs(R, 4.6, 'hairBrown');
  const shirt = fill(R.body, 'tfShirt', PEN);
  const vest = fill(R.body, 'tfVest', PEN);
  const vestLines = pn(R.body, DET);
  const buttons = bl(R.body);
  const neck = cLimb(R.body.ink, 3.8, PEN, skin);
  const hanky = fill(R.body, 'tfHanky', DET);
  const head = fill(R.body, skin, PEN);
  const hair = bl(R.body);
  const hat = bl(R.body);
  const hatBand = mk('path', { style: 'stroke:var(--c-tfHanky)', 'stroke-width': 0.9, fill: 'none' }, R.body.ink);
  const farHand = fill(R.front, skin, DET);
  const boxB = fill(R.front, 'tfAccord', PEN * 0.9);
  const bellows = fill(R.front, 'tfBellows', PEN * 0.8);
  const folds = pn(R.front, DET * 0.8);
  const boxF = fill(R.front, 'tfAccord', PEN * 0.9);
  const keys = mk('path', { style: 'fill:var(--c-tfDot)' }, R.front.ink);
  const nearArm = cLimb(R.front.ink, 3.7, PEN, 'tfShirt');
  const nearHand = fill(R.front, skin, DET);
  const notes = Array.from({ length: 5 }, () => bl(R.front));
  const play = spring(20, 4);
  return {
    gait: G, reactDur: 3, stopFor: [0, 2.6],
    draw(c) {
      const { p, b, dt, go } = c;
      const H: Vec = [40, p.hip[1] - b];
      const fl = c.react >= 0 ? env(c.react, 0.3, 0.6, 2.8, 0.5) : 0;
      const bow = c.react >= 0 ? env(c.react, 1.4, 0.5, 2.6, 0.6) : 0;
      const T = mkT(H, b, 2 + Math.sin(c.ph * Math.PI * 2) * 2 * go + bow * 22);
      lg.draw(p);
      const sh: Vec[] = [T([34.6, 74]), T([33.8, 62]), T([34.6, 50]), T([37.4, 45.4]), T([41.8, 44.6]), T([46, 45.8]), T([48.2, 52]), T([47.6, 63]), T([46.6, 74])];
      shirt.set(closedSmooth(sh));
      vest.set(closedSmooth([T([34.8, 75.6]), T([34, 62]), T([35, 50]), T([37.8, 46]), T([41, 46]), T([44.8, 54]), T([46.8, 62]), T([47.2, 70]), T([45, 76.4])]));
      vestLines.setAttribute('d', `M${pt2(T([41, 46.4]))} L${pt2(T([45.4, 56]))} M${pt2(T([36, 66]))} l4 0.2`);
      buttons.setAttribute('d', [60, 65, 70].map((y) => E(T([46.4, y]), 0.6, 0.6)).join(' '));
      neck.draw([T([41.4, 45.4]), T([42, 40])], [0.2, 0.2]);
      const hc = T([42.8, 35]);
      hanky.set(`M${pt2(T([39, 44.6]))} Q${pt2(T([42.6, 47.6]))} ${pt2(T([46, 44.8]))} L${pt2(T([45.6, 50.4]))} L${pt2(T([43.6, 46.8]))}Z`);
      head.set(E(hc, 4.9, 5.7));
      hair.setAttribute('d', `M${pt2(add(hc, -4.8, -2))} Q${pt2(add(hc, -6, 2.6))} ${pt2(add(hc, -3.6, 4.6))} Q${pt2(add(hc, -3.2, 1))} ${pt2(add(hc, -2.4, -1.6))}Z M${pt2(add(hc, 2.4, -2.2))} q1.2 1.6 1.8 2.6 l0.6 -2.6Z`);
      const hb = add(hc, 0, -2.2 - bow * 0.4);
      hat.setAttribute('d', `M${pt2(add(hb, -7.4, 0.4))} Q${pt2(add(hb, 0, -1.6))} ${pt2(add(hb, 7.6, 0))} Q${pt2(add(hb, 7.6, 1.2))} ${pt2(add(hb, 4.6, 0.8))} Q${pt2(add(hb, 5.4, -6.8))} ${pt2(add(hb, 0, -7))} Q${pt2(add(hb, -5.2, -6.8))} ${pt2(add(hb, -4.6, 0.8))} Q${pt2(add(hb, -7, 1.6))} ${pt2(add(hb, -7.4, 0.4))}Z`);
      hatBand.setAttribute('d', `M${pt2(add(hb, -4.6, -1.2))} Q${pt2(add(hb, 0, -2))} ${pt2(add(hb, 4.8, -1.2))}`);
      // the accordion in front of the chest: back box against the chest, bellows, front box
      const pw = play.step(0.5 + 0.5 * Math.sin(c.clock * 2.4) + fl * 1.6, dt);
      const w = 3 + pw * 7;
      const ac = T([49.4, 60]);
      const A = (x: number, y: number): Vec => rot(add(ac, x, y), ac, -6 + bow * 10);
      boxB.set(`M${pt2(A(-1, -8))} L${pt2(A(3, -8))} L${pt2(A(3, 8))} L${pt2(A(-1, 8))}Z`);
      bellows.set(`M${pt2(A(3, -7))} L${pt2(A(3 + w, -7))} L${pt2(A(3 + w, 7))} L${pt2(A(3, 7))}Z`, '');
      const fd: string[] = [];
      const nF = 5;
      for (let k = 0; k <= nF; k++) { const x = 3 + (w * k) / nF; fd.push(`M${pt2(A(x, -7))} L${pt2(A(x + (k < nF ? w / nF / 2 : 0), 0))} L${pt2(A(x, 7))}`); }
      fd.push(`M${pt2(A(3, -7))} L${pt2(A(3 + w, -7))} M${pt2(A(3, 7))} L${pt2(A(3 + w, 7))}`);
      folds.setAttribute('d', fd.join(''));
      boxF.set(`M${pt2(A(3 + w, -8))} L${pt2(A(7.4 + w, -8))} L${pt2(A(7.4 + w, 8))} L${pt2(A(3 + w, 8))}Z`);
      keys.setAttribute('d', [-5, -2, 1, 4].map((y) => E(A(5.2 + w, y), 0.8, 0.8)).join(' '));
      const hB = A(1, -2), hF = A(5.2 + w, 2);
      const shF = T([38.8, 47.4]), shN = T([42.8, 47.6]);
      farArm.draw(reach(shF, hB, 15, 14, -1), [0.2, 0.5]);
      farHand.set(E(hB, 1.9, 1.7));
      nearArm.draw(reach(shN, hF, 15.5, 14.5, -1), [0.2, 0.5]);
      nearHand.set(E(hF, 2, 1.8));
      // notes drift up from the bellows (more in the flourish)
      notes.forEach((n, k) => {
        const rate = 0.45 + fl * 1.2;
        const age = ((c.clock * rate + k / notes.length) % 1 + 1) % 1;
        const show = k < 2 || fl > 0.2 ? 1 : 0;
        const o = Math.sin(Math.PI * age) * show;
        const pos = A(5 + w * 0.5 + age * 10 + Math.sin(age * 9 + k) * 2, -12 - age * 26);
        n.setAttribute('d', notePath(pos, 0.9));
        n.setAttribute('opacity', f(o * 0.85));
      });
    },
  };
};

// ============================================================== 8. mother pushing a pram
// Moss-green coat, red beret, long brown hair on a spring. The pram rolls on two spoked wheels
// whose angle is distance / radius. After dusk a small lantern hangs from the hood.
// Poke: she stops and rocks the pram back and forth (the wheels turn with it).
const pram: Factory = (R) => {
  const G = gait({ kind: 'walk', period: 1.02, stride: 20, lift: 3 });
  const skin = 'skin2';
  const hairB = fill(R.back, 'hairBrown', PEN * 0.9);
  const farArm = cLimb(R.back.ink, 3.6, PEN, 'tfCoat');
  const lg = legs(R, 3.9, 'navy');
  const coat = fill(R.body, 'tfCoat', PEN);
  const coatLines = pn(R.body, DET);
  const buttons = bl(R.body);
  const neck = cLimb(R.body.ink, 3.4, PEN, skin);
  const head = fill(R.body, skin, PEN);
  const hairF = fill(R.body, 'hairBrown', PEN * 0.9);
  const beret = fill(R.body, 'tfBeret', PEN);
  const wheels = [0, 1].map(() => ({ tyre: fill(R.front, 'tfPram', PEN), rim: pn(R.front, DET * 0.8), spokes: pn(R.front, DET * 0.6), hub: bl(R.front) }));
  const chassis = pn(R.front, PEN * 0.9);
  const body = fill(R.front, 'tfPramBody', PEN);
  const hood = fill(R.front, 'tfPram', PEN);
  const hoodRibs = pn(R.front, DET);
  const blanket = wsh(R.front, 'tfPink');
  const handle = pn(R.front, PEN * 1.1);
  const lan = lantern(R.front.g, R.glow);
  const farHand = fill(R.front, skin, DET);
  const nearArm = cLimb(R.front.ink, 3.6, PEN, 'tfCoat');
  const nearHand = fill(R.front, skin, DET);
  const hs = spring(30, 4), lp = pendulum(12, 1.1);
  let prevRock = 0;
  return {
    gait: G, reactDur: 3.2, stopFor: [0, 2.8],
    draw(c) {
      const { p, b, dt, go } = c;
      const H: Vec = [40, p.hip[1] - b];
      const T = mkT(H, b, 6);
      lg.draw(p);
      // pram: rocks forward and back on a poke
      const rk = c.react >= 0 ? env(c.react, 0.5, 0.4, 2.9, 0.4) : 0;
      const ox = Math.sin((c.react - 0.5) * 4.2) * 6 * rk;
      const drx = ox - prevRock; prevRock = ox;
      const dist = c.ph * G.period * G.speed + ox; // figure units rolled
      const WR = 6.4;
      const wc: Vec[] = [[71 + ox, 120 - WR], [93 + ox, 120 - WR]];
      wheels.forEach((w, i) => {
        const cc = wc[i];
        w.tyre.set(`${E(cc, WR, WR)} ${E(cc, WR - 1.6, WR - 1.6)}`, E(cc, WR, WR));
        w.tyre.wash.setAttribute('fill-rule', 'evenodd'); w.tyre.occ.setAttribute('fill-rule', 'evenodd');
        w.rim.setAttribute('d', E(cc, WR - 1.6, WR - 1.6));
        const a = dist / WR, sp: string[] = [];
        for (let k = 0; k < 4; k++) { const q = a + (k * Math.PI) / 4; sp.push(`M${pt2(add(cc, Math.cos(q) * (WR - 1.7), Math.sin(q) * (WR - 1.7)))} L${pt2(add(cc, -Math.cos(q) * (WR - 1.7), -Math.sin(q) * (WR - 1.7)))}`); }
        w.spokes.setAttribute('d', sp.join(''));
        w.hub.setAttribute('d', E(cc, 1.1, 1.1));
      });
      chassis.setAttribute('d', `M${pt2(wc[0])} Q${f(80 + ox)} ${f(104)} ${pt2(wc[1])} M${pt2(wc[0])} L${f(74 + ox)} ${f(103)} M${pt2(wc[1])} L${f(90 + ox)} ${f(103)}`);
      body.set(`M${f(66 + ox)} 88 Q${f(82 + ox)} 90 ${f(99 + ox)} 87 Q${f(99 + ox)} 101 ${f(92 + ox)} 104 L${f(72 + ox)} 104 Q${f(66 + ox)} 100 ${f(66 + ox)} 88Z`);
      blanket.setAttribute('d', `M${f(80 + ox)} 89.2 Q${f(90 + ox)} 86 ${f(97 + ox)} 87.6 Q${f(90 + ox)} 90.6 ${f(80 + ox)} 89.6Z`);
      hood.set(`M${f(65 + ox)} 88.6 Q${f(64 + ox)} 74 ${f(77 + ox)} 73.4 Q${f(84 + ox)} 74 ${f(84 + ox)} 89.4Z`);
      hoodRibs.setAttribute('d', `M${f(66.4 + ox)} 82 Q${f(74 + ox)} 76 ${f(84 + ox)} 82 M${f(71 + ox)} 74.6 Q${f(78 + ox)} 80 ${f(84 + ox)} 89`);
      const grip: Vec = [55 + ox, 73.6];
      handle.setAttribute('d', `M${f(67 + ox)} 89 L${pt2(add(grip, 0.6, 0.2))} q-1.6 -0.6 -1.4 -2`);
      const lit = litOf(c.lamp);
      lan.hide(lit < 0.02);
      if (lit >= 0.02) lan.draw([84.6 + ox, 74.6], lp.step(-drx * 30 - Math.cos(c.ph * Math.PI * 4) * 0.8 * go - c.wind * 0.4, dt), lit, c.clock, c.toW, 0.62);
      // coat to the knee
      const fr = p.feet[p.front];
      const hemY = 96 + b * 0.3;
      const fx = Math.max(legX(p.hip, fr.knee, fr.ankle, hemY) + 3.6, 47.4);
      const kx = Math.max(fr.knee[0] + 3, 47.4);
      coat.set(`M${pt2(T([36.4, 45.4]))} Q${pt2(T([41.6, 43.8]))} ${pt2(T([46.2, 45.6]))} Q${pt2(T([48.4, 52]))} ${pt2(T([47, 62]))} Q${pt2(T([46.4, 68]))} ${f(kx)} ${f(Math.min(fr.knee[1] - 4, 86))} Q${f(fx + 0.4)} ${f(hemY - 4)} ${f(fx)} ${f(hemY)} Q${f(lerp(fx, 31.4, 0.5))} ${f(hemY + 1.4)} ${f(31.4)} ${f(hemY - 0.6)} Q${f(32)} ${f(80)} ${pt2(T([34, 62]))} Q${pt2(T([33.4, 50]))} ${pt2(T([36.4, 45.4]))}Z`);
      coatLines.setAttribute('d', `M${pt2(T([34, 64]))} Q${pt2(T([40, 65.4]))} ${pt2(T([46.4, 64]))} M${pt2(T([45, 66]))} Q${f(kx - 1.6)} ${f(80)} ${f(Math.min(fx - 1.6, kx))} ${f(hemY - 0.4)}`);
      buttons.setAttribute('d', [52, 57, 70].map((y) => E(T([46.4 - (y > 64 ? 0.4 : 0), y]), 0.7, 0.7)).join(' '));
      neck.draw([T([41.2, 45]), T([41.8, 39.8])], [0.2, 0.2]);
      const hc = T([42.6, 34.6]);
      const hl = hs.step(-b * 2 - c.wind * 2 - go * 1.4, dt);
      hairB.set(`M${pt2(add(hc, -1, -5.6))} Q${pt2(add(hc, -6.4, -4.6))} ${pt2(add(hc, -6.6, 2))} Q${pt2(add(hc, -7.6 + hl * 0.3, 9))} ${pt2(add(hc, -6.4 + hl * 0.6, 14))} L${pt2(add(hc, -2 + hl * 0.3, 12))} Q${pt2(add(hc, -2.4, 6))} ${pt2(add(hc, -1, 2))}Z`);
      head.set(E(hc, 4.8, 5.6));
      hairF.set(`M${pt2(add(hc, 4.4, -2.4))} Q${pt2(add(hc, 3.4, -6.6))} ${pt2(add(hc, -1.4, -6.2))} Q${pt2(add(hc, -5.4, -5))} ${pt2(add(hc, -5.4, 0.6))} Q${pt2(add(hc, -4.6, 4))} ${pt2(add(hc, -3, 4.4))} Q${pt2(add(hc, -2, -1.6))} ${pt2(add(hc, 4.4, -2.4))}Z`);
      beret.set(`M${pt2(add(hc, -6.2, -3.4))} Q${pt2(add(hc, -4.6, -9.4))} ${pt2(add(hc, 1.6, -8.6))} Q${pt2(add(hc, 6.4, -7.8))} ${pt2(add(hc, 4.6, -4.6))} Q${pt2(add(hc, -0.4, -3.4))} ${pt2(add(hc, -6.2, -3.4))}Z M${pt2(add(hc, 0.6, -8.4))} l0.6 -1.6`);
      // both hands on the handle
      const shF = T([38.6, 47]), shN = T([42.6, 47.4]);
      const gF = add(grip, -1.2, 0.4);
      farArm.draw(reach(shF, gF, 15.5, 15, -1), [0.2, 0.5]);
      farHand.set(E(gF, 1.8, 1.6));
      nearArm.draw(reach(shN, grip, 15.5, 15, -1), [0.2, 0.5]);
      nearHand.set(E(grip, 2, 1.8));
    },
  };
};

// ============================================================== 9. boy flying a kite
// A boy (short legs, big head, cap on backwards, striped tee, shorts) walks with his near hand up,
// holding the string. The kite flies up and behind him on two springs (pulled by his speed and
// the pointer wind); its tail of bows follows with lag. Poke: the kite loops the loop and he hops.
const kite: Factory = (R) => {
  const G = gait({ kind: 'walk', period: 0.74, stride: 13, lift: 3.4, thigh: 14, shin: 14, ankleY: 118.6, toe: 3 });
  const skin = 'skin1';
  const kiteG = mk('g', {}, R.back.g);
  const kp: CPlane = { g: kiteG, occ: mk('g', {}, kiteG), wash: mk('g', { filter: 'url(#wash-char)' }, kiteG), ink: mk('g', {}, kiteG) };
  const strng = pn(kp, DET * 0.6);
  const tail = pn(kp, DET * 0.7);
  const bows = fill(kp, 'tfKite2', DET * 0.8);
  const kiteA = fill(kp, 'tfKite', PEN * 0.9);
  const kiteB = wsh(kp, 'tfKite2');
  const spars = pn(kp, DET * 0.8);
  const farArm = cLimb(R.back.ink, 3, PEN, skin);
  const farHand = fill(R.back, skin, DET);
  const lg = legs(R, 3.4, skin, { colour: 'navy', h: 1.6, len: 4.2 });
  const shorts = fill(R.body, 'tfShorts', PEN);
  const tee = fill(R.body, 'tfTee', PEN);
  const st = stripes(R.body, 'tfKite', 1.1);
  const teeLine = pn(R.body, PEN);
  const head = fill(R.body, skin, PEN);
  const hair = fill(R.body, 'hairBlond', DET);
  const cap = fill(R.body, 'tfRedCap', PEN);
  const nearArm = cLimb(R.front.ink, 3, PEN, skin);
  const nearSleeve = fill(R.front, 'tfTee', DET * 1.2);
  const nearHand = fill(R.front, skin, DET);
  const kx = spring(6, 2.4, -22), ky = spring(6, 2.4, 2), aS = spring(60, 9), kr = spring(20, 3);
  const tl = Array.from({ length: 5 }, () => [0, 0] as Vec);
  let init = false;
  return {
    gait: G, reactDur: 1.8, stopFor: null,
    hop: (r) => (r > 0.2 && r < 0.7 ? Math.sin(Math.PI * (r - 0.2) / 0.5) * 9 : 0),
    draw(c) {
      const { p, b, dt, go } = c;
      const H: Vec = [40, p.hip[1] - b];
      const T = mkT(H, b, 2);
      lg.draw(p);
      shorts.set(`M${pt2(T([34.4, 86]))} L${pt2(T([46.2, 86]))} L${f(Math.max(p.feet[p.front].knee[0] + 2.6, 46.4))} ${f(98 + b * 0.5)} L${f(40.6)} ${f(98.6 + b)} L${f(39.6)} ${f(94 + b)} L${f(37.6)} ${f(99 + b)} L${f(Math.min(p.feet[1 - p.front].knee[0] - 2.4, 33.4))} ${f(97.4 + b * 0.5)}Z`);
      const teeD = closedSmooth([T([34.4, 89]), T([33.8, 80]), T([35.6, 74.4]), T([40.6, 73.2]), T([45.4, 74.6]), T([47, 80]), T([46.6, 89])]);
      tee.set(teeD, null); st.set(teeD, 74 + b, 90 + b, 30, 50, 3); teeLine.setAttribute('d', teeD);
      const hc = T([42.4, 64]);
      head.set(E(hc, 6, 6.4));
      hair.set(`M${pt2(add(hc, -5.8, 1))} Q${pt2(add(hc, -6.6, 4.6))} ${pt2(add(hc, -4, 5))} Q${pt2(add(hc, -3.2, 2))} ${pt2(add(hc, -2.4, 0.4))}Z M${pt2(add(hc, 5, -2.2))} q1.6 1 1.4 2.4 q-1 -0.6 -2 -0.8Z`);
      cap.set(`M${pt2(add(hc, 5.8, -2))} Q${pt2(add(hc, 6, -8.6))} ${pt2(add(hc, -0.4, -8.4))} Q${pt2(add(hc, -5.6, -8))} ${pt2(add(hc, -6.2, -2.6))} L${pt2(add(hc, -11, -2.2))} Q${pt2(add(hc, -10.6, -0.6))} ${pt2(add(hc, -6, -0.8))} Q${pt2(add(hc, 0, -2))} ${pt2(add(hc, 5.8, -2))}Z`);
      // far arm swings; near hand up holding the string
      const fa = aS.step(-c.swing * 22 * go, dt);
      const fA = swingArm(T([39, 76]), fa, 9, 8.6, 20);
      farArm.draw(fA, [0.2, 0.5]); farHand.set(E(fA[2], 1.6, 1.4));
      const shN = T([42.4, 76.4]);
      const hand: Vec = T([56, 69]);
      const nA = reach(shN, hand, 9.2, 9, -1);
      nearArm.draw(nA, [0.2, 0.5]);
      nearSleeve.set(sleeveD(shN, nA[1], 0.42, 2.4));
      nearHand.set(E(hand, 1.7, 1.5));
      // kite: up and behind, pulled by his walk and the wind; loops on a poke
      const loop = c.react >= 0 ? ease(clamp((c.react - 0.1) / 1.4, 0, 1)) : 0;
      const wob = Math.sin(c.clock * 0.9) * 6 + Math.sin(c.clock * 2.1) * 3;
      const ax = kx.step(-18 - go * 8 - c.wind * 10 + wob, dt), ay = ky.step(4 - Math.abs(c.wind) * 5 + Math.cos(c.clock * 1.3) * 4, dt);
      const la = loop * Math.PI * 2;
      const kc: Vec = [ax + Math.sin(la) * 14, ay - (1 - Math.cos(la)) * 10];
      const tilt = kr.step(-12 + c.wind * 8 + Math.sin(c.clock * 1.7) * 6, dt) + loop * 360;
      const K = (x: number, y: number): Vec => rot(add(kc, x * 1.5, y * 1.5), kc, tilt);
      kiteA.set(`M${pt2(K(0, -11))} L${pt2(K(7.4, -2))} L${pt2(K(0, 9))} L${pt2(K(-7.4, -2))}Z`);
      kiteB.setAttribute('d', `M${pt2(K(0, -11))} L${pt2(K(7.4, -2))} L${pt2(K(0, -2))}Z M${pt2(K(0, 9))} L${pt2(K(-7.4, -2))} L${pt2(K(0, -2))}Z`);
      spars.setAttribute('d', `M${pt2(K(0, -11))} L${pt2(K(0, 9))} M${pt2(K(-7.4, -2))} L${pt2(K(7.4, -2))}`);
      const anchor = K(0, 9);
      if (!init) { tl.forEach((q) => { q[0] = anchor[0]; q[1] = anchor[1] + 8; }); init = true; }
      let prev = anchor;
      tl.forEach((q) => { const tx = prev[0] + 2.4 + c.wind * 1.6, ty = prev[1] + 6.4; q[0] += (tx - q[0]) * Math.min(1, dt * 9); q[1] += (ty - q[1]) * Math.min(1, dt * 9); prev = q; });
      tail.setAttribute('d', openSmooth([anchor, ...tl]));
      bows.set(tl.slice(0, 4).map((q) => `M${pt2(add(q, -2.6, -1.6))} L${pt2(add(q, 2.6, 1.6))} L${pt2(add(q, 2.6, -1.6))} L${pt2(add(q, -2.6, 1.6))}Z`).join(' '));
      const kb = K(0, -1);
      strng.setAttribute('d', `M${pt2(hand)} Q${f(lerp(hand[0], kb[0], 0.5) + 4)} ${f(lerp(hand[1], kb[1], 0.5) + 10)} ${pt2(kb)}`);
    },
  };
};

const FACTORIES: Record<string, Factory> = { baker, oldman, girl, porter, parasol, fisher, accordion, pram, kite };
export const KINDS = Object.keys(FACTORIES);

// ============================================================== the givers (beat 3)
// Three people step out of their doors, walk to their spot on the back lane and hand a wish
// lantern up into Ollo's basket. Their near arm is shared logic: lantern hanging at the side →
// held up high → the lantern leaves the hand on a gentle arc → arm lowers into a wave → rest.
interface GiverParts { arm: Limb; sleeve: Fill | null; hand: Fill; lan: Lantern; lp: ReturnType<typeof pendulum>; prevHand: Vec | null; prevV: number }
function giverParts(R: Rig, armColour: string, skin: string, w = 3.6, sleeveColour: string | null = null): GiverParts {
  const lan = lantern(R.front.g, R.glow);
  const arm = cLimb(R.front.ink, w, PEN, armColour);
  const sleeve = sleeveColour ? fill(R.front, sleeveColour, PEN * 0.9) : null;
  const hand = fill(R.front, skin, DET);
  R.front.g.appendChild(lan.g); // the lantern hangs in front of the hand
  return { arm, sleeve, hand, lan, lp: pendulum(13, 1.4), prevHand: null, prevV: 0 };
}
const mixArm = (a: [Vec, Vec, Vec], b: [Vec, Vec, Vec], k: number): [Vec, Vec, Vec] => [L2(a[0], b[0], k), L2(a[1], b[1], k), L2(a[2], b[2], k)];
function giverArm(c: Ctx, gp: GiverParts, shN: Vec, up: number, lo: number, restDeg: number, size = 1, sleeveW = 2.8) {
  const h = c.hold;
  let a = swingArm(shN, restDeg + c.swing * 5 * c.go, up, lo, 22);
  if (h) {
    a = mixArm(a, swingArm(shN, 164, up, lo, 6), h.raise);
    const wv = Math.sin(c.clock * 8.5);
    a = mixArm(a, swingArm(shN, 146 + wv * 4, up, lo, -30 + wv * 32), h.wave);
  }
  if (c.react >= 0 && !(h && (h.raise > 0.05 || h.wave > 0.05))) {
    // poke: a little wave even when not part of the story
    const k = env(c.react, 0.1, 0.35, 1.8, 0.4), wv = Math.sin(c.react * 9);
    a = mixArm(a, swingArm(shN, 140, up, lo, -24 + wv * 30), k);
  }
  gp.arm.draw(a, [0.2, 0.5]);
  gp.sleeve?.set(sleeveD(shN, a[1], 0.45, sleeveW));
  gp.hand.set(E(a[2], 2 * size, 1.8 * size));
  // the lantern: hangs from the hand on a pendulum, or flies along the hand-off arc
  const hand = a[2];
  const v = gp.prevHand ? (hand[0] - gp.prevHand[0]) / Math.max(c.dt, 1e-3) : 0;
  const acc = (v - gp.prevV) / Math.max(c.dt, 1e-3);
  gp.prevHand = hand; gp.prevV = v;
  const gone = !!h?.gone;
  gp.lan.hide(gone);
  if (gone) return;
  const lit = litOf(c.lamp);
  if (h && h.flight !== null) {
    // gentle arc from the raised hand into the basket (target = basket mouth, figure space)
    const k = smooth(0, 1, h.flight), s0 = 0.8 * size, s1 = 0.5;
    const start = add(swingArm(shN, 164, up, lo, 6)[2], 0.4, 1.2);
    const end: Vec = [h.target[0], h.target[1] - 12 * s1 - 1];
    const ctrl: Vec = [lerp(start[0], end[0], 0.5), Math.min(start[1], end[1]) - 22];
    const top = L2(L2(start, ctrl, k), L2(ctrl, end, k), k);
    gp.lan.draw(top, Math.sin(k * Math.PI * 2) * 0.18, lit, c.clock, c.toW, lerp(s0, s1, k));
  } else {
    const ang = gp.lp.step(clamp(-acc * 0.01, -5, 5) - c.wind * 0.4 - Math.cos(c.ph * Math.PI * 4) * 0.8 * c.go, c.dt);
    gp.lan.draw(add(hand, 0.4, 1.2), ang, lit, c.clock, c.toW, 0.8 * size);
  }
}

// ---- grandmother: shawl, long skirt, grey bun, short shuffling steps, a slight stoop
const grandma: Factory = (R) => {
  const G = gait({ kind: 'shuffle', period: 1.05, duty: 0.66, stride: 12, lift: 1.8 });
  const skin = 'skin1';
  const farArm = cLimb(R.back.ink, 3.4, PEN, 'tfDot');
  const farHand = fill(R.back, skin, DET);
  const lg = legs(R, 3.8, null);
  const skirt = fill(R.body, 'tfSkirtG', PEN);
  const skirtLines = pn(R.body, DET);
  const blouse = fill(R.body, 'tfDot', PEN);
  const shawl = fill(R.body, 'tfShawl', PEN);
  const fringe = pn(R.body, DET * 0.8);
  const head = fill(R.body, skin, PEN);
  const hair = fill(R.body, 'hairGrey', PEN * 0.9);
  const bun = fill(R.body, 'hairGrey', PEN * 0.9);
  const pin = pn(R.body, DET);
  const gp = giverParts(R, 'tfDot', skin, 3.4);
  const aS = spring(60, 9);
  return {
    gait: G, reactDur: 2, stopFor: [0, 1.6],
    draw(c) {
      const { p, b, dt, go } = c;
      const H: Vec = [40, p.hip[1] - b];
      const nod = c.react >= 0 ? env(c.react, 0.1, 0.35, 1.6, 0.4) * 10 : 0;
      const T = mkT(H, b, 7 + nod);
      lg.draw(p);
      const fr = p.feet[p.front], rr = p.feet[1 - p.front];
      const hemY = 114;
      const fx = Math.max(fr.ankle[0] + 4.6, 48.6), bx = Math.min(rr.ankle[0] - 3.4, 30.6);
      const kx = Math.max(fr.knee[0] + 3, 48);
      skirt.set(`M${pt2(T([33.6, 66]))} L${pt2(T([47, 66]))} Q${f(kx)} ${f(fr.knee[1] - 6)} ${f(kx)} ${f(fr.knee[1] + 1)} Q${f(fx - 0.4)} ${f(hemY - 6)} ${f(fx)} ${f(hemY)} Q${f(lerp(fx, bx, 0.5))} ${f(hemY + 1.4)} ${f(bx)} ${f(hemY)} Q${f(31.2)} ${f(86)} ${pt2(T([33.6, 66]))}Z`);
      skirtLines.setAttribute('d', `M${f(rr.knee[0] + 1)} ${f(rr.knee[1] - 3)} Q${f(rr.knee[0] - 0.4)} ${f(rr.knee[1] + 8)} ${f(Math.max(bx + 3, rr.ankle[0] + 1))} ${f(hemY - 0.4)} M${f(lerp(bx, fx, 0.55))} ${f(80 + b)} q0.4 12 0 ${f(hemY - 81)}`);
      blouse.set(closedSmooth([T([34.2, 67]), T([33.6, 56]), T([35.6, 47]), T([41.4, 44.6]), T([46.4, 46.6]), T([48, 54]), T([47.4, 67])]));
      // the shawl: over both shoulders, a point down the back, fringe on its edge
      shawl.set(`M${pt2(T([35, 46.4]))} Q${pt2(T([41, 42.6]))} ${pt2(T([46.6, 46]))} Q${pt2(T([48.6, 51]))} ${pt2(T([47.6, 57]))} Q${pt2(T([42, 58.6]))} ${pt2(T([37.6, 60.6]))} L${pt2(T([33.4, 64]))} Q${pt2(T([32.6, 55]))} ${pt2(T([35, 46.4]))}Z`);
      const fe: string[] = [];
      for (let k = 0; k <= 6; k++) { const q = T([lerp(47.4, 34, k / 6), lerp(57.4, 63.4, k / 6)]); fe.push(`M${pt2(q)} l${f(-0.2)} 2`); }
      fringe.setAttribute('d', fe.join(''));
      const hc = T([43, 36]);
      head.set(E(hc, 4.8, 5.6));
      hair.set(`M${pt2(add(hc, 4.6, -2))} Q${pt2(add(hc, 3.6, -6.6))} ${pt2(add(hc, -1.4, -6.2))} Q${pt2(add(hc, -6, -5))} ${pt2(add(hc, -5.4, 1.4))} Q${pt2(add(hc, -4.4, 2.6))} ${pt2(add(hc, -3, 1))} Q${pt2(add(hc, -1, -2.6))} ${pt2(add(hc, 4.6, -2))}Z`);
      bun.set(E(add(hc, -3.4, -6.6), 3, 2.6, -20));
      pin.setAttribute('d', `M${pt2(add(hc, -6.6, -7))} l5.4 1.2`);
      const fa = aS.step(-c.swing * 8 * go, dt);
      const fA = swingArm(T([38.6, 47.6]), fa, 15, 14.5);
      farArm.draw(fA, [0.2, 0.5]); farHand.set(E(fA[2], 1.8, 1.6));
      giverArm(c, gp, T([42.6, 47.6]), 15, 14.5, 6);
    },
  };
};

// ---- the lantern maker: round belly, apron over a blue shirt, straw boater, grey sideburns
const maker: Factory = (R) => {
  const G = gait({ kind: 'walk', period: 1.08, stride: 19, lift: 3 });
  const skin = 'skin3';
  const farArm = cLimb(R.back.ink, 4, PEN, 'tfShirtB');
  const farHand = fill(R.back, skin, DET);
  const lg = legs(R, 5, 'tfTweed');
  const shirt = fill(R.body, 'tfShirtB', PEN);
  const apron = fill(R.body, 'tfApron', PEN * 0.9);
  const apronLines = pn(R.body, DET);
  const neck = cLimb(R.body.ink, 4.4, PEN, skin);
  const head = fill(R.body, skin, PEN);
  const hair = fill(R.body, 'hairGrey', DET);
  const boater = fill(R.body, 'tfBoater', PEN);
  const band = wsh(R.body, 'tfHanky');
  const boaterLine = pn(R.body, DET);
  const gp = giverParts(R, 'tfShirtB', skin, 4);
  const aS = spring(60, 9);
  return {
    gait: G, reactDur: 2.2, stopFor: [0, 1.8],
    draw(c) {
      const { p, b, dt, go } = c;
      const H: Vec = [40, p.hip[1] - b];
      const tip = c.react >= 0 ? env(c.react, 0.2, 0.4, 1.9, 0.4) : 0;
      const T = mkT(H, b, 1 + tip * 8);
      lg.draw(p);
      // round belly
      shirt.set(closedSmooth([T([34, 76]), T([33, 62]), T([34.4, 50]), T([37.6, 45.4]), T([42, 44.4]), T([46.6, 46]), T([50, 54]), T([52, 63]), T([50, 72]), T([46.4, 77])]));
      const fr = p.feet[p.front];
      const hemY = 92;
      const fx = Math.max(legX(p.hip, fr.knee, fr.ankle, hemY) + 3, 49);
      apron.set(`M${pt2(T([45.6, 50]))} L${pt2(T([49, 51.6]))} Q${pt2(T([52.8, 62]))} ${pt2(T([50.6, 72]))} Q${f(fx + 0.6)} ${f(82 + b)} ${f(fx)} ${f(hemY)} L${f(fx - 9)} ${f(hemY + 0.6)} Q${f(fx - 9.6)} ${f(80 + b)} ${pt2(T([42.4, 72]))} Q${pt2(T([44.6, 60]))} ${pt2(T([45.6, 50]))}Z`);
      apronLines.setAttribute('d', `M${pt2(T([45.8, 50.4]))} L${pt2(T([42.4, 45.4]))} M${pt2(T([42.4, 66]))} L${pt2(T([49.6, 66.4]))} M${f(fx - 7.6)} ${f(79 + b)} l5 0 l0.4 5 l-5 0Z`);
      neck.draw([T([42, 45.4]), T([42.6, 40.2])], [0.2, 0.2]);
      const hc = T([43.2, 35.4]);
      head.set(E(hc, 5.2, 5.8));
      hair.set(`M${pt2(add(hc, -5, -1.6))} Q${pt2(add(hc, -6.2, 2.6))} ${pt2(add(hc, -3.6, 4.6))} Q${pt2(add(hc, -3, 1))} ${pt2(add(hc, -2.6, -1.6))}Z M${pt2(add(hc, 2.6, -1.6))} q1 2.4 0.6 4.4 q-1 -1.6 -1.4 -4Z`);
      // boater: flat crown, wide flat brim, red band; lifts a little on a poke
      const bc = add(hc, 0, -3 - tip * 3.4);
      boater.set(`M${pt2(add(bc, -8.6, 0.4))} Q${pt2(add(bc, 0, -0.8))} ${pt2(add(bc, 8.8, 0.2))} Q${pt2(add(bc, 8.8, 1.4))} ${pt2(add(bc, 5, 1.3))} L${pt2(add(bc, 4.8, -4.6))} Q${pt2(add(bc, 0, -5.4))} ${pt2(add(bc, -4.8, -4.6))} L${pt2(add(bc, -5, 1.3))} Q${pt2(add(bc, -8.6, 1.6))} ${pt2(add(bc, -8.6, 0.4))}Z`);
      band.setAttribute('d', `M${pt2(add(bc, -4.9, -1.6))} L${pt2(add(bc, 4.9, -1.6))} L${pt2(add(bc, 4.9, 0.2))} L${pt2(add(bc, -4.9, 0.2))}Z`);
      boaterLine.setAttribute('d', `M${pt2(add(bc, -4.8, -4.4))} Q${pt2(add(bc, 0, -3.8))} ${pt2(add(bc, 4.8, -4.4))}`);
      const fa = aS.step(-c.swing * 16 * go, dt);
      const fA = swingArm(T([38.6, 47.6]), fa, 16, 15);
      farArm.draw(fA, [0.2, 0.5]); farHand.set(E(fA[2], 2, 1.8));
      giverArm(c, gp, T([43, 48]), 16, 15, 8);
    },
  };
};

// ---- little boy: dungaree shorts over a red jumper, yellow wellies, a blond bowl cut
const littleboy: Factory = (R) => {
  const G = gait({ kind: 'walk', period: 0.6, stride: 9, lift: 3, thigh: 11, shin: 11, ankleY: 118.6, toe: 2.6 });
  const skin = 'skin4';
  const farArm = cLimb(R.back.ink, 2.9, PEN, 'tfJumper');
  const farHand = fill(R.back, skin, DET);
  const lg = legs(R, 3.1, skin, { colour: 'tfScarf', h: 4, len: 3.8 });
  const jumper = fill(R.body, 'tfJumper', PEN);
  const dung = fill(R.body, 'tfDenim', PEN);
  const dungLines = pn(R.body, DET);
  const head = fill(R.body, skin, PEN);
  const hair = fill(R.body, 'hairBlond', PEN * 0.9);
  const gp = giverParts(R, 'tfJumper', skin, 2.9);
  const aS = spring(70, 9);
  return {
    gait: G, reactDur: 1.2, stopFor: null,
    hop: (r) => (r < 0.5 ? Math.sin(Math.PI * r / 0.5) * 9 : 0),
    draw(c) {
      const { p, b, dt, go } = c;
      const H: Vec = [40, p.hip[1] - b];
      const T = mkT(H, b, 2);
      lg.draw(p);
      jumper.set(closedSmooth([T([34.4, 95]), T([33.6, 86]), T([35.4, 80.6]), T([40.6, 79.4]), T([45.4, 80.8]), T([47.2, 87]), T([46.6, 95])]));
      const fr = p.feet[p.front], rr = p.feet[1 - p.front];
      dung.set(`M${pt2(T([42, 86]))} L${pt2(T([46.6, 86.4]))} L${pt2(T([47, 94]))} L${f(Math.max(fr.knee[0] + 2.4, 46.4))} ${f(104 + b * 0.5)} L${f(40.6)} ${f(104.6 + b)} L${f(39.8)} ${f(100.6 + b)} L${f(38.4)} ${f(105 + b)} L${f(Math.min(rr.knee[0] - 2.2, 34.4))} ${f(103.6 + b * 0.5)} L${pt2(T([34.2, 94]))} L${pt2(T([42, 94]))}Z`);
      dungLines.setAttribute('d', `M${pt2(T([42.2, 86.4]))} L${pt2(T([40.8, 80]))} M${pt2(T([44.4, 89.6]))} l1.4 0 M${pt2(T([42.6, 86.6]))} l0 7`);
      const hc = T([42.4, 71]);
      head.set(E(hc, 6.2, 6.6));
      hair.set(`M${pt2(add(hc, 5.6, -1.6))} Q${pt2(add(hc, 5.4, -8))} ${pt2(add(hc, -0.6, -7.6))} Q${pt2(add(hc, -7, -7))} ${pt2(add(hc, -6.6, 1.6))} Q${pt2(add(hc, -5.6, 3.4))} ${pt2(add(hc, -4, 2.4))} Q${pt2(add(hc, -3, -1.6))} ${pt2(add(hc, 0.6, -1.4))} Q${pt2(add(hc, 3.6, -1.6))} ${pt2(add(hc, 5.6, -1.6))}Z`);
      const fa = aS.step(-c.swing * 24 * go, dt);
      const fA = swingArm(T([38.8, 82.4]), fa, 7.2, 7, 20);
      farArm.draw(fA, [0.2, 0.5]); farHand.set(E(fA[2], 1.5, 1.3));
      giverArm(c, gp, T([42.2, 82.6]), 7.4, 7.2, 10, 0.8, 2.2);
    },
  };
};

const GIVER_KINDS = ['littleboy', 'grandma', 'maker'] as const;
const GIVER_F: Record<string, Factory> = { grandma, maker, littleboy };

interface Giver extends Person { update(t: number, P: Frame, basket: Vec): void; visible: boolean }
/** One of the three hand-off givers. Everything about them is a pure function of story t. */
function makeGiver(parent: Element, glow: SVGGElement, i: number, rnd: (a?: number, b?: number) => number): Giver {
  const kind = GIVER_KINDS[i % GIVER_KINDS.length];
  const R = rig(parent, glow, kind);
  const ch = GIVER_F[kind](R, rnd);
  const G = ch.gait;
  const H = HANDOFFS[i];
  const door = DOORS[H.door], stand = GIVERS[i];
  const dir: 1 | -1 = stand >= door ? 1 : -1;
  const D = Math.abs(stand - door);
  const V = G.speed * FS;                       // natural walking speed, scene units / film second
  const sOpen = filmS(H.doorT0), sFull = filmS(H.doorT0 + 0.025), sArr = filmS(H.t0);
  const VM = 1 / (1 - 0.22);                     // peak/average speed of the trapezoid profile
  const sW0 = lerp(sOpen, sFull, 0.4);
  const sW1 = Math.max(sW0 + 0.2, Math.min(sArr - 0.15, sW0 + (D * VM) / V));
  const Dw = Math.min(D, (V * (sW1 - sW0)) / VM); // too far for the time? start closer — never speed the gait up
  const x0 = stand - dir * Dw;
  const ph0 = rnd(0, 1);
  let react = -1, lastClock = 0;
  const hold: Hold = { raise: 0, flight: null, target: [0, 0], gone: false, wave: 0 };
  const g: Giver = {
    g: R.g, x: x0, y: LANES.back, kind, visible: false,
    poke() { if (react < 0) react = 0; },
    update(t, P, basket) {
      const dt = P.dt;
      if (react >= 0) { react += dt; if (react > ch.reactDur) react = -1; }
      lastClock = P.clock;
      g.visible = t >= H.doorT0;
      R.g.style.display = g.visible ? '' : 'none';
      R.glow.style.display = g.visible ? '' : 'none';
      if (!g.visible) return;
      R.g.setAttribute('opacity', f(smooth(H.doorT0, H.doorT0 + 0.008, t)));
      // walk: position from t (film seconds), gait phase from distance so feet stay planted
      const s = filmS(t);
      const u = (s - sW0) / (sW1 - sW0);
      const tr = trap(u);
      const dist = Dw * tr.s;
      g.x = x0 + dir * dist;
      const go = u > 0 && u < 1 ? tr.v : 0;
      const ph = ph0 + dist / FS / (G.speed * G.period);
      const hop = ch.hop && react >= 0 ? ch.hop(react) : 0;
      const Y0 = g.y - hop * FS;
      place(R.g, g.x, Y0, dir, FS);
      const p = G.pose(ph, go);
      // the hand-off
      const span = H.t1 - H.t0;
      hold.raise = ease(clamp((t - H.t0) / (0.28 * span), 0, 1)) * (1 - smooth(H.t1, H.t1 + 0.01, t));
      const fu = (t - (H.t0 + 0.3 * span)) / (0.7 * span);
      hold.gone = fu >= 1;
      hold.wave = env(t, H.t0 + 0.72 * span, 0.15 * span, H.t1 + 0.035, 0.012);
      const toW = (q: Vec): Vec => toScene(g.x, Y0, dir, q[0], q[1], FS);
      const toL = (q: Vec): Vec => [40 + (q[0] - g.x) / (dir * FS), 120 + (q[1] - Y0) / FS];
      hold.flight = fu > 0 && fu < 1 ? fu : null;
      hold.target = toL(basket);
      ch.draw({
        p, go, b: p.bob, ph, dt, clock: P.clock, wind: P.wind * dir, lamp: P.look.dn.lamp, react, dir, x: g.x, y: g.y,
        swing: (p.feet[0].ankle[0] - 40) / (G.stride / 2), toW, toL, hold,
      });
    },
  };
  void lastClock;
  return g;
}

// ------------------------------------------------------------------ the person (ambient walker)
export interface Person { g: SVGGElement; x: number; y: number; poke(): void; kind: string }
interface Walker extends Person { dir: 1 | -1; done: boolean; update(P: Frame): void; remove(): void }
interface Frame { look: Look; clock: number; dt: number; wind: number }

function makeWalker(parent: Element, glow: SVGGElement, kind: string, x: number, y: number, dir: 1 | -1, turnX: number, rnd: (a?: number, b?: number) => number, ph0 = 0): Walker {
  const R = rig(parent, glow, kind);
  const ch = FACTORIES[kind](R, rnd);
  const G = ch.gait;
  let ph = ph0, stop = 0, react = -1, turning = false, tx = turnX;
  const w: Walker = {
    g: R.g, x, y, kind, dir, done: false,
    poke() { if (react < 0) react = 0; },
    remove() { R.g.remove(); R.glow.remove(); },
    update(P) {
      const dt = P.dt;
      if (react >= 0) { react += dt; if (react > ch.reactDur) react = -1; }
      if (!turning && w.dir * (w.x - tx) > 0) turning = true;
      const wantStop = turning || (react >= 0 && !!ch.stopFor && react >= ch.stopFor[0] && react < ch.stopFor[1]);
      stop = clamp(stop + (wantStop ? dt : -dt) * 2.6, 0, 1);
      if (turning && stop >= 1) { w.dir = (-w.dir) as 1 | -1; turning = false; tx = w.dir > 0 ? Infinity : -Infinity; }
      const go = 1 - ease(stop);
      ph += (dt / G.period) * go;
      w.x += w.dir * G.speed * FS * dt * go;
      if (w.x < -330 || w.x > 1226) w.done = true;
      const hop = ch.hop && react >= 0 ? ch.hop(react) : 0;
      place(R.g, w.x, w.y - hop * FS, w.dir, FS);
      const p = G.pose(ph, go);
      const dir = w.dir, X0 = w.x, Y0 = w.y - hop * FS;
      ch.draw({
        p, go, b: p.bob, ph, dt, clock: P.clock, wind: P.wind * dir, lamp: P.look.dn.lamp, react, dir, x: w.x, y: w.y,
        swing: (p.feet[0].ankle[0] - 40) / (G.stride / 2),
        toW: (q) => toScene(X0, Y0, dir, q[0], q[1], FS),
        toL: (q) => [40 + (q[0] - X0) / (dir * FS), 120 + (q[1] - Y0) / FS],
      });
    },
  };
  return w;
}

// ------------------------------------------------------------------ the town
export interface Townsfolk {
  people: Person[];
  draw(P: { t: number; look: Look; clock: number; dt: number; wind: number; basketAt: () => [number, number]; mobile: boolean }): void;
}
export interface TownsfolkDebug extends Townsfolk {
  spawn(kind: string, x: number, lane: keyof typeof LANES, dir: 1 | -1, turnX?: number): Person;
  walkers: Person[];
  givers: Person[];
}

export function createTownsfolk(parent: SVGGElement, mobile: boolean, opts: { ambient?: boolean; seed?: number } = {}): TownsfolkDebug {
  const root = mk('g', { class: 'townsfolk' }, parent);
  const crowd = mk('g', {}, root);
  const glow = mk('g', { class: 'tf-glow', style: 'pointer-events:none' }, root);
  const rnd = seeded(opts.seed ?? 29);
  const walkers: Walker[] = [];
  const ambient = opts.ambient ?? true;
  const lanes = [LANES.back, LANES.mid, LANES.front];
  const add_ = (kind: string, x: number, y: number, dir: 1 | -1, turnX: number) => {
    const w = makeWalker(crowd, glow, kind, x, y + rnd(-1.2, 1.2), dir, turnX, rnd, rnd(0, 1));
    w.g.style.pointerEvents = 'visiblePainted';
    w.g.style.cursor = 'pointer';
    w.g.addEventListener('pointerdown', () => w.poke());
    walkers.push(w);
    return w;
  };
  const turnAt = (lane: number) => (lane === LANES.back ? rnd(760, 1060) : rnd(820, 1100));
  if (ambient) {
    const n = mobile ? 4 : 8;
    for (let i = 0; i < n; i++) {
      const kind = KINDS[i % KINDS.length];
      const lane = lanes[i % 3];
      const x = lerp(40, 1040, (i + rnd(0.1, 0.9)) / n);
      const dir: 1 | -1 = rnd() < 0.5 ? 1 : -1;
      add_(kind, x, lane, dir, dir > 0 ? Math.max(x + 60, turnAt(lane)) : -Infinity);
    }
  }
  const givers = HANDOFFS.map((_, i) => {
    const gv = makeGiver(crowd, glow, i, rnd);
    gv.g.style.pointerEvents = 'visiblePainted'; gv.g.style.cursor = 'pointer';
    gv.g.addEventListener('pointerdown', () => gv.poke());
    return gv;
  });
  let nextSpawn = 3, kindIx = 0;
  const api: TownsfolkDebug = {
    people: [],
    walkers: walkers as Person[],
    givers: givers as Person[],
    spawn(kind, x, lane, dir, turnX = dir > 0 ? 1100 : -Infinity) { return add_(kind, x, LANES[lane], dir, turnX); },
    draw(P) {
      const fr: Frame = { look: P.look, clock: P.clock, dt: P.dt, wind: P.wind };
      if (ambient) {
        nextSpawn -= P.dt;
        const cap = mobile ? 6 : 12;
        if (nextSpawn < 0) {
          nextSpawn = rnd(5, 10) * (mobile ? 1.8 : 1);
          if (walkers.length < cap) { const lane = lanes[Math.floor(rnd(0, 3))]; add_(KINDS[(kindIx++ * 5 + 3) % KINDS.length], -300, lane, 1, turnAt(lane)); }
        }
      }
      for (let i = walkers.length - 1; i >= 0; i--) {
        const w = walkers[i];
        w.update(fr);
        if (w.done) { w.remove(); walkers.splice(i, 1); }
      }
      const bk = P.basketAt();
      givers.forEach((gv) => gv.update(P.t, fr, [bk[0], bk[1]]));
      const alive: Person[] = [...walkers, ...givers.filter((gv) => gv.visible)];
      alive.sort((a, b) => a.y - b.y).forEach((p) => crowd.appendChild(p.g));
      api.people = alive;
    },
  };
  void M;
  return api;
}
