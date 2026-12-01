// pip.ts — Pip, the kid who rides Ollo. Drawn in Ollo's figure space, sitting on the saddle.
// Navy coat, messy blue hair (spikes on springs, pushed by wind), red boots dangling on a
// pendulum, yellow mittens on a bent bamboo pole. The lantern hangs off the pole's hooked end
// on pendulum(): its force is the real acceleration of the pole tip (Ollo's rock and bob, the
// pole's own flex) plus wind — so it swings with Ollo's movement, never on its own sine.
import { f, joint, type Vec } from '../lib/ink.ts';
import { spring, pendulum, clamp, lerp } from '../lib/motion.ts';
import { fill, pn, bl, wsh, cLimb, rot, mk, type CPlane } from './parts.ts';
import { pt2, ellipseD, openSmooth } from './ollo.ts';

const PEN = 1.0, DET = 0.52;
const SEAT: Vec = [35.5, 55];
const H0: Vec = [40, 97.76];

export interface PipFrame {
  clock: number; dt: number; bob: number; aBob: number; rock: number; swim: number; sleep: number;
  wind: number; lit: number; nodX: number; go: number;
}
export interface Pip { draw(s: PipFrame): number; lanternLocal(): Vec; lanternAngle(): number }

export function createPip(planes: { back: CPlane; body: CPlane; front: CPlane; lantern: CPlane }): Pip {
  const { back, body, front, lantern } = planes;

  // far arm (behind the coat)
  const farArm = cLimb(back.ink, 2.7, PEN, 'navy');
  const farMitten = fill(back, 'awning', PEN * 0.9);

  // body: near leg + boot, coat, head, hair
  const shin = cLimb(body.ink, 2.8, PEN, 'paper');
  const boot = fill(body, 'roof', PEN * 0.9);
  const coat = fill(body, 'navy', PEN);
  const coatDetail = pn(body, DET);
  const toggles = wsh(body, 'awning');
  const head = fill(body, 'skin', PEN);
  const cheek = wsh(body, 'cheek', 0.7);
  const hair = fill(body, 'hair', PEN);
  const hairStrands = pn(body, DET);
  const ear = pn(body, DET);

  // near arm (in front of the coat) and the pole
  const pole = { band: mk('path', { style: 'fill:var(--c-wood)' }, front.wash), a: pn(front, PEN * 0.8), b: pn(front, PEN * 0.8), nodes: pn(front, DET * 0.8), hook: pn(front, PEN * 0.85) };
  const nearArm = cLimb(front.ink, 2.8, PEN, 'navy');
  const nearMitten = fill(front, 'awning', PEN * 0.9);

  // lantern
  const lg = mk('g', {}, lantern.g);
  const string_ = pn(lantern, DET);
  const glow = mk('circle', { r: 30, fill: 'url(#g-lantern)', style: 'mix-blend-mode:screen', opacity: 0 }, lantern.g);
  lantern.g.insertBefore(glow, lantern.occ);
  const lBody = fill(lantern, 'lantern', PEN * 0.9);
  const lRibs = pn(lantern, DET * 0.8);
  const lCaps = bl(lantern);
  const flame = mk('path', { style: 'fill:var(--c-flame)', opacity: 0 }, lantern.ink);
  const tassel = pn(lantern, DET);
  void lg;

  const lean = spring(16, 4.2), hairS = Array.from({ length: 6 }, () => spring(60, 5)), dangle = pendulum(26, 2.2), flex = spring(90, 7);
  const lan = pendulum(9.5, 0.9);
  let prevTip: Vec | null = null, prevTipV: Vec = [0, 0], hook: Vec = [107.8, 16.5], angle = 0, lanC: Vec = [0, 0];

  // hair tufts: angle round the crown (deg, 0 = up, + = forward), length, spring index — front to back
  const TUFTS: Array<[number, number, number]> = [[46, 2.2, 0], [16, 3.6, 1], [-14, 4.6, 2], [-44, 3.4, 3], [-80, 4.0, 4], [-118, 2.6, 5]];

  return {
    lanternLocal: () => lanC,
    lanternAngle: () => angle,
    draw(s) {
      const dt = Math.max(1e-3, s.dt);
      // asleep: Pip has slid down onto the dock and leans back against Ollo's flank
      const z = s.sleep;
      for (const p of [back, body, front, lantern]) p.g.setAttribute('transform', z > 0.001 ? `translate(${f(-4 * z)} ${f(46.5 * z)})` : '');
      // torso leans against Ollo's rock (keeps balance), lagging through a spring
      const ln = lean.step(-s.rock * 0.7 + s.aBob * -0.006 - z * 14, dt);
      const T = (p: Vec): Vec => rot(p, SEAT, ln);
      const breath = Math.sin(s.clock * 2 * Math.PI / 2.6) * 0.3;

      // ---- coat (sits on the saddle, flares over it) ----
      const sh = T([38, 40.5 + breath]);
      const cp = [T([34.2, 40.2 + breath]), T([41.6, 40.4 + breath]), T([43.4, 48]), T([45.4, 55.8]), T([38, 57.6]), T([29.4, 56.6]), T([31.2, 47.5])];
      coat.set(`M${pt2(cp[0])} Q${pt2(T([38, 38.6]))} ${pt2(cp[1])} Q${pt2(T([42.8, 43.5]))} ${pt2(cp[2])} Q${pt2(T([44.6, 52]))} ${pt2(cp[3])} Q${pt2(T([42, 57.6]))} ${pt2(cp[4])} Q${pt2(T([33, 58]))} ${pt2(cp[5])} Q${pt2(T([30, 51]))} ${pt2(cp[6])} Q${pt2(T([32, 43]))} ${pt2(cp[0])}Z`);
      coatDetail.setAttribute('d', `M${pt2(T([40.8, 42]))} Q${pt2(T([41.5, 49]))} ${pt2(T([42.2, 55.4]))} M${pt2(T([34.4, 41.4]))} Q${pt2(T([37.6, 44]))} ${pt2(T([41, 41.6]))} M${pt2(T([31.6, 52]))} q3 1.4 6.4 1.2`);
      const tg = [T([42.4, 45.4]), T([43.2, 50.2])];
      toggles.setAttribute('d', tg.map((p) => ellipseD(p, 0.75, 0.6, ln)).join(' '));

      // ---- near leg: thigh hidden under the coat, shin + boot dangle on a pendulum ----
      const dg = dangle.step(-s.aBob * 0.012 - s.rock * 0.6 + s.wind * 0.15, dt);
      const knee = T([44.6, 55.4]);
      const shinA = (0.18 + dg * 0.6 + s.swim * 0.25) * (1 - z) - 1.2 * z;
      const ankle: Vec = [knee[0] - Math.sin(shinA) * 9.2, knee[1] + Math.cos(shinA) * 9.2];
      shin.draw([[knee[0] - 0.6, knee[1] - 0.6], [lerp(knee[0], ankle[0], 0.5) - 0.3, lerp(knee[1], ankle[1], 0.5)], ankle], [0.2, 0.5]);
      const bk = (x: number, y: number): Vec => rot([ankle[0] + x, ankle[1] + y], ankle, -shinA * 57.3 * 0.6);
      boot.set(`M${pt2(bk(-1.8, -1.6))} L${pt2(bk(1.6, -1.8))} Q${pt2(bk(2.2, 0))} ${pt2(bk(3.8, 0.6))} Q${pt2(bk(5.6, 1.4))} ${pt2(bk(4.6, 2.6))} L${pt2(bk(-1.8, 2.4))} Q${pt2(bk(-2.6, 0.4))} ${pt2(bk(-1.8, -1.6))}Z`);

      // ---- head: big child head, faceless, rosy cheek; hair is the character ----
      const hc = T([39.4, 33.2 + breath * 0.6]);
      head.set(ellipseD(hc, 4.7, 5.2, ln));
      cheek.setAttribute('d', ellipseD([hc[0] + 2.4, hc[1] + 1.6], 1.4, 1.0, 0));
      ear.setAttribute('d', `M${f(hc[0] - 1.4)} ${f(hc[1] + 0.2)} q-1.4 0.2 -1.2 1.6 q0.3 1.1 1.4 0.6`);
      // hair: a mop over the crown and the back of the head, a fringe at the front, tufts that
      // stick out at different lengths and sweep back with wind and motion (springs)
      const C = (deg: number, rr: number): Vec => { const a = ((deg - 90) * Math.PI) / 180; return [hc[0] + Math.cos(a) * rr * 4.9, hc[1] + Math.sin(a) * rr * 5.4]; };
      const parts: string[] = [];
      parts.push(`M${pt2(C(70, 0.98))}`);
      TUFTS.forEach(([deg, len, i], k) => {
        const sw = hairS[i].step(-s.wind * 6 - s.aBob * 0.025 - s.rock * 1.6 + Math.sin(s.clock * 1.7 + i * 1.3) * (0.6 + Math.abs(s.wind)), dt);
        const a0 = C(deg + 8, 1.05), a1 = C(deg - 8, 1.05);
        const tip = C(deg - 14 + sw, 1.0 + len / 5);
        const bend = C(deg - 2 + sw * 0.5, 1.0 + len / 7.5);
        const back = C(deg - 16 + sw * 0.6, 1.0 + len / 10);
        parts.push(`${k ? 'Q' + pt2(C(deg + 14, 1.12)) + ' ' : 'L'}${pt2(a0)} Q${pt2(bend)} ${pt2(tip)} Q${pt2(back)} ${pt2(a1)}`);
      });
      parts.push(`Q${pt2(C(-160, 1.08))} ${pt2(C(-172, 0.98))}`);
      parts.push(`Q${pt2([hc[0] - 3.2, hc[1] + 3.6])} ${pt2([hc[0] - 1.4, hc[1] + 2.8])}`);
      parts.push(`Q${pt2([hc[0] - 1.6, hc[1] - 0.4])} ${pt2([hc[0] + 0.6, hc[1] - 1.9])}`);
      // fringe: two locks falling over the forehead
      parts.push(`Q${pt2([hc[0] + 1.6, hc[1] - 0.6])} ${pt2([hc[0] + 2.4, hc[1] - 0.2])} Q${pt2([hc[0] + 2.4, hc[1] - 1.8])} ${pt2([hc[0] + 3.2, hc[1] - 2.2])} Q${pt2([hc[0] + 4.2, hc[1] - 1])} ${pt2([hc[0] + 4.7, hc[1] - 0.6])}`);
      parts.push(`Q${pt2(C(78, 1.02))} ${pt2(C(70, 0.98))}Z`);
      hair.set(parts.join(' '));
      hairStrands.setAttribute('d', `M${pt2(C(0, 0.55))} q-1.4 -0.4 -2.6 0.8 M${pt2(C(-70, 0.6))} q-0.6 1.2 -0.2 2.4 M${pt2(C(40, 0.7))} q0.6 0.8 0.4 1.8`);

      // ---- pole: held in both mittens, bends up and forward; the tip flexes on a spring ----
      const fl = flex.step(-s.aBob * 0.02 + s.go * 0.4, dt);
      // asleep, the pole is lowered across the lap: everything on it rotates about the lower grip
      const g2 = T([45.6, 49.6]);
      const PR = (p: Vec): Vec => (z > 0.001 ? rot(p, g2, 42 * z) : p);
      const g1 = PR(T([48.6, 46.4]));
      const polePts: Vec[] = [PR(T([43.4, 53.4])), g2, g1, PR(T([53.6, 30 + fl * 0.2])), PR(T([62, 15 + fl * 0.45])), PR(T([76, 5.4 + fl * 0.7])), PR(T([93, 3.2 + fl * 0.9])), PR(T([104, 6.4 + fl])), PR(T([107.4, 9.6 + fl]))];
      const ribbon = offsetRibbon(polePts, 1.9, 1.3);
      pole.band.setAttribute('d', ribbon.band);
      pole.a.setAttribute('d', ribbon.left);
      pole.b.setAttribute('d', ribbon.right);
      pole.nodes.setAttribute('d', ribbon.nodes);
      hook = PR(T([107.2, 13.4 + fl]));
      const tipPt = PR(T([107.4, 9.6 + fl]));
      pole.hook.setAttribute('d', `M${pt2(tipPt)} Q${pt2(PR(T([108.4, 11.6 + fl])))} ${pt2(hook)}`);

      // ---- arms to the grips ----
      const shF = T([37.6, 42.4]), shN = T([39.6, 42.8]);
      const eF = joint(shF, g2, 6.4, 6.6, -1), eN = joint(shN, g1, 6.4, 6.6, -1);
      farArm.draw([shF, eF, g2], [0.2, 0.5]);
      nearArm.draw([shN, eN, g1], [0.2, 0.5]);
      farMitten.set(ellipseD(g2, 1.7, 1.5, 0));
      nearMitten.set(ellipseD(g1, 1.8, 1.6, 0));

      // ---- lantern on a pendulum: driven by the tip's acceleration in Ollo's frame ----
      // tip in the frame Ollo's upper body moves in (rotation about the hip + bob)
      const tipW = rot(hook, H0, s.rock); tipW[1] += s.bob;
      if (!prevTip) prevTip = tipW;
      const v: Vec = [(tipW[0] - prevTip[0]) / dt, (tipW[1] - prevTip[1]) / dt];
      const acc: Vec = [(v[0] - prevTipV[0]) / dt, (v[1] - prevTipV[1]) / dt];
      prevTip = tipW; prevTipV = v;
      const force = clamp(-acc[0] * 0.018, -6, 6) + s.wind * 0.55 + Math.sin(s.clock * 0.9) * 0.08;
      angle = lan.step(force, dt);
      const L = 23 - 14 * z;
      const anchor = hook;
      const lc: Vec = [anchor[0] + Math.sin(angle) * L, anchor[1] + Math.cos(angle) * L];
      lanC = lc;
      const deg = (-angle * 180) / Math.PI;
      const R = (x: number, y: number): Vec => rot([lc[0] + x, lc[1] + y], lc, deg);
      string_.setAttribute('d', `M${pt2(anchor)} L${pt2(R(0, -5.6))}`);
      lBody.set(`M${pt2(R(-2.6, -4.6))} Q${pt2(R(-5.8, -3.6))} ${pt2(R(-5.6, 0))} Q${pt2(R(-5.8, 3.6))} ${pt2(R(-2.6, 4.6))} L${pt2(R(2.6, 4.6))} Q${pt2(R(5.8, 3.6))} ${pt2(R(5.6, 0))} Q${pt2(R(5.8, -3.6))} ${pt2(R(2.6, -4.6))}Z`);
      lRibs.setAttribute('d', `M${pt2(R(0, -4.6))} L${pt2(R(0, 4.6))} M${pt2(R(-2.4, -4.4))} Q${pt2(R(-3.8, 0))} ${pt2(R(-2.4, 4.4))} M${pt2(R(2.4, -4.4))} Q${pt2(R(3.8, 0))} ${pt2(R(2.4, 4.4))}`);
      lCaps.setAttribute('d', `M${pt2(R(-2.8, -4.6))} L${pt2(R(2.8, -4.6))} L${pt2(R(2.4, -6))} L${pt2(R(-2.4, -6))}Z M${pt2(R(-2.6, 4.4))} L${pt2(R(2.6, 4.4))} L${pt2(R(2.2, 5.6))} L${pt2(R(-2.2, 5.6))}Z`);
      tassel.setAttribute('d', `M${pt2(R(0, 5.6))} q${f(Math.sin(angle) * -1.5)} 2 ${f(Math.sin(angle) * -2.4)} 4`);
      const flick = 0.85 + 0.15 * Math.sin(s.clock * 13) * Math.sin(s.clock * 7.3);
      flame.setAttribute('d', `M${pt2(R(0, 1.8))} Q${pt2(R(-1.5, 0.8))} ${pt2(R(0, -1.8 - flick * 0.6))} Q${pt2(R(1.5, 0.8))} ${pt2(R(0, 1.8))}Z`);
      flame.setAttribute('opacity', f(s.lit * 0.9));
      glow.setAttribute('cx', f(lc[0])); glow.setAttribute('cy', f(lc[1]));
      glow.setAttribute('opacity', f(s.lit * (0.75 + 0.25 * flick)));
      // a lit lantern is a light source: its paper isn't shaded by the dusk ambient
      const litCol = `rgb(255,${Math.round(214 + 18 * flick)},${Math.round(130 + 30 * flick)})`;
      lBody.wash.setAttribute('style', s.lit > 0.05 ? `fill:${litCol}` : 'fill:var(--c-lantern)');
      lBody.occ.setAttribute('style', s.lit > 0.05 ? `fill:${litCol}` : '');
      lBody.occ.setAttribute('class', s.lit > 0.05 ? '' : 'pp');
      return 0;
    },
  };
}

