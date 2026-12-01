// ollo.ts — Ollo, the old pelican who carries the wishes.
//
// Drawn in his own figure space (≈95 units tall, feet on y = 120, facing +x, hip over x = 40)
// and placed with place(). Back to front: shadow, legs + webbed feet, the body (tail, egg body,
// tiny wing), the wicker basket, the red saddle blanket, Pip, then neck/head/beak/pouch, then
// Pip's near arm and the pole with its lantern.
//
// Motion:
//  - walk: gait({ kind: 'shuffle' }) slowed and shortened for a heavy bird. The body rides the
//    solved hip height (bob) and rocks toward whichever foot is planted, through a spring —
//    never a free sine. Bird legs: the visible joint bends backwards (the gait knee, mirrored).
//  - swim: body low in the water (clipped at the waterline), feet paddle underneath with a
//    power/recovery stroke, the body surges on each push, bow wave at the chest, wake behind.
//  - sleep: sitting on the dock, head lowered onto the breast, eyes shut, slow breathing.
//  - always: blinks at random intervals, breathes, crest feathers and pouch on springs.
import { NS, f, place, joint, type Vec } from '../lib/ink.ts';
import { gait } from '../lib/gait.ts';
import { spring, pendulum, clamp, lerp, smooth } from '../lib/motion.ts';
import { cplane, fill, pn, bl, wsh, occ, cLimb, rot, M, Q, oval, blinkAt, mk, type CPlane } from './parts.ts';
import { createPip, type Pip } from './pip.ts';
import { we, rng } from '../style/draw.ts';

export type OlloMode = 'walk' | 'swim' | 'sleep';
export interface OlloState {
  x: number; y: number; dir: 1 | -1; scale: number;
  mode: OlloMode;
  /** 0 = walk pose, 1 = swim pose; story blends through the water entry */
  swim?: number;
  /** distance travelled along x in scene units (drives the gait phase so feet stay planted) */
  dist: number;
  /** 0 stopped … 1 walking/swimming at full pace */
  go: number;
  /** lanterns in the basket (0…6, fractional pops the next one in) */
  basket: number;
  /** 0 … 1 lantern light */
  lit: number;
  wind: number;
  /** 0 … 1 asleep (sleep mode blend) */
  sleep?: number;
}

const PEN = 1.1, DET = 0.56;
export const OLLO_GAIT = gait({ kind: 'shuffle', period: 1.25, duty: 0.64, stride: 16, lift: 2.6, heelOff: 9, thigh: 10.5, shin: 10.5, ankleY: 118.4, toe: 7 });
export const SWIM = { period: 1.2, speed: 34, drop: 34 } as const; // figure units/s

let uid = 0;

export interface Ollo {
  g: SVGGElement;
  pip: Pip;
  draw(s: OlloState, clock: number, dt: number): void;
  /** scene position of the hanging lantern (for glow, reflections, lantern hand-off) */
  lanternAt(): Vec;
  /** scene position of the basket mouth */
  basketAt(): Vec;
  /** group that holds everything above the water, for reflections */
  above: SVGGElement;
}

