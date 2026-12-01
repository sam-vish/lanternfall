// preview/townsfolk.ts — ?view=townsfolk : the market street's people, the beat-3 hand-off and the
// pelican-on-a-bike easter egg, on a bare ground line.
//   ?t=0.3          story time (hand-off state + colour)
//   ?anim=1         sweep story t 0.24 → 0.42 over 8 s (to capture the hand-off as frames)
//   ?solo=baker     no ambient crowd: one walker of that kind (plus the givers)
//   ?grid=1         fixed 10-unit ticks on the ground (feet-planted check)
//   ?cx ?cy ?zoom ?debug ?clock  as in preview/kit.ts
import { preview } from './kit.ts';
import { createTownsfolk } from '../characters/townsfolk.ts';
import { createEasterEgg } from '../characters/easterEgg.ts';
import { createOllo, OLLO_GAIT } from '../characters/ollo.ts';
import { LANES, DEPTH, OLLO_S } from '../scene/world.ts';
import { look } from '../style/palette.ts';
import { wl, rng } from '../style/draw.ts';
import { NS, f } from '../lib/ink.ts';

export default (stage: HTMLElement) => preview(stage, (stack) => {
  const q = new URLSearchParams(location.search);
  const anim = q.has('anim');
  const solo = q.get('solo');
  const r = rng(5);
  const back = stack.svg('townBack', DEPTH.townBack);
  const chars = stack.svg('chars', DEPTH.chars);
  const mkp = (parent: Element, d: string, w: number, o = 1) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', String(w)); p.setAttribute('opacity', String(o)); p.setAttribute('stroke-linecap', 'round'); parent.appendChild(p); return p; };
  // ground: back-row street line for the easter egg, the main street with its three lanes
  mkp(back.root, wl([[-200, 590], [1500, 590]], r, 0.4, 60), 0.6, 0.6);
  mkp(chars.root, wl([[-400, 592], [1240, 592]], r, 0.4, 60), 0.6, 0.7);
  for (const y of [LANES.back, LANES.mid, LANES.front]) mkp(chars.root, wl([[-400, y + 0.4], [1240, y + 0.4]], r, 0.2, 80), 0.25, 0.35);
  if (q.has('grid')) mkp(chars.root, Array.from({ length: 170 }, (_, i) => `M${-400 + i * 10} 590 l0 26`).join(' '), 0.15, 0.6);

  const egg = createEasterEgg(back.root);
  const tfG = document.createElementNS(NS, 'g') as SVGGElement; chars.root.appendChild(tfG);
  const tf = createTownsfolk(tfG, stack.size.mobile, { ambient: !solo });
  if (solo && solo !== 'none') tf.spawn(solo, +(q.get('sx') ?? 600), (q.get('lane') as 'back' | 'mid' | 'front') ?? 'mid', 1, Infinity);
  const ollo = createOllo(chars.root);
  ollo.g.setAttribute('filter', 'url(#ink-char)');

  // Ollo stand-in: on the front lane, x from story t (≈1194 → 1222 over t 0.30 → 0.405), phase from distance
  const olloX = (t: number) => Math.min(1226, 1194 + (t - 0.3) * (28 / 0.105));
  let lastT = -1;
  const w = window as unknown as { __lf: Record<string, unknown> };
  w.__lf = { ...(w.__lf ?? {}), tf, ollo, egg, chars, back };
  return {
    draw(P) {
      const t = anim ? 0.24 + 0.18 * Math.min(1, P.clock / 8) : P.t;
      const L = anim ? look(t) : P.look;
      const ox = olloX(t);
      const basket = HAND_BASKET(t);
      ollo.draw({ x: ox, y: LANES.front, dir: 1, scale: OLLO_S, mode: 'walk', swim: 0, dist: ox - 1100, go: t === lastT ? 0 : 1, basket, lit: 0, wind: P.wind }, P.clock, P.dt);
      lastT = t;
      tf.draw({ t, look: L, clock: P.clock, dt: P.dt, wind: P.wind, basketAt: () => ollo.basketAt() as [number, number], mobile: stack.size.mobile });
      egg.draw({ look: L, clock: P.clock, dt: P.dt });
      w.__lf.t = t;
      void f; void OLLO_GAIT;
    },
  };
}, { x: 900, y: 560, zoom: 1.6 });

// lanterns in the stand-in basket: one more after each hand-off lands
import { HANDOFFS } from '../story/beats.ts';
const HAND_BASKET = (t: number) => HANDOFFS.filter((h) => t >= h.t1).length;
