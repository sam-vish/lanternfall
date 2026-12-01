// easterEgg.ts — a tiny pelican riding a bicycle on a loop at the back of the market.
//
// Drawn in figure space (feet/tyres on y 120, facing +x) and placed at scale 0.3 on the back-row
// town layer (ground ≈ 590). It pedals between x 250 and 950, eases to a stop at each end, turns
// round and rides back. Wheels roll without slipping (angle = distance / radius); the cranks turn
// at a gear ratio of the wheel angle; its orange legs are two-bone IK to the pedals; the pouch
// wobbles on a spring; now and then it rings a little bell.
import { f, joint, place, type Vec } from '../lib/ink.ts';
import { spring, clamp, smooth } from '../lib/motion.ts';
import type { Look } from '../style/palette.ts';
import { cplane, fill, pn, bl, wsh, cLimb, mk } from './parts.ts';
import { ellipseD, pt2 } from './ollo.ts';

const S = 0.3, Y = 590, X0 = 250, X1 = 950;
const PEN = 1.5, DET = 0.8;
const R = 13.5, REAR: Vec = [18, 106.5], FRONT: Vec = [71, 106.5], BB: Vec = [41, 108];
const GEAR = 0.42, CR = 6.2;
const E = (c: Vec, rx: number, ry: number, deg = 0) => ellipseD(c, rx, ry, deg);
const add = (a: Vec, x: number, y: number): Vec => [a[0] + x, a[1] + y];