export function createOllo(parent: Element): Ollo {
  const id = `ollo${uid++}`;
  const g = mk('g', { class: 'ollo', 'data-id': id }, parent);
  const r = rng(77);
  const H0: Vec = [40, OLLO_GAIT.ankleY - (OLLO_GAIT.thigh + OLLO_GAIT.shin) * 0.983];

  // ---------------------------------------------------------------- planes
  const shadowP = cplane(g, 'wash-char');
  const shadow = wsh(shadowP, 'shade', 0.38);
  const swimLegsP = cplane(g, 'wash-char');
  swimLegsP.g.setAttribute('opacity', '0.55');
  const legP: [CPlane, CPlane] = [cplane(g), cplane(g)];
  // clip at the waterline when swimming (figure space: water is y = 120)
  const clipId = `${id}-wl`;
  const cp = mk('clipPath', { id: clipId, clipPathUnits: 'userSpaceOnUse' }, g);
  const clipRect = mk('rect', { x: -200, y: -200, width: 500, height: 320 }, cp);
  const under = mk('g', { opacity: 0 }, g); // the submerged body, faint
  const underBody = mk('path', { style: 'fill:var(--c-lakeDk)', opacity: 0.38, filter: 'url(#wash-char)' }, under);
  const wrap = mk('g', {}, g);
  const above = mk('g', {}, wrap);
  const upper = mk('g', {}, above);
  const bodyP = cplane(upper), basketP = cplane(upper), blanketP = cplane(upper);
  const pipBackP = cplane(upper), pipBodyP = cplane(upper), headP = cplane(upper), pipFrontP = cplane(upper), lanternP = cplane(upper);
  const waterP = cplane(g, 'wash-char'); // bow wave, wake (not clipped)

  // ---------------------------------------------------------------- body (static, in upper space)
  const bodyPts: Vec[] = [[5, 70], [12, 63.5], [22, 58.5], [34, 55.6], [46, 56.2], [52, 59], [58, 62.5], [64, 66.5], [69, 75], [69.5, 86], [63, 97], [51, 103.3], [36, 104.2], [22, 100.4], [12, 92.5], [6, 83], [3.6, 75.5]];
  const bodyD = closedSmooth(bodyPts);
  const body = fill(bodyP, 'white', PEN);
  // ink: from the neck front, round the chest and belly to the tail and up to where the blanket starts
  body.set(bodyD, openSmooth([[63.5, 66.2], [69, 75], [69.5, 86], [63, 97], [51, 103.3], [36, 104.2], [22, 100.4], [12, 92.5], [6, 83], [3.6, 75.5], [5, 70], [10, 65.2], [15, 62.3]]));
  underBody.setAttribute('d', bodyD);
  // shading: a cool wash along the belly and under the tail (white is the paper left bare)
  wsh(bodyP, 'shade', 0.75).setAttribute('d', closedSmooth([[68, 84], [64, 95], [51, 102.6], [36, 103.6], [22, 99.8], [12, 92], [7, 85], [18, 92], [34, 96.5], [50, 95.5], [62, 89]]));
  // tail feathers
  const tail = fill(bodyP, 'white', PEN);
  tail.set(`M8 68 Q1 64 -3.5 66.5 Q0.5 68.4 -2.8 70.6 Q2 72 -1 74.6 Q4 75.4 6.5 74Z`, `M8 68 Q1 64 -3.5 66.5 Q0.5 68.4 -2.8 70.6 Q2 72 -1 74.6 Q4 75.4 6.5 74`);
  // feather marks on the breast and belly, sparse
  pn(bodyP, DET).setAttribute('d', 'M60 80 q1.4 1.6 2.8 0 M55 88 q1.4 1.6 2.8 0 M62.5 89.5 q1.3 1.4 2.6 0 M48 95 q1.4 1.6 2.8 0 M30 97.5 q1.4 1.5 2.8 0 M64 72.5 q1 1.2 2 0');
  // tiny folded wing low on the flank, black primary tips crossing toward the tail
  const wing = fill(bodyP, 'white', PEN);
  // top edge tucks under the blanket hem; the lower edge is a row of soft feather scallops
  const wingD = 'M52.5 76.5 Q34 74 13 79.4 Q11.4 81.8 14.4 83 Q17 85.4 20.4 84.6 Q23 87.4 27 86.4 Q30.4 88.6 34.4 87.4 Q38.4 89 42.2 87.2 Q46.6 88 49.6 85 Q54 81.6 52.5 76.5Z';
  wing.set(wingD, 'M13 79.4 Q11.4 81.8 14.4 83 Q17 85.4 20.4 84.6 Q23 87.4 27 86.4 Q30.4 88.6 34.4 87.4 Q38.4 89 42.2 87.2 Q46.6 88 49.6 85 Q54 81.6 52.5 76.5');
  wsh(bodyP, 'shade', 0.55).setAttribute('d', 'M14.4 83 Q30 86 49.6 85 Q46.6 88 42.2 87.2 Q38.4 89 34.4 87.4 Q30.4 88.6 27 86.4 Q23 87.4 20.4 84.6 Q17 85.4 14.4 83Z');
  // black primary tips, three separate feathers crossing toward the tail
  bl(bodyP).setAttribute('d', 'M13.4 79.6 Q6.6 80.2 4.4 82.4 Q9.4 82.6 14.2 81.6Z M14.2 81.4 Q8 83.6 6.6 86 Q11.6 85.2 15.6 83.2Z M16.4 83.4 Q11.6 86.6 11 88.6 Q15.4 87 18.6 84.6Z');
  pn(bodyP, DET).setAttribute('d', 'M47 80 Q34 78.6 19 81.6 M40.4 83.4 q1 1.6 0.6 3 M32.6 84 q0.9 1.6 0.4 3 M25 82.8 q0.8 1.6 0.2 2.8');

  // ---------------------------------------------------------------- basket (behind Pip, on the saddle's back end)
  const basketG = mk('g', { transform: 'rotate(-13 20 58)' }, basketP.g);
  const bp: CPlane = { g: basketG, occ: mk('g', {}, basketG), wash: mk('g', { filter: 'url(#wash-char)' }, basketG), ink: mk('g', {}, basketG) };
  const bLanterns = Array.from({ length: 6 }, (_, i) => {
    const lg = mk('g', {}, bp.wash.parentNode as Element);
    return { i, g: lg, x: 14.5 + (i % 3) * 5 + (i >= 3 ? 2.5 : 0), y: i >= 3 ? 44 : 47.5 };
  });
  const bLanternP = bLanterns.map((L) => {
    const lp: CPlane = { g: L.g, occ: mk('g', {}, L.g), wash: mk('g', { filter: 'url(#wash-char)' }, L.g), ink: mk('g', {}, L.g) };
    const body_ = fill(lp, 'lantern', DET * 1.2);
    body_.set(we(0, 0, 2.9, 3.4, r, 0.04, 8));
    pn(lp, DET * 0.8).setAttribute('d', 'M0 -3.3 Q-1.6 0 0 3.3 M0 -3.3 Q1.6 0 0 3.3');
    bl(lp).setAttribute('d', 'M-1.6 -3.2 h3.2 v-1 h-3.2Z M-1.4 3.1 h2.8 v0.9 h-2.8Z');
    return lp;
  });
  // move basket lantern groups after the basket body's back rim but before the front: simplest is
  // draw the basket body after the lanterns, with its top edge as the front rim
  const basketBody = fill(bp, 'wood', PEN);
  const bTop = 47.5, bBot = 59.5;
  basketBody.set(`M11.8 ${bTop} Q20 ${bTop + 1.6} 28.2 ${bTop} L27 ${bBot - 2} Q26.4 ${bBot} 24 ${bBot} L16 ${bBot} Q13.6 ${bBot} 13 ${bBot - 2}Z`);
  const wick: string[] = [];
  for (let y = bTop + 3.2; y < bBot - 1; y += 2.6) wick.push(`M${f(12.6 + (y - bTop) * 0.09)} ${f(y)} Q20 ${f(y + 1.1)} ${f(27.4 - (y - bTop) * 0.09)} ${f(y)}`);
  for (let x = 14.5; x < 27; x += 2.6) wick.push(`M${f(x)} ${f(bTop + 1.4)} q0.3 5 ${f((x - 20) * 0.08)} ${f(bBot - bTop - 2.2)}`);
  pn(bp, DET * 0.7).setAttribute('d', wick.join(' '));
  const rim = fill(bp, 'woodDk', DET * 1.3);
  rim.set(`M11.4 ${bTop - 0.9} Q20 ${bTop + 0.7} 28.6 ${bTop - 0.9} L28.4 ${bTop + 1.1} Q20 ${bTop + 2.7} 11.6 ${bTop + 1.1}Z`);
  // the basket body is a later sibling than the lanterns? reorder: lanterns first, then basket
  bLanterns.forEach((L) => basketG.insertBefore(L.g, bp.occ));

  // ---------------------------------------------------------------- saddle blanket
  const hemPts: Vec[] = [];
  const hem0: Vec = [53.6, 76.5], hem1: Vec = [16.2, 78.4];
  for (let i = 0; i <= 6; i++) hemPts.push([lerp(hem0[0], hem1[0], i / 6), lerp(hem0[1], hem1[1], i / 6) + (i % 2 ? 1.6 : 0)]);
  const blanket = fill(blanketP, 'roof', PEN);
  const blanketD = `M14.6 62.4 Q30 53.8 51 56.4 Q54.8 66 ${f(hem0[0])} ${f(hem0[1])} ` + scallop(hem0, hem1, 6, 1.6) + ` Q12.6 70 14.6 62.4Z`;
  blanket.set(blanketD);
  // yellow trim band along the hem
  const trim = fill(blanketP, 'awning', DET * 1.1);
  trim.set(`M${f(hem0[0] - 0.2)} ${f(hem0[1] - 3)} ` + scallop([hem0[0] - 0.2, hem0[1] - 3], [hem1[0] + 0.4, hem1[1] - 3], 6, 1.6) + ` L${f(hem1[0])} ${f(hem1[1])} ` + scallop(hem1, hem0, 6, -1.6, true) + 'Z',
    `M${f(hem0[0] - 0.2)} ${f(hem0[1] - 3)} ` + scallop([hem0[0] - 0.2, hem0[1] - 3], [hem1[0] + 0.4, hem1[1] - 3], 6, 1.6));
  // polka dots
  const dots: Array<[number, number, number]> = [[21, 63, 1.5], [28.5, 60.5, 1.6], [36.5, 66, 1.6], [44.5, 61, 1.5], [47.5, 69, 1.5], [24, 70.5, 1.6], [33, 72, 1.4], [40.5, 73, 1.4], [18.5, 66.5, 1.1]];
  dots.forEach(([x, y, rr]) => { const d = we(x, y, rr, rr * 0.92, r, 0.08, 7); wsh(blanketP, 'awning').setAttribute('d', d); });
  pn(blanketP, DET * 0.7).setAttribute('d', 'M24 59 q3 8 2 16 M41 57.4 q1.6 8 1 17'); // folds

  // ---------------------------------------------------------------- neck, head, beak, pouch (dynamic: nod)
  const neck = fill(headP, 'white', PEN);
  const head = fill(headP, 'white', PEN);
  const headShade = wsh(headP, 'shade', 0.5);
  const pouch = fill(headP, 'pouch', PEN);
  const pouchLines = pn(headP, DET * 0.8);
  const upperBeak = fill(headP, 'beak', PEN);
  const beakRidge = pn(headP, DET);
  const crest = pn(headP, DET * 1.15);
  const eyeLid = pn(headP, DET * 1.5);
  const eye = bl(headP);
  const eyeShine = mk('circle', { r: 0.48, class: 'pp' }, headP.ink);
  const lidFill = mk('path', { style: 'fill:var(--c-white)' }, headP.ink);
  const lidLine = pn(headP, DET * 1.05);
  const brow = pn(headP, DET * 0.8);
  const zzz = pn(headP, DET * 1.1);
  pn(headP, DET).setAttribute('d', 'M53.6 59.4 q1.2 1.4 2.4 0 M57.4 61.6 q1.2 1.4 2.4 0 M54.8 55 q1 1.2 2 0');

  // ---------------------------------------------------------------- legs and feet
  const legs = legP.map((p, i) => ({ limb: cLimb(p.ink, 3.3, PEN * 0.85, i === 0 ? 'beak' : 'beakDk'), foot: fill(p, 'beak', DET * 1.15), web: pn(p, DET * 0.7) }));
  const swimLegs = [0, 1].map(() => ({ limb: pn(swimLegsP, PEN * 1.6), foot: fill(swimLegsP, 'beakDk', PEN * 0.6) }));
  swimLegsP.g.setAttribute('style', 'color:var(--c-lakeDk)');

  // ---------------------------------------------------------------- water marks (swim)
  const foam = wsh(waterP, 'white', 0.95);
  const bow = pn(waterP, DET * 1.1), wake = pn(waterP, DET * 1.1), rings = pn(waterP, DET);
  const waterline = pn(waterP, PEN * 0.8), foamDabs = pn(waterP, DET * 1.4);
  waterP.ink.setAttribute('style', 'color:var(--c-lakeDk)');

  // ---------------------------------------------------------------- Pip
  const pip = createPip({ back: pipBackP, body: pipBodyP, front: pipFrontP, lantern: lanternP });

  // ---------------------------------------------------------------- state
  const rock = spring(26, 6.5), nodY = spring(55, 7), nodX = spring(40, 7), crestS = spring(45, 4), pouchS = spring(70, 5);
  const surge = spring(18, 5);
  let prevBob = 0, prevV = 0, sceneLantern: Vec = [0, 0], sceneBasket: Vec = [0, 0];
  let lastPhase = 0;

  return {
    g, pip, above,
    lanternAt: () => sceneLantern,
    basketAt: () => sceneBasket,
    draw(s, clock, dt) {
      const sc = s.scale;
      place(g, s.x, s.y, s.dir, sc);
      const swim = clamp(s.swim ?? (s.mode === 'swim' ? 1 : 0), 0, 1);
      const sleep = clamp(s.sleep ?? (s.mode === 'sleep' ? 1 : 0), 0, 1);
      const walkW = 1 - swim;

      // ---- gait (walk) ----
      const fu = s.dist / sc;                       // figure units travelled
      const phase = fu / (OLLO_GAIT.speed * OLLO_GAIT.period);
      lastPhase = phase;
      const go = clamp(s.go, 0, 1) * (1 - sleep);
      const p = OLLO_GAIT.pose(phase, go);
      const bobWalk = p.bob;

      // rock toward the planted foot (near foot = 0 → forward tilt, far foot → back), through a spring
      let weight = 0;
      p.feet.forEach((fo, i) => { if (fo.stance) weight += (i === 0 ? 1 : -1) * (0.6 + 0.4 * smooth(-8, 8, fo.ankle[0] - 40)); });
      const rk = rock.step(weight * 4.6 * go * walkW, dt);

      // ---- swim stroke ----
      const sPhase = (fu / (SWIM.speed * SWIM.period)) + clock * 0.12 * (1 - s.go); // idle paddle when stopped
      const push = Math.max(0, Math.sin(2 * Math.PI * sPhase)) + Math.max(0, Math.sin(2 * Math.PI * (sPhase + 0.5)));
      const sg = surge.step(push * 1.6, dt);
      const breath = Math.sin(clock * 2 * Math.PI / (sleep > 0.5 ? 4.2 : 3.1)) * 0.35;

      // upper body transform
      const drop = swim * SWIM.drop + sleep * 15;
      const bob = bobWalk * walkW + swim * (Math.sin(2 * Math.PI * sPhase * 2) * 0.45 + sg * 0.25) + breath * 0.5;
      const pitch = rk * walkW + swim * (-4 + sg * 0.9) + sleep * -3;
      upper.setAttribute('transform', `translate(${f(swim * sg * 0.6)} ${f(bob + drop)}) rotate(${f(pitch)} ${f(H0[0])} ${f(H0[1])})`);
      under.setAttribute('transform', upper.getAttribute('transform')!);
      under.setAttribute('opacity', f(swim));
      clipRect.setAttribute('height', swim > 0 ? '320' : '600');
      wrap.setAttribute('clip-path', swim > 0.01 ? `url(#${clipId})` : '');
      // underwater part is shown only below the line
      under.setAttribute('clip-path', '');
      underBody.setAttribute('transform', '');

      // ---- head & neck: nods with the bob through a spring (lags, settles) ----
      const vBob = (bob - prevBob) / Math.max(dt, 1e-3);
      const aBob = (vBob - prevV) / Math.max(dt, 1e-3);
      prevBob = bob; prevV = vBob;
      const ny = nodY.step(-bobWalk * 0.9 * walkW, dt) + sleep * 12;
      const nx = nodX.step((rk * 0.5) * walkW + swim * 1.2, dt) - sleep * 6;
      const HX = -1.2, HY = 4.2;
      const Hc: Vec = [59 + nx + HX, 31 + ny + HY];
      const headTilt = sleep * 24 + swim * -4;
      const hp = (pnt: Vec): Vec => rot([pnt[0] + nx + HX, pnt[1] + ny + HY], Hc, headTilt);
      // neck: base fixed on the body, top follows the head
      const nb0: Vec = [50.2, 60.2], nb1: Vec = [65.4, 67.8];
      const nt0 = hp([52.9, 36]), nt1 = hp([63.8, 38.8]);
      const nc0: Vec = [58.8 + nx * 0.45, 52 + ny * 0.45], nc1: Vec = [67.5 + nx * 0.4, 56 + ny * 0.5];
      const neckD = `M${pt2(nb0)} Q${pt2(nc0)} ${pt2(nt0)} L${pt2(nt1)} Q${pt2(nc1)} ${pt2(nb1)} Q58 69 ${pt2(nb0)}Z`;
      neck.set(neckD, `M${pt2(nb0)} Q${pt2(nc0)} ${pt2(nt0)}`);
      // head: occluder is the full oval; ink is the arc round the back (the beak covers the front)
      const ftop = hp([66.4, 26.3]), fbot = hp([65.4, 36.8]);
      head.set(ellipseD(Hc, 9, 8.3, headTilt), `M${pt2(ftop)} A9 8.3 ${f(headTilt)} 1 0 ${pt2(fbot)}`);
      headShade.setAttribute('d', `M${pt2(hp([51.5, 33]))} Q${pt2(hp([55, 40.5]))} ${pt2(hp([63, 39]))} Q${pt2(hp([57, 37]))} ${pt2(hp([51.5, 33]))}Z`);
      // pouch: soft, jiggles on a spring with the bob, sags a little more when swimming and asleep
      const sag = pouchS.step(-aBob * 0.004 * walkW, dt) + swim * 0.8 + sleep * 1.5;
      const pz = [hp([93.5, 47.6]), hp([84, 58 + sag]), hp([72.5, 59.6 + sag * 0.7]), hp([64.6, 57.5 + sag * 0.3]), hp([62.2, 41.5]), hp([66.5, 35.2])];
      pouch.set(`M${pt2(pz[0])} Q${pt2(pz[1])} ${pt2(pz[2])} Q${pt2(pz[3])} ${pt2(pz[4])} L${pt2(pz[5])} Q${pt2(hp([80, 42.5]))} ${pt2(pz[0])}Z`,
        `M${pt2(pz[0])} Q${pt2(pz[1])} ${pt2(pz[2])} Q${pt2(pz[3])} ${pt2(pz[4])}`);
      pouchLines.setAttribute('d', `M${pt2(hp([86, 50]))} Q${pt2(hp([79, 55 + sag * 0.6]))} ${pt2(hp([70, 54.6 + sag * 0.4]))} M${pt2(hp([80, 47.4]))} Q${pt2(hp([74, 51 + sag * 0.3]))} ${pt2(hp([67.5, 50]))}`);
      // upper mandible: long blade with a hooked tip
      const ub = [hp([64.2, 25.4]), hp([82, 30.6]), hp([99.2, 43.2]), hp([102.4, 45.2]), hp([99.6, 47.8]), hp([97.6, 47.3]), hp([95.6, 46.5]), hp([80.5, 41.6]), hp([66.4, 35.2])];
      upperBeak.set(`M${pt2(ub[0])} Q${pt2(ub[1])} ${pt2(ub[2])} Q${pt2(ub[3])} ${pt2(ub[4])} Q${pt2(ub[5])} ${pt2(ub[6])} Q${pt2(ub[7])} ${pt2(ub[8])} Q${pt2(hp([64, 30]))} ${pt2(ub[0])}Z`);
      beakRidge.setAttribute('d', `M${pt2(hp([68.5, 29.2]))} Q${pt2(hp([82, 34.5]))} ${pt2(hp([96.5, 44.6]))} M${pt2(hp([69.6, 31.4]))} l1.8 0.5`);
      // crest: three wispy feathers at the back of the head, on a spring
      const cr = crestS.step(-vBob * 0.02 * walkW - s.wind * 1.6 - swim * 0.5, dt) - sleep * 2;
      const c0 = hp([53.6, 25.2]), c1 = hp([54.8, 23.6]), c2 = hp([52.6, 27.2]);
      crest.setAttribute('d', `M${pt2(c0)} q-4 -3.4 ${f(-7.6 + cr)} ${f(-3.4 + cr * 0.4)} M${pt2(c1)} q-3 -3.6 ${f(-5.4 + cr)} ${f(-5.4 + cr * 0.3)} M${pt2(c2)} q-3.4 -1.4 ${f(-6.4 + cr)} ${f(-0.6 + cr * 0.5)}`);
      // eye: old and kind — a heavy lid, blinks at random intervals; shut when asleep
      const blink = Math.max(blinkAt(clock, 3), sleep);
      const E = hp([60.6, 28.4]);
      const lidC = hp([60.6, 26.2]);
      eye.setAttribute('d', ellipseD(E, 1.55, 1.7 * (1 - blink * 0.92), headTilt));
      eyeShine.setAttribute('cx', f(E[0] + 0.55)); eyeShine.setAttribute('cy', f(E[1] - 0.6)); eyeShine.setAttribute('opacity', f(1 - blink));
      const lidDrop = 0.55 + blink * 2.9;
      lidFill.setAttribute('d', `M${pt2(hp([58.2, 27.1]))} Q${pt2([lidC[0], lidC[1] - 0.8])} ${pt2(hp([63, 27.3]))} L${pt2(hp([63, 27.3 + lidDrop]))} Q${pt2([E[0], E[1] - 1.6 + lidDrop * 1.3])} ${pt2(hp([58.2, 27.1 + lidDrop]))}Z`);
      lidLine.setAttribute('d', `M${pt2(hp([58.2, 27.1 + lidDrop]))} Q${pt2([E[0], E[1] - 1.6 + lidDrop * 1.3])} ${pt2(hp([63, 27.3 + lidDrop]))}`);
      eyeLid.setAttribute('d', `M${pt2(hp([58.4, 26.6]))} Q${pt2(hp([60.8, 25.2]))} ${pt2(hp([63.4, 26.9]))}`);
      brow.setAttribute('d', `M${pt2(hp([58.8, 31]))} q1.8 0.9 3.6 0`);
      // asleep: little hand-drawn z's drift up from the head and fade
      if (sleep > 0.02) {
        const zs: string[] = [];
        for (let k = 0; k < 3; k++) {
          const u = ((clock * 0.28 + k / 3) % 1), sz = 2.2 + u * 3.2;
          const zx = 66 + u * 10 + Math.sin(u * 6 + k) * 1.5, zy = 22 - u * 26 + sleep * 8;
          zs.push(`M${f(zx)} ${f(zy)} l${f(sz)} 0 l${f(-sz)} ${f(sz)} l${f(sz)} 0`);
        }
        zzz.setAttribute('d', zs.join(' '));
        zzz.setAttribute('opacity', f(sleep * 0.75));
      } else zzz.setAttribute('d', '');

      // ---- legs (walk) ----
      shadowP.g.setAttribute('opacity', f(walkW));
      shadow.setAttribute('d', ellipseD([40 + rk * 0.3, 120.4], 30 - sleep * 2, 2.8, 0));
      legP.forEach((lp) => lp.g.setAttribute('opacity', f(walkW * (1 - sleep))));
      p.feet.forEach((fo, i) => {
        const hip: Vec = [40 + (i ? -2.5 : 2.5), p.hip[1] + 2];
        // bird leg: the visible joint bends backward — mirror the gait knee across hip→ankle
        const kn = mirrorKnee(hip, fo.knee, fo.ankle);
        legs[i].limb.draw([hip, kn, fo.ankle], [0.2, 0.5]);
        const fd = webFoot(fo.ankle, fo.pitch, 1);
        legs[i].foot.set(fd.d);
        legs[i].web.setAttribute('d', fd.toes);
      });
      // leading leg on top
      g.insertBefore(legP[1 - p.front].g, legP[p.front].g);

      // ---- swim legs: paddle, power stroke spread, recovery folded ----
      swimLegsP.g.setAttribute('opacity', f(swim * 0.42));
      if (swim > 0.01) swimLegs.forEach((L, i) => {
        const u = (((sPhase + i * 0.5) % 1) + 1) % 1;
        const power = u < 0.45;
        const k = power ? u / 0.45 : (u - 0.45) / 0.55;
        const hip: Vec = [40 + (i ? -3 : 3), H0[1] + SWIM.drop + 1];
        const ax = power ? lerp(50, 22, smooth(0, 1, k)) : lerp(22, 50, smooth(0, 1, k));
        const ay = power ? 140 + Math.sin(Math.PI * k) * 2.2 : 136 - Math.sin(Math.PI * k) * 1.6;
        const ankle: Vec = [ax, ay];
        const kn = joint(hip, ankle, 10.5, 10.5, -1);
        L.limb.setAttribute('d', `M${pt2(hip)} Q${pt2(kn)} ${pt2(ankle)}`);
        L.foot.set(webFoot(ankle, power ? -70 + k * 40 : -30, power ? 1 : 0.35).d);
      });

      // ---- bow wave, wake, rings (only while swimming) ----
      waterP.g.setAttribute('opacity', f(swim));
      if (swim > 0.01) {
        const sp = clamp(s.go, 0, 1);
        const wl = 120;
        const bx = 69.5 + sg * 0.6;
        bow.setAttribute('d', `M${f(bx - 1)} ${wl - 1.4} q${f(4 + sp * 3)} 0.2 ${f(7 + sp * 5)} ${f(2.4 + sp)} M${f(bx + 1)} ${wl + 1.6} q${f(5 + sp * 4)} 0.4 ${f(9 + sp * 6)} ${f(3 + sp)}`);
        foam.setAttribute('d', `M${f(bx - 3)} ${wl - 1.6} Q${f(bx + 4 + sp * 4)} ${wl - 1} ${f(bx + 7 + sp * 6)} ${wl + 2.6} Q${f(bx + 2)} ${wl + 1.6} ${f(bx - 4)} ${wl + 1.2}Z`);
        // where the body meets the water: a wobbling ink line just in front of the cut, a few foam dabs
        const wob = (k: number) => Math.sin(clock * 2.1 + k) * 0.5;
        waterline.setAttribute('d', `M${f(4)} ${f(wl + 0.6 + wob(0))} Q${f(20)} ${f(wl + 3.4 + wob(1))} ${f(38)} ${f(wl + 3.2 + wob(2))} Q${f(58)} ${f(wl + 2.8 + wob(3))} ${f(bx - 0.5)} ${f(wl + 0.4)}`);
        foamDabs.setAttribute('d', `M${f(10 + wob(4))} ${f(wl + 2.6)} l2.4 0.3 M${f(28 + wob(5))} ${f(wl + 4.2)} l3 0 M${f(50 + wob(6))} ${f(wl + 3.9)} l2.2 -0.2`);
        foamDabs.setAttribute('style', 'color:var(--c-white)');
        const wk: string[] = [];
        for (let k = 0; k < 4; k++) {
          const off = ((clock * 0.6 * (0.4 + sp) + k * 0.25) % 1);
          const x0 = 2 - off * 60, len = 9 + off * 8, y0 = wl + 1.2 + off * 6;
          wk.push(`M${f(x0)} ${f(y0)} q${f(-len * 0.5)} ${f(0.8)} ${f(-len)} ${f(0.4)}`);
          wk.push(`M${f(x0 + 6)} ${f(wl - 0.6 + off * 1.2)} q${f(-len * 0.4)} -0.5 ${f(-len * 0.8)} -0.3`);
        }
        wake.setAttribute('d', wk.join(' '));
        wake.setAttribute('opacity', f(0.75));
        const ringU = (clock * 0.5) % 1;
        rings.setAttribute('d', `M${f(14 - ringU * 8)} ${f(wl + 2.5 + ringU * 2)} q${f(22 + ringU * 10)} ${f(3 + ringU * 2)} ${f(46 + ringU * 14)} 0`);
        rings.setAttribute('opacity', f((1 - ringU) * 0.6));
      }

      // ---- basket lanterns pop in one by one ----
      bLanterns.forEach((L, i) => {
        const k = clamp(s.basket - i, 0, 1);
        const pop = k <= 0 ? 0 : k >= 1 ? 1 : 1 + Math.sin(k * Math.PI) * 0.25 - (1 - smooth(0, 0.6, k)) * 1;
        const vis = Math.max(0, pop);
        L.g.setAttribute('transform', `translate(${f(L.x)} ${f(L.y + (1 - vis) * 6)}) scale(${f(Math.max(0.001, vis))})`);
        L.g.setAttribute('opacity', k > 0 ? '1' : '0');
        bLanternP[i].wash.setAttribute('opacity', f(0.85 + s.lit * 0.15));
      });

      // ---- Pip ----
      const tipVel = pip.draw({ clock, dt, bob, aBob, rock: pitch, swim, sleep, wind: s.wind, lit: s.lit, nodX: nx, go });
      void tipVel;

      // scene positions for glow / reflections / hand-off
      const toS = (pnt: Vec): Vec => {
        // upper transform: rotate(pitch about H0) then translate
        const q = rot(pnt, H0, pitch);
        const fx = q[0] + swim * sg * 0.6, fy = q[1] + bob + drop;
        return [s.x + s.dir * sc * (fx - 40), s.y + sc * (fy - 120)];
      };
      sceneLantern = toS(pip.lanternLocal());
      sceneBasket = toS([20, 46]);
      void lastPhase;
    },
  };
}

