// dock.ts — the wooden dock where Ollo launches and where he sleeps at the end.
//
// Also the end of the street: a stone quay edge at X.slip0 and the slipway that ramps from the
// street (y 600 at x 1235) down into the water (y 640 by x 1280). All on the main plane (layer 'town').
//   dock: X.dock0 → X.dock1, deck top DOCK_Y (624), posts into the water, a bollard with coiled rope,
//   a lantern post at the far end (lit at dusk), a little moored rowboat that bobs.
import { plane, svgEl, wash, ink, wp, wr, hl, we, wl, rng } from '../style/draw.ts';
import { wobble, smooth } from '../lib/motion.ts';
import { f } from '../lib/ink.ts';
import { grade, COLOURS, mix, rgb, type Look } from '../style/palette.ts';
import { X, DOCK_Y, WATER, DEPTH } from './world.ts';
import { Sheet, SP, DP } from './market.ts';

export interface Waterfront { draw(P: { look: Look; clock: number; dt: number; wind: number; tChanged: boolean }): void }

export function buildWaterfront(root: Element, glowG: Element, mobile: boolean): Waterfront {
  const r = rng(1235);
  const wf = mobile ? 'wash-lite' : 'wash';
  // ================================================================ slipway + quay
  const P = plane(root, wf);
  const S = new Sheet(P, r);
  const s0 = X.slip0, s1 = X.slip1;
  const slope = (WATER - 600) / (s1 - s0);     // 40 over 45
  const xEnd = s1 + 22;                         // the ramp runs on under the water a little
  const back = (x: number) => 592 + (x - s0) * slope;   // ramp's back edge
  const front = (x: number) => 618 + (x - s0) * slope;  // ramp's near edge (walkers' lanes 596…612 sit between)
  // quay side face under the ramp's near edge (stone courses), down to the water and on below it
  const face = wp([[s0, front(s0)], [s0 + (WATER - front(s0)) / slope, WATER], [s0 - 2, WATER]], r, 0.2);
  S.fill(face, 'stoneDk', 0, true);
  S.fill(wp([[s0 - 2, WATER], [s0 + 5, WATER], [s0 + 5, WATER + 30], [s0 - 2, WATER + 30]], r, 0.2), 'stoneDk', 0, false, 0.3);
  // ramp surface
  const xw = s0 + (WATER - back(s0)) / slope;            // where the back edge meets the water
  const xf = s0 + (WATER - front(s0)) / slope;          // where the near edge meets the water
  const ramp = wp([[s0 - 2, back(s0)], [xw, WATER], [xf, WATER], [s0 - 2, front(s0)]], r, 0.2);
  S.fill(ramp, 'stone', 1, true);
  const subD = wp([[xf, WATER], [xw, WATER], [xEnd, back(xEnd)], [xEnd, front(xEnd)]], r, 0.2);
  S.fill(subD, 'stoneDk', 1, false, 0.28);
  // big slabs across the ramp (seams parallel to the slope's fall line show as steps)
  let seams = '';
  for (let x = s0 + 9; x < xw - 2; x += 10) seams += hl(x, back(x) + 0.3, x - 0.4, Math.min(front(x) - 0.3, WATER - 0.3), r, 0.15);
  S.line(seams, DP, 0.7);
  S.fill(wp([[s0 + 18, back(s0 + 18) + 3], [xw, WATER], [xf, WATER], [s0 + 18, Math.min(WATER, front(s0 + 18))]], r, 0.3), 'moss', 2, false, 0.4);
  S.line(`M${f(xf)} ${f(WATER)}L${f(s0 - 2)} ${f(front(s0))}L${f(s0 - 2)} ${f(back(s0))}L${f(xw)} ${f(WATER)}`, SP);
  S.line(`M${f(xw)} ${f(WATER)}L${f(xEnd)} ${f(back(xEnd))}M${f(xf)} ${f(WATER)}L${f(xEnd)} ${f(front(xEnd))}`, DP, 0.3);
  // face courses
  let courses = '';
  for (let y = front(s0) + 5; y < WATER; y += 5.5) {
    const xr = Math.min(s0 + 6, s0 + (Math.min(WATER, y) - front(s0)) / slope);
    if (xr - s0 > 1.5) courses += hl(s0, y, xr, y, r, 0.1);
  }
  S.line(courses, DP, 0.75);
  S.line(wl([[s0, front(s0)], [s0, WATER]], r, 0.2, 20), SP);
  // the quay edge running toward the viewer (coping stones along the street's right edge)
  const cope = wp([[s0 - 5, front(s0)], [s0 + 1, front(s0)], [s0 + 1.5, 1180], [s0 - 5.5, 1180]], r, 0.3, 40);
  S.fill(cope, 'stone', 1, true);
  let cj = '';
  for (let y = front(s0) + 10; y < 1180; y += 10 + (y - 600) * 0.05) cj += hl(s0 - 5, y, s0 + 1, y + 0.4, r, 0.1);
  S.line(cope + cj, SP * 0.85);
  S.line(wl([[s0 + 2.5, WATER + 30], [s0 + 2.8, 1180]], r, 0.3, 40), DP, 0.6);
  // water over the submerged part of the ramp: translucent lake + a waterline
  S.line(wl([[xf - 3, WATER], [xw + 8, WATER]], r, 0.25, 12), SP * 0.8);
  S.line(`M${f(s0 + 10)} ${f(WATER + 4)}q6 -1.2 12 0M${f(s0 + 30)} ${f(WATER + 9)}q8 -1.2 16 0M${f(s0 + 6)} ${f(WATER + 15)}q5 -1 10 0`, DP, 0.8);
  // a mooring ring in the quay face + a bit of weed
  S.line(we(s0 + 2.5, 628, 2, 2, r, 0, 8), DP * 1.2);
  S.flush();

  // ================================================================ the dock
  const D = plane(root, wf);
  const T = new Sheet(D, rng(1300));
  const d0 = X.dock0, d1 = X.dock1;
  const deckBack = DOCK_Y - 9, beamTop = DOCK_Y + 2, beamBot = DOCK_Y + 8;
  const postsX: number[] = [];
  for (let x = d0 + 4; x <= d1 - 3; x += (d1 - d0 - 7) / 6) postsX.push(x);
  // underwater: posts fade into the water (drawn first, translucent)
  const under: string[] = [];
  postsX.forEach((x) => under.push(wp([[x - 2.6, WATER], [x + 2.6, WATER], [x + 2.4, WATER + 38], [x - 2.4, WATER + 38]], r, 0.2)));
  T.fill(under.join(''), 'woodDk', 0, false, 0.32);
  T.line(under.join(''), DP, 0.28);
  // posts above the water + cross braces
  const posts: string[] = [];
  postsX.forEach((x, i) => {
    const tall = i === 0 || i === postsX.length - 1 ? 10 : 0;   // end piles stick up above the deck
    posts.push(wp([[x - 2.6, beamBot - (tall ? beamBot - DOCK_Y + tall : 0)], [x + 2.6, beamBot - (tall ? beamBot - DOCK_Y + tall : 0)], [x + 2.6, WATER + 0.5], [x - 2.6, WATER + 0.5]], r, 0.15));
  });
  T.fill(posts.join(''), 'woodDk', 1, true);
  T.line(posts.join(''), SP * 0.85);
  let br = '';
  for (let i = 0; i < postsX.length - 1; i++) br += hl(postsX[i] + 2.6, beamBot + 1, postsX[i + 1] - 2.6, WATER - 1, r, 0.2);
  T.line(br, SP * 0.7, 0.85);
  // deck: the top surface (planks run toward the viewer, so their seams are short near-vertical lines)
  const deck = wp([[d0 - 2, deckBack], [d1 + 2, deckBack], [d1 + 3, beamTop], [d0 - 3, beamTop]], r, 0.2);
  T.fill(deck, 'wood', 2, true);
  let pl = '';
  for (let x = d0 + 2; x < d1; x += 5.2 + r(-0.6, 0.6)) pl += hl(x, deckBack + 0.4, x - 0.5, beamTop - 0.3, r, 0.1);
  T.line(pl, DP * 0.85, 0.8);
  // a few darker planks + nail heads
  const dk: string[] = [];
  for (let k = 0; k < 10; k++) { const x = r(d0, d1 - 6); dk.push(wp([[x, deckBack + 0.5], [x + 5, deckBack + 0.5], [x + 4.6, beamTop - 0.3], [x - 0.4, beamTop - 0.3]], r, 0.1)); }
  T.fill(dk.join(''), 'woodDk', 3, false, 0.35);
  T.line(deck, SP);
  // front beam (stringer)
  const beam = wp([[d0 - 3, beamTop], [d1 + 3, beamTop], [d1 + 3, beamBot], [d0 - 3, beamBot]], r, 0.2);
  T.fill(beam, 'woodDk', 3, true);
  T.line(beam, SP * 0.9);
  let bolts = '';
  postsX.forEach((x) => { bolts += we(x, (beamTop + beamBot) / 2, 0.7, 0.7, r, 0, 6); });
  T.line(bolts, DP);
  // end piles tops (caps)
  [postsX[0], postsX[postsX.length - 1]].forEach((x) => T.line(we(x, DOCK_Y - 10, 2.6, 0.9, r, 0.05, 8), DP));
  // a ladder down into the water at the street end
  const lx = d0 + 14;
  let lad = `M${f(lx - 4)} ${f(beamBot)}L${f(lx - 4.4)} ${f(WATER + 8)}M${f(lx + 4)} ${f(beamBot)}L${f(lx + 4.4)} ${f(WATER + 8)}`;
  for (let y = beamBot + 4; y < WATER + 6; y += 4.5) lad += `M${f(lx - 4.2)} ${f(y)}L${f(lx + 4.2)} ${f(y)}`;
  T.line(lad, SP * 0.75);
  // bollard + coiled rope near the far end
  const bx = d1 - 30;
  const boll = `M${f(bx - 3.4)} ${f(DOCK_Y)}L${f(bx - 2.6)} ${f(DOCK_Y - 7)}Q${f(bx - 4.2)} ${f(DOCK_Y - 8.5)} ${f(bx - 3.4)} ${f(DOCK_Y - 10.5)}L${f(bx + 3.4)} ${f(DOCK_Y - 10.5)}Q${f(bx + 4.2)} ${f(DOCK_Y - 8.5)} ${f(bx + 2.6)} ${f(DOCK_Y - 7)}L${f(bx + 3.4)} ${f(DOCK_Y)}Z`;
  T.fill(boll, 'navy', 4, true); T.line(boll, SP * 0.85);
  const coil = [we(bx - 16, DOCK_Y - 2.2, 8, 2.4, r, 0.04, 12), we(bx - 16, DOCK_Y - 3.6, 6.4, 1.9, r, 0.04, 12), we(bx - 16, DOCK_Y - 4.8, 4.6, 1.4, r, 0.04, 12)];
  T.fill(coil[0], 'canvas', 4); T.line(coil.join('') + `M${f(bx - 8.5)} ${f(DOCK_Y - 2.5)}Q${f(bx - 5)} ${f(DOCK_Y - 9)} ${f(bx - 3)} ${f(DOCK_Y - 8.4)}`, DP * 1.1);
  // lantern post at the far end (lights up at dusk; Ollo sleeps under it in the footer)
  const px = d1 - 6;
  T.fill(wp([[px - 1.6, DOCK_Y - 64], [px + 1.6, DOCK_Y - 64], [px + 2, DOCK_Y], [px - 2, DOCK_Y]], r, 0.1), 'woodDk', 4, true);
  T.line(wp([[px - 1.6, DOCK_Y - 64], [px + 1.6, DOCK_Y - 64], [px + 2, DOCK_Y], [px - 2, DOCK_Y]], r, 0.1) + `M${f(px)} ${f(DOCK_Y - 62)}L${f(px - 12)} ${f(DOCK_Y - 62)}M${f(px - 2)} ${f(DOCK_Y - 54)}L${f(px - 8)} ${f(DOCK_Y - 62)}`, SP * 0.85);
  // tufts of weed and a gull's feather on the deck, ripples around posts
  let rip = '';
  postsX.forEach((x) => { rip += `M${f(x - 7)} ${f(WATER + 1.2)}q3.5 -1 7 0M${f(x + 2)} ${f(WATER + 2.6)}q3 -0.8 6 0`; });
  T.line(rip, DP, 0.8);
  T.flush();
  // the dock lantern hangs from the arm (static hook, swinging body)
  const lanW = wash(D, '', 'lantern');
  const lanLit = svgEl('path', { fill: '#FFD98A', opacity: 0 }, D.ink);
  const lanI = ink(D, '', DP * 1.1);
  const lanGlow = svgEl('circle', { r: 46, fill: 'url(#g-lantern)', opacity: 0 }, glowG);
  const lanPool = svgEl('ellipse', { rx: 34, ry: 4, fill: '#FFD58A', opacity: 0 }, glowG);
  let lanA = 0, lanV = 0;

  // ================================================================ moored rowboat (bobs)
  const B = plane(root, wf);
  const bg = svgEl('g', {}, B.wash);
  const bi = svgEl('g', {}, B.ink);
  const BX = 1440, BY = WATER + 18;
  const hull = `M${-30} ${-8}Q${-28} ${1} ${-22} ${3}L${26} ${3}Q${31} ${-1} ${33} ${-10}L${30} ${-8}Q${0} ${-4} ${-30} ${-8}Z`;
  const inner = `M${-27} ${-7.6}Q${0} ${-3.4} ${29} ${-8}Q${0} ${-1} ${-27} ${-7.6}Z`;
  svgEl('path', { d: hull, style: 'fill:var(--c-teal)' }, bg);
  svgEl('path', { d: `M${-29} ${-4}Q${0} ${0.5} ${32} ${-5.5}L${31.4} ${-3}Q${0} ${2.6} ${-28.6} ${-1.6}Z`, style: 'fill:var(--c-canvas)' }, bg);
  svgEl('path', { d: inner, style: 'fill:var(--c-woodDk)' }, bg);
  const bIn = `${hull}${inner}M${-29} ${-4}Q${0} ${0.5} ${32} ${-5.5}M${-28.6} ${-1.6}Q${0} ${2.6} ${31.4} ${-3}M-8 -5.5l0 3M8 -5.6l0 3M-4 -6 L 26 -19 M -2 -5 L 24 -18`;
  svgEl('path', { d: bIn, fill: 'none', stroke: 'currentColor', 'stroke-width': SP * 0.85, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, bi);
  svgEl('path', { d: 'M24 -18 l4 -1.6 l1 2.6 l-4 1.4z', style: 'fill:var(--c-wood)', stroke: 'currentColor', 'stroke-width': DP }, bi);
  // waterline lap over the hull bottom (static, on top)
  const lapI = ink(B, '', DP * 1.1);
  const rope = ink(B, '', DP * 1.1);

  let lit = 0;
  return {
    draw({ look: L, clock, dt, wind, tChanged }) {
      if (tChanged) lit = smooth(0.0, 0.4, L.dn.lamp);
      // boat: slow bob + roll
      const by = Math.sin(clock * 1.1) * 0.9 + wobble(clock * 0.6, 1) * 0.5;
      const rot = Math.sin(clock * 0.8 + 1) * 1.6 + wind * 0.4;
      const tr = `translate(${f(BX)} ${f(BY + by)}) rotate(${f(rot)})`;
      bg.setAttribute('transform', tr); bi.setAttribute('transform', tr);
      lapI.setAttribute('d', `M${f(BX - 36)} ${f(BY + 3.6)}q8 -1.5 16 0M${f(BX - 14)} ${f(BY + 3.2 + by * 0.2)}q10 -1.4 20 0M${f(BX + 12)} ${f(BY + 3.4)}q9 -1.4 18 0M${f(BX - 26)} ${f(BY + 8)}q7 -1 14 0M${f(BX + 18)} ${f(BY + 9)}q6 -1 12 0`);
      // mooring rope: bollard → bow ring, sagging into the water a little
      const a = (rot * Math.PI) / 180;
      const bowX = BX + 31 * Math.cos(a) + 8 * Math.sin(a), bowY = BY + by + 31 * Math.sin(a) - 8 * Math.cos(a);
      const bx2 = X.dock1 - 30;
      rope.setAttribute('d', `M${f(bx2 + 3)} ${f(DOCK_Y - 8)}Q${f((bx2 + bowX) / 2 + 6)} ${f(DOCK_Y + 22 + by)} ${f(bowX)} ${f(bowY)}`);
      // dock lantern
      lanV += (-lanA * 9 + wind * 0.5 + wobble(clock * 0.8, 1) * 0.3 - lanV * 1.1) * dt;
      lanA += lanV * dt;
      const hx = X.dock1 - 17, hy = DOCK_Y - 62;
      const c = Math.cos(lanA), s = Math.sin(lanA);
      const Tt = (x: number, y: number) => `${f(hx + x * c + y * s)} ${f(hy - x * s + y * c)}`;
      const body = `M${Tt(-3.4, 6)}L${Tt(3.4, 6)}L${Tt(4.2, 15)}L${Tt(-4.2, 15)}Z`;
      lanW.setAttribute('d', body);
      lanLit.setAttribute('d', body); if (tChanged) lanLit.setAttribute('opacity', f(lit * 0.95));
      lanI.setAttribute('d', `M${f(hx)} ${f(hy)}L${Tt(0, 4)}M${Tt(-4.6, 6)}L${Tt(0, 2.6)}L${Tt(4.6, 6)}Z` + body + `M${Tt(0, 6)}L${Tt(0, 15)}M${Tt(-3, 15)}L${Tt(3, 15)}L${Tt(2, 17)}L${Tt(-2, 17)}Z`);
      const gc = [hx + 10 * s, hy + 10 * c];
      lanGlow.setAttribute('cx', f(gc[0])); lanGlow.setAttribute('cy', f(gc[1]));
      lanPool.setAttribute('cx', f(gc[0])); lanPool.setAttribute('cy', f(DOCK_Y - 3));
      if (tChanged) { lanGlow.setAttribute('opacity', f(lit)); lanPool.setAttribute('opacity', f(lit * 0.35)); }
    },
  };
}

// keep the palette helpers referenced (lantern light colour is graded like the windows)
export const _grade = (L: Look) => rgb(mix(grade(COLOURS.glass, L, DEPTH.town), [255, 214, 140], 1));