export function createEasterEgg(parent: SVGGElement): { g: SVGGElement; draw(P: { look: Look; clock: number; dt: number }): void } {
  const g = mk('g', { class: 'easter-egg', filter: 'url(#ink-char)' }, parent);
  const back = cplane(g), bike = cplane(g), bird = cplane(g), front = cplane(g);
  const glow = mk('circle', { r: 9, fill: 'url(#g-lantern)', style: 'mix-blend-mode:screen', opacity: 0 }, parent);

  // far leg + far pedal behind the bike
  const farLeg = cLimb(back.ink, 3.6, PEN, 'beak');
  const farFoot = fill(back, 'beak', DET);
  // bike: wheels, frame, saddle, handlebars, bell
  const wheels = [REAR, FRONT].map((c) => {
    pn(bike, PEN * 1.1).setAttribute('d', E(c, R, R));
    pn(bike, DET * 0.6).setAttribute('d', E(c, R - 1.8, R - 1.8));
    bl(bike).setAttribute('d', E(c, 1.6, 1.6));
    return { c, spokes: pn(bike, DET * 0.45) };
  });
  pn(bike, DET).setAttribute('d', `M${REAR[0] - 15} ${REAR[1] - 2} Q${REAR[0]} ${REAR[1] - 18} ${REAR[0] + 14} ${REAR[1] - 5} M${FRONT[0] - 13} ${FRONT[1] - 5} Q${FRONT[0]} ${FRONT[1] - 18} ${FRONT[0] + 14} ${FRONT[1] - 3}`);
  const frameBand = mk('path', { style: 'stroke:var(--c-shutter)', 'stroke-width': 2.6, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, bike.wash);
  const frameD = `M64 79 Q52 103 ${BB[0]} ${BB[1]} L${REAR[0]} ${REAR[1]} L31 80 L${BB[0]} ${BB[1]} M31 80 L30 74 M64 79 L66.6 89 Q68.4 97 ${FRONT[0]} ${FRONT[1]} M64 79 L62.4 70 Q58 68 54.4 69.6`;
  frameBand.setAttribute('d', frameD);
  pn(bike, PEN).setAttribute('d', frameD);
  bl(bike).setAttribute('d', 'M24 73.4 Q30 70.6 36 72.6 L35 75.4 L25.6 75.4Z');
  const bell = fill(bike, 'awning', DET);
  const rings = pn(bike, DET);
  const lamp = fill(bike, 'paper', DET);
  lamp.set('M66.4 75.6 Q69.6 74.4 70 77.6 Q69.6 80.6 66.6 79.6Z');
  const crank = pn(bike, PEN);
  const chainring = pn(bike, DET);
  // the pelican: tail, body, neck, head, beak + pouch, crest
  const tail = fill(bird, 'white', PEN);
  const body = fill(bird, 'white', PEN);
  const belly = wsh(bird, 'shade', 0.6);
  const primaries = bl(bird);
  const neck = fill(bird, 'white', PEN);
  const head = fill(bird, 'white', PEN);
  const pouch = fill(bird, 'pouch', PEN);
  const beak = fill(bird, 'beak', PEN);
  const eye = bl(bird);
  const crest = pn(bird, DET);
  // near leg, near foot, wing to the handlebar
  const nearLeg = cLimb(front.ink, 3.6, PEN, 'beak');
  const nearFoot = fill(front, 'beak', DET);
  const wing = cLimb(front.ink, 5.4, PEN, 'white');
  const wingTips = bl(front);

  const pouchS = spring(80, 4), bob = spring(60, 8);
  let x = 520, dir: 1 | -1 = 1, dist = 0, v = 0, ringT = -1, nextRing = 4, prevV = 0;
  const CRUISE = 15; // scene units / s

  return {
    g,
    draw(P) {
      const dt = Math.max(1e-4, P.dt);
      // ease to a stop near each end, turn round, ride back
      const ahead = dir > 0 ? X1 - x : x - X0;
      const target = ahead < 2 ? 0 : CRUISE * clamp(ahead / 50, 0.15, 1);
      v += (target - v) * Math.min(1, dt * 1.6);
      if (ahead < 2 && v < 0.6) { dir = (-dir) as 1 | -1; v = 0.4; }
      x += dir * v * dt;
      dist += (v * dt) / S;                         // figure units rolled
      const acc = (v - prevV) / dt; prevV = v;
      place(g, x, Y, dir, S);
      // wheels roll without slipping; cranks turn at the gear ratio
      const wa = dist / R;
      wheels.forEach((w) => {
        const d: string[] = [];
        for (let k = 0; k < 6; k++) { const a = wa + (k * Math.PI) / 6; d.push(`M${pt2(add(w.c, Math.cos(a) * (R - 1.8), Math.sin(a) * (R - 1.8)))} L${pt2(add(w.c, -Math.cos(a) * (R - 1.8), -Math.sin(a) * (R - 1.8)))}`); }
        w.spokes.setAttribute('d', d.join(''));
      });
      const ca = wa * GEAR;
      const pN: Vec = [BB[0] + Math.cos(ca) * CR, BB[1] + Math.sin(ca) * CR], pF: Vec = [BB[0] - Math.cos(ca) * CR, BB[1] - Math.sin(ca) * CR];
      crank.setAttribute('d', `M${pt2(pF)} L${pt2(pN)} M${f(pN[0] - 2.4)} ${f(pN[1])} l4.8 0 M${f(pF[0] - 2.4)} ${f(pF[1])} l4.8 0`);
      chainring.setAttribute('d', E(BB, 3.6, 3.6));
      // body bobs a touch with the pedal stroke
      const bb = bob.step(Math.abs(Math.sin(ca)) * 0.8 * clamp(v / CRUISE, 0, 1), dt);
      const hip: Vec = [31, 70 + bb];
      const legTo = (p: Vec, L: ReturnType<typeof cLimb>, foot: ReturnType<typeof fill>) => {
        const ank: Vec = [p[0] - 0.4, p[1] - 2.4];
        L.draw([hip, joint(hip, ank, 20, 20, 1), ank], [0.2, 0.5]);
        foot.set(`M${pt2(add(ank, -2.6, 0.4))} L${pt2(add(ank, 6, 1.2))} L${pt2(add(ank, 4.6, 3.4))} L${pt2(add(ank, 2.6, 2.6))} L${pt2(add(ank, 0.6, 3.6))} L${pt2(add(ank, -2.2, 2.6))}Z`);
      };
      legTo(pF, farLeg, farFoot);
      legTo(pN, nearLeg, nearFoot);
      // the bird
      const o: Vec = [0, bb];
      const B = (px: number, py: number): Vec => [px + o[0], py + o[1]];
      tail.set(`M${pt2(B(18, 56))} Q${pt2(B(9, 51))} ${pt2(B(5, 54.6))} Q${pt2(B(10, 56.6))} ${pt2(B(6, 59.6))} Q${pt2(B(12, 61))} ${pt2(B(18, 62))}Z`);
      body.set(E(B(32, 59), 18, 13.6, -10));
      belly.setAttribute('d', E(B(35, 66), 13, 5.6, -10));
      primaries.setAttribute('d', `M${pt2(B(19, 54))} Q${pt2(B(12, 54))} ${pt2(B(9, 57))} Q${pt2(B(15, 57.4))} ${pt2(B(20, 57))}Z`);
      neck.set(`M${pt2(B(40, 50))} Q${pt2(B(40, 40))} ${pt2(B(44.6, 34))} Q${pt2(B(48.6, 29))} ${pt2(B(53, 31))} L${pt2(B(53.6, 36.6))} Q${pt2(B(48.6, 37.6))} ${pt2(B(48, 44))} Q${pt2(B(48.4, 50))} ${pt2(B(46.6, 53))}Z`, `M${pt2(B(40, 50))} Q${pt2(B(40, 40))} ${pt2(B(44.6, 34))} M${pt2(B(53.6, 36.6))} Q${pt2(B(48.6, 37.6))} ${pt2(B(48, 44))} Q${pt2(B(48.4, 50))} ${pt2(B(46.6, 53))}`);
      const hc = B(51, 30.4);
      head.set(E(hc, 6.4, 5.6, -10));
      const pw = pouchS.step(-acc * 0.06 + bb * 2, dt);
      pouch.set(`M${pt2(add(hc, 4, 2))} Q${pt2(add(hc, 9, 14 + pw))} ${pt2(add(hc, 19, 10 + pw * 0.6))} Q${pt2(add(hc, 27, 7.4))} ${pt2(add(hc, 31, 4.4))} L${pt2(add(hc, 5, 3))}Z`);
      beak.set(`M${pt2(add(hc, 4, -2.6))} Q${pt2(add(hc, 18, -2))} ${pt2(add(hc, 32, 3))} Q${pt2(add(hc, 33, 4.8))} ${pt2(add(hc, 31, 4.6))} Q${pt2(add(hc, 18, 2.6))} ${pt2(add(hc, 4, 2.4))}Z`);
      eye.setAttribute('d', E(add(hc, 1, -1.4), 0.95, 0.85));
      crest.setAttribute('d', `M${pt2(add(hc, -3.6, -2.6))} q-3 -1.4 -4.4 0.6 M${pt2(add(hc, -3.2, -3.6))} q-2.4 -2.6 -4.6 -1.6`);
      // wing reaches to the grip; black tips at the wrist
      const grip: Vec = [55.4, 69.6];
      const sh = B(38, 54);
      wing.draw([sh, joint(sh, grip, 10, 10, -1), grip], [0.3, 0.6]);
      wingTips.setAttribute('d', `M${pt2(add(grip, -2, -1.6))} q2.6 0.4 3.4 2.6 q-2 0.6 -3.6 -0.6Z`);
      // bell: rings now and then
      nextRing -= dt;
      if (nextRing < 0 && ringT < 0) { ringT = 0; nextRing = 5 + ((Math.sin(P.clock * 12.9898) * 43758.5453) % 1 + 1) % 1 * 6; }
      bell.set('M55 66.4 a2 2 0 0 1 4 0Z');
      if (ringT >= 0) {
        ringT += dt;
        const rr = ringT;
        bell.wash.setAttribute('transform', `rotate(${f(Math.sin(rr * 60) * 16 * (1 - rr))} 57 66.4)`);
        rings.setAttribute('d', [5, 9].map((r) => `M${f(57 - r * 0.6)} ${f(63.6 - r * 0.5)} Q57 ${f(63.6 - r * 1.1)} ${f(57 + r * 0.6)} ${f(63.6 - r * 0.5)}`).join(' '));
        rings.setAttribute('opacity', f(Math.max(0, 1 - rr)));
        if (ringT > 0.9) ringT = -1;
      } else { rings.setAttribute('d', ''); bell.wash.removeAttribute('transform'); }
      // a little headlamp after dark
      const on = smooth(0.4, 0.62, P.look.dn.lamp);
      lamp.wash.setAttribute('style', on > 0.02 ? 'fill:#FFF1C2' : 'fill:var(--c-paper)');
      glow.setAttribute('cx', f(x + dir * S * (69 - 40)));
      glow.setAttribute('cy', f(Y + S * (77.6 - 120)));
      glow.setAttribute('opacity', f(on * 0.9));
    },
  };
}