// ---------------------------------------------------------------- helpers
const pt2 = (p: Vec) => `${f(p[0])} ${f(p[1])}`;

function ellipseD(c: Vec, rx: number, ry: number, deg: number): string {
  const a = (deg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const p0: Vec = [c[0] - rx * ca, c[1] - rx * sa], p1: Vec = [c[0] + rx * ca, c[1] + rx * sa];
  return `M${pt2(p0)}A${f(rx)} ${f(ry)} ${f(deg)} 1 0 ${pt2(p1)}A${f(rx)} ${f(ry)} ${f(deg)} 1 0 ${pt2(p0)}Z`;
}

function mirrorKnee(a: Vec, k: Vec, b: Vec): Vec {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
  const t = ((k[0] - a[0]) * dx + (k[1] - a[1]) * dy) / L2;
  const px = a[0] + dx * t, py = a[1] + dy * t;
  return [2 * px - k[0], 2 * py - k[1]];
}

/** A webbed foot seen from the side: heel at the ankle, three toes fanning forward. */
function webFoot(ankle: Vec, pitch: number, spread: number): { d: string; toes: string } {
  const r = (pitch * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  const S = (x: number, y: number): Vec => [ankle[0] + x * c - y * s, ankle[1] + x * s + y * c];
  const sp = 0.5 + 0.5 * spread;
  const d = `M${pt2(S(-2, 0.4))} Q${pt2(S(-0.4, -1.4))} ${pt2(S(2.4, -1))} Q${pt2(S(7, -0.2 - sp))} ${pt2(S(11, 0.2 - sp * 0.8))}`
    + ` Q${pt2(S(12.2, 0.6))} ${pt2(S(10.8, 1.1))} Q${pt2(S(12.6, 1.3))} ${pt2(S(11.6, 1.9))} Q${pt2(S(12.8, 2.4))} ${pt2(S(11, 2.6))}`
    + ` L${pt2(S(0, 2.2))} Q${pt2(S(-2.4, 2))} ${pt2(S(-2, 0.4))}Z`;
  return { d, toes: `M${pt2(S(6, 0.8))} q2 0.2 3.6 0.4` };
}

function scallop(a: Vec, b: Vec, n: number, depth: number, noMove = false): string {
  let d = noMove ? '' : '';
  for (let i = 0; i < n; i++) {
    const p0: Vec = [lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n)];
    const p1: Vec = [lerp(a[0], b[0], (i + 1) / n), lerp(a[1], b[1], (i + 1) / n)];
    d += `Q${f((p0[0] + p1[0]) / 2)} ${f((p0[1] + p1[1]) / 2 + depth * 1.6)} ${f(p1[0])} ${f(p1[1])} `;
  }
  return d;
}

function closedSmooth(pts: Vec[]): string {
  const n = pts.length;
  let d = `M${pt2(pts[0])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${pt2(p2)}`;
  }
  return d + 'Z';
}
function openSmooth(pts: Vec[]): string {
  const n = pts.length;
  let d = `M${pt2(pts[0])}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${pt2(p2)}`;
  }
  return d;
}
export { closedSmooth, openSmooth, ellipseD, pt2 };
void M; void Q; void oval; void occ; void pendulum; void NS;