/** A pole drawn as two pen lines either side of a smooth centre line, with bamboo nodes. */
function offsetRibbon(pts: Vec[], width: number, taper: number): { band: string; left: string; right: string; nodes: string } {
  // sample the centre line
  const C: Vec[] = [];
  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
    for (let k = 0; k < 6; k++) {
      const t = k / 6, t2 = t * t, t3 = t2 * t;
      C.push([0, 1].map((j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)) as Vec);
    }
  }
  C.push(pts[n - 1]);
  const L: Vec[] = [], R: Vec[] = [];
  C.forEach((p, i) => {
    const q = C[Math.min(C.length - 1, i + 1)], o = C[Math.max(0, i - 1)];
    const dx = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dx, dy) || 1;
    const w = (width - (taper * i) / C.length) / 2;
    L.push([p[0] - (dy / l) * w, p[1] + (dx / l) * w]);
    R.push([p[0] + (dy / l) * w, p[1] - (dx / l) * w]);
  });
  const nodes: string[] = [];
  for (let i = 8; i < C.length - 3; i += 9) nodes.push(`M${pt2(L[i])} L${pt2(R[i])}`);
  return {
    band: `M${L.map(pt2).join('L')}L${R.slice().reverse().map(pt2).join('L')}Z`,
    left: openSmooth(L.filter((_, i) => i % 2 === 0 || i === L.length - 1)),
    right: openSmooth(R.filter((_, i) => i % 2 === 0 || i === R.length - 1).slice(0, -1)),
    nodes: nodes.join(' '),
  };
}
