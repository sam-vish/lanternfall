// lake.ts — the water and the far shore.
//   lakeFar  (d 0.32): water wash from the horizon down (reflects the sky near the horizon), the
//                      mountains and far-shore houses mirrored and broken into ripple strokes,
//                      warm light streaks under lit windows, thin drifting ripple lines
//   farShore (d 0.32): a strip of land with a row of small houses — cream walls, red roofs, lit
//                      windows, a church tower, trees, jetty posts
//   lakeNear (d 1)   : ink ripple lines that drift (pooled around the camera), reflections of
//                      characters (flipped, squashed, broken by ripples), glints
import type { Stack, SvgLayer, View } from './layers.ts';
import { DEPTH, HORIZON_Y, WATER, X } from './world.ts';
import { plane, wash, solidWash, ink, wl, wp, wr, hl, rng, smoothPath, svgEl, type Rnd } from '../style/draw.ts';
import { grade, COLOURS, rgb, mix, type Look } from '../style/palette.ts';
import { f } from '../lib/ink.ts';
import { smooth } from '../lib/motion.ts';
import { moonAt, camFromView, starsOf } from './sky.ts';

type V = [number, number];
interface Win { x: number; y: number; w: number; h: number; thr: number; pane: SVGPathElement; glow: SVGCircleElement; streak: SVGPathElement; lit: number }

export interface Lake {
  draw(L: Look, clock: number, dt: number, tChanged: boolean): void;
  /** Mirror an element (by id) in the near water: returns a setter for its placement transform. */
  reflect(id: string): (transform: string, visible: number) => void;
  windows: Win[];
  near: SvgLayer;
}

export function buildLake(stack: Stack, mobile: boolean): Lake {
  const D = DEPTH.lakeFar;
  // ================================================================ far water
  const far = stack.svg('lakeFar', D);
  const r = rng(404);
  const defs = svgEl('defs', {}, far.root);
  const grad = svgEl('linearGradient', { id: 'lake-grad', gradientUnits: 'userSpaceOnUse', x1: 0, y1: HORIZON_Y, x2: 0, y2: HORIZON_Y + 300 }, defs);
  const stops = [0, 0.08, 0.3, 1].map((o) => svgEl('stop', { offset: o }, grad));
  const fp = plane(far.root, mobile ? 'wash-lite' : 'wash-far', null);
  svgEl('path', { d: wr(800, HORIZON_Y - 2, 3600, 900, r, 1), fill: 'url(#lake-grad)' }, fp.wash);
  // mountain reflection: the range mirrored just under the horizon, faint
  const mref: V[] = [];
  for (let x = 1000; x <= 4300; x += 30) mref.push([x, HORIZON_Y + 3 + Math.max(0, 40 - Math.abs(Math.sin(x * 0.004) * 30) - Math.abs(x - 2700) * 0.01) + r(0, 6)]);
  wash(fp, smoothPath([[1000, HORIZON_Y], ...mref, [4300, HORIZON_Y]], true, 0.3), 'mountain', 0.28);
  // the sky colour reflected in a few long horizontal brush strokes
  const strokes: string[] = [];
  for (let i = 0; i < 22; i++) { const y = HORIZON_Y + 3 + Math.pow(i / 22, 1.5) * 34 + r(0, 2), x = r(1000, 4000), len = r(24, 90); strokes.push(wp([[x, y], [x + len, y + r(-0.3, 0.3)], [x + len - 4, y + 1.1], [x + 3, y + 1.2]], r, 0.2)); }
  const skyStrokes = svgEl('path', { d: strokes.join(' '), opacity: 0.35 }, fp.wash);
  const reflG = svgEl('g', {}, far.root);
  const streakG = svgEl('g', { style: 'mix-blend-mode:screen' }, far.root);
  // moonlight on the water: a broken column of pale strokes under the moon, shimmering
  const moonPath = svgEl('path', { fill: 'none', stroke: '#E9E4FF', 'stroke-linecap': 'round', 'stroke-width': 0.8, opacity: 0 }, streakG);
  const farRip = svgEl('g', {}, far.root);
  const farLines = Array.from({ length: mobile ? 30 : 60 }, (_, i) => {
    const y = HORIZON_Y + 4 + Math.pow(i / 60, 1.6) * 160 + r(-1, 1);
    return { x: r(900, 3800), y, len: r(10, 26) * (0.6 + (y - HORIZON_Y) / 120), v: r(1.5, 4), n: svgEl('path', { fill: 'none', stroke: 'currentColor', 'stroke-width': 0.34 + (y - HORIZON_Y) / 500, 'stroke-linecap': 'round', opacity: 0.55 }, farRip) };
  });

  // ================================================================ far shore
  const shore = stack.svg('farShore', D);
  const sr = rng(505);
  const land = plane(shore.root, mobile ? 'wash-lite' : 'wash', 'ink');
  const landTop: V[] = [];
  for (let x = 800; x <= 4400; x += 50) landTop.push([x, HORIZON_Y - 5 - Math.max(0, Math.sin((x - 1500) * 0.0021)) * 7 - sr(0, 2)]);
  const landD = smoothPath([...landTop, [4400, HORIZON_Y + 0.5], [800, HORIZON_Y + 0.5]], true, 0.4);
  solidWash(land, landD, 'grass');
  ink(land, smoothPath(landTop, false, 0.4), 0.5, 0.8);
  ink(land, wl([[800, HORIZON_Y], [4400, HORIZON_Y]], sr, 0.5, 80), 0.55);
  // reeds along the waterline
  const reeds: string[] = [];
  for (let x = 820; x < 4380; x += sr(6, 22)) if (sr() < 0.5) reeds.push(`M${f(x)} ${HORIZON_Y} q${f(sr(-1, 1))} -3 ${f(sr(-1.5, 1.5))} ${f(-sr(3, 7))}`);
  ink(land, reeds.join(' '), 0.35, 0.8);

  const houses = plane(shore.root, mobile ? 'wash-lite' : 'wash', 'ink');
  const glowG = svgEl('g', { style: 'mix-blend-mode:screen' }, shore.root);
  const windows: Win[] = [];
  const yLand = (x: number) => { for (let i = 0; i < landTop.length - 1; i++) if (x >= landTop[i][0] && x < landTop[i + 1][0]) return landTop[i][1] + (landTop[i + 1][1] - landTop[i][1]) * (x - landTop[i][0]) / 50; return HORIZON_Y - 5; };
  const reflWash: Array<[string, string, number]> = [];
  const treeAt = (x: number, base: number, k: number) => {
    const h = sr(7, 12) * k;
    const d = wp([[x - h * 0.35, base], [x - h * 0.45, base - h * 0.6], [x, base - h], [x + h * 0.45, base - h * 0.6], [x + h * 0.35, base]], sr, 0.5);
    wash(houses, d, sr() < 0.5 ? 'foliage' : 'foliageDk');
    ink(houses, d, 0.42, 0.8);
    reflWash.push([d, 'foliageDk', base]);
  };
  // clusters: a village with a church, scattered farms either side
  const spots: Array<[number, 'house' | 'church' | 'tree']> = [];
  for (let x = 900; x < 4300; x += sr(14, 30)) {
    const village = Math.abs(x - 2480) < 420 || Math.abs(x - 3250) < 180 || Math.abs(x - 1700) < 160;
    const roll = sr();
    if (Math.abs(x - 2560) < 12 && !spots.some((s) => s[1] === 'church')) spots.push([x, 'church']);
    else if (village ? roll < 0.72 : roll < 0.16) spots.push([x, 'house']);
    else if (roll < 0.55) spots.push([x, 'tree']);
  }
  spots.forEach(([x, kind]) => {
    const base = yLand(x) + 2;
    if (kind === 'tree') return treeAt(x, base, 1);
    if (kind === 'church') {
      const w = 8.5, h = 14;
      const body = wr(x - w / 2, base - h, w, h, sr, 0.3), roof = wp([[x - w / 2 - 1.5, base - h], [x, base - h - 19], [x + w / 2 + 1.5, base - h]], sr, 0.3);
      solidWash(houses, body, 'wall'); solidWash(houses, roof, 'roofDk');
      ink(houses, body, 0.5); ink(houses, roof, 0.5);
      ink(houses, `M${x} ${base - h - 19} l0 -4 M${x - 1.5} ${base - h - 21.5} l3 0`, 0.36);
      reflWash.push([body, 'wall', base], [roof, 'roofDk', base]);
      addWin(x - 1.1, base - h + 3.5, 2.2, 4, 0.15);
      return;
    }
    const w = sr(8, 13), h = sr(6, 9.5), rh = sr(4.5, 7);
    const body = wr(x - w / 2, base - h, w, h, sr, 0.3);
    const roof = wp([[x - w / 2 - 1.6, base - h + 0.5], [x - w * 0.1, base - h - rh], [x + w * 0.1, base - h - rh], [x + w / 2 + 1.6, base - h + 0.5]], sr, 0.3);
    solidWash(houses, body, sr() < 0.2 ? 'cream' : 'wall');
    solidWash(houses, roof, sr() < 0.25 ? 'roofDk' : 'roof');
    ink(houses, body, 0.42); ink(houses, roof, 0.42);
    reflWash.push([body, 'wall', base], [roof, 'roof', base]);
    const nw = w > 10.5 ? 2 : 1;
    for (let k = 0; k < nw; k++) addWin(x - w / 2 + (w / (nw + 1)) * (k + 1) - 0.9, base - h + sr(1.8, 2.8), 1.8, 2.3, sr(0, 0.6));
    if (sr() < 0.45) ink(houses, `M${f(x + w * 0.22)} ${f(base - h - rh * 0.6)} l0 ${f(-2.6)} l1.4 0 l0 ${f(2)}`, 0.34); // chimney
  });
  function addWin(x: number, y: number, w: number, h: number, thr: number) {
    const pane = svgEl('path', { d: `M${f(x)} ${f(y)}h${f(w)}v${f(h)}h${f(-w)}Z`, stroke: 'currentColor', 'stroke-width': 0.3, style: 'fill:var(--c-shutterDk)' }, houses.ink);
    const glow = svgEl('circle', { cx: f(x + w / 2), cy: f(y + h / 2), r: 5, fill: 'url(#g-warm)', opacity: 0 }, glowG);
    const sy = HORIZON_Y + (HORIZON_Y - (y + h / 2)) * 0.5;
    const segs: string[] = [];
    for (let k = 0; k < 7; k++) { const yy = HORIZON_Y + 2 + k * ((sy - HORIZON_Y) / 4 + 1.6); const ww = w * (1.4 - k * 0.1) + sr(0, 2); segs.push(`M${f(x + w / 2 - ww / 2 + sr(-1, 1))} ${f(yy)} h${f(ww)}`); }
    const streak = svgEl('path', { d: segs.join(' '), stroke: '#FFD58A', 'stroke-width': 0.9, 'stroke-linecap': 'round', fill: 'none', opacity: 0 }, streakG);
    windows.push({ x, y, w, h, thr, pane, glow, streak, lit: 0 });
  }
  // jetty posts and a couple of boats on the far shore
  const posts: string[] = [];
  for (let x = 2300; x < 2700; x += 70) posts.push(`M${x} ${HORIZON_Y - 4} l0.4 7 M${x + 18} ${HORIZON_Y - 3} l0.3 6`);
  ink(houses, posts.join(' '), 0.45);
  // mirrored houses in the water: squashed, broken into horizontal strokes by a stripe mask
  const maskId = 'shore-ripple-mask';
  const mask = svgEl('mask', { id: maskId, maskUnits: 'userSpaceOnUse', x: 0, y: HORIZON_Y, width: 5000, height: 60 }, defs);
  const mstripes: string[] = [];
  for (let y = HORIZON_Y + 0.6; y < HORIZON_Y + 50; y += r(1.3, 2.4)) { const x0 = r(-40, 40); mstripes.push(`M${f(800 + x0)} ${f(y)}h3700v${f(r(0.6, 1.4))}h-3700Z`); }
  const maskPath = svgEl('path', { d: mstripes.join(' '), fill: '#fff' }, mask);
  const reflInner = svgEl('g', { opacity: 0.42 }, reflG);
  const reflScale = svgEl('g', { mask: `url(#${maskId})` }, reflG);
  reflScale.appendChild(reflInner);
  reflWash.forEach(([d, c]) => svgEl('path', { d, style: `fill:var(--c-${c})` }, reflInner));
  // squash: mirror about the horizon, 0.7 tall
  reflInner.setAttribute('transform', `translate(0 ${f(HORIZON_Y)}) scale(1 -0.7) translate(0 ${f(-HORIZON_Y)})`);

  // ================================================================ near water (main plane)
  const near = stack.svg('lakeNear', DEPTH.lakeNear);
  const ndefs = svgEl('defs', {}, near.root);
  // reflection filter: horizontal smear + ripple breaks
  const rf = svgEl('filter', { id: 'refl', x: '-10%', y: '-10%', width: '120%', height: '120%' }, ndefs);
  svgEl('feTurbulence', { type: 'fractalNoise', baseFrequency: '0.006 0.22', numOctaves: 2, seed: 5, result: 'n' }, rf);
  svgEl('feDisplacementMap', { in: 'SourceGraphic', in2: 'n', scale: 11, xChannelSelector: 'R', yChannelSelector: 'G', result: 'dd' }, rf);
  svgEl('feGaussianBlur', { in: 'dd', stdDeviation: '1.6 0.3' }, rf);
  const nearGrad = svgEl('linearGradient', { id: 'near-deep', gradientUnits: 'userSpaceOnUse', x1: 0, y1: WATER, x2: 0, y2: WATER + 320 }, ndefs);
  svgEl('stop', { offset: 0, style: 'stop-color:var(--c-lakeDk)', 'stop-opacity': 0 }, nearGrad);
  svgEl('stop', { offset: 1, style: 'stop-color:var(--c-lakeDk)', 'stop-opacity': 0.55 }, nearGrad);
  svgEl('rect', { x: X.lake0, y: WATER, width: X.lake1 - X.lake0, height: 900, fill: 'url(#near-deep)' }, near.root);
  const nearRefl = svgEl('g', { opacity: 0.32 }, near.root);
  const ripG = svgEl('g', {}, near.root);
  const NR = mobile ? 26 : 52;
  const ripples = Array.from({ length: NR }, (_, i) => ({ u: (i * 0.618) % 1, depth: Math.pow((i + 0.5) / NR, 0.8), len: r(14, 42), v: r(2.5, 6), off: r(0, 1000), n: svgEl('path', { fill: 'none', stroke: 'currentColor', 'stroke-linecap': 'round' }, ripG) }));
  const reflections: Array<{ use: SVGUseElement }> = [];

  // ================================================================ per frame
  let litPrev = -1;
  return {
    windows, near,
    reflect(id) {
      const wrapG = svgEl('g', { filter: 'url(#refl)' }, nearRefl);
      const use = svgEl('use', { href: `#${id}` }, wrapG);
      reflections.push({ use });
      return (transform, visible) => { use.setAttribute('transform', transform); wrapG.setAttribute('opacity', f(visible)); };
    },
    draw(L, clock, dt, tChanged) {
      if (tChanged) {
        const lake = grade(COLOURS.lake, L, D), lakeDk = grade(COLOURS.lakeDk, L, D), lakeLt = grade(COLOURS.lakeLt, L, D);
        stops[0].setAttribute('stop-color', rgb(mix(L.horizon, lakeLt, 0.2)));
        stops[1].setAttribute('stop-color', rgb(mix(L.horizon, lake, 0.5)));
        stops[2].setAttribute('stop-color', rgb(mix(lake, L.top, 0.22)));
        stops[3].setAttribute('stop-color', rgb(lakeDk));
        skyStrokes.setAttribute('fill', rgb(mix(L.horizon, [255, 240, 220], 0.2)));
      }
      // windows come on one by one as it gets dark
      const lamp = L.dn.lamp;
      if (Math.abs(lamp - litPrev) > 0.002 || tChanged) {
        windows.forEach((w) => {
          w.lit = smooth(w.thr, w.thr + 0.3, lamp);
          w.pane.style.fill = w.lit > 0.02 ? rgb(mix(grade(COLOURS.shutterDk, L, D), [255, 214, 140], w.lit)) : '';
          w.glow.setAttribute('opacity', f(w.lit * 0.9));
          w.streak.setAttribute('opacity', f(w.lit * 0.7));
        });
        litPrev = lamp;
      }
      // far ripples drift
      const vf = far.view;
      farLines.forEach((l) => {
        l.x += l.v * dt;
        if (l.x > vf.x + vf.w + 30) l.x = vf.x - 30 - l.len;
        if (l.x < vf.x - 60) l.x = vf.x + vf.w;
        const y = l.y + Math.sin(clock * 0.9 + l.x * 0.05) * 0.3;
        l.n.setAttribute('d', `M${f(l.x)} ${f(y)} q${f(l.len / 2)} -0.6 ${f(l.len)} 0`);
      });
      drawMoonPath(L, clock);
      maskPath.setAttribute('transform', `translate(${f(Math.sin(clock * 0.7) * 3)} 0)`);
      drawNear(near.view, clock);
    },
  };

  function drawMoonPath(L: Look, clock: number) {
    const k = starsOf(L.t);
    if (k < 0.01) { moonPath.setAttribute('opacity', '0'); return; }
    // where the moon is on screen → the same screen x on this layer
    const v = far.view, cam = camFromView(v, D), sv = stack.viewAt(DEPTH.sky, cam);
    const [mx] = moonAt(L.t);
    const x = v.x + ((mx - sv.x) / sv.w) * v.w;
    const segs: string[] = [];
    for (let i = 0; i < 16; i++) {
      const u = i / 16, y = HORIZON_Y + 2.5 + Math.pow(u, 1.4) * 70;
      const ph = Math.sin(clock * (0.9 + (i % 3) * 0.37) + i * 2.3);
      const w = (3 + u * 9) * (0.55 + 0.45 * Math.abs(ph)), jx = Math.sin(clock * 0.6 + i * 1.7) * (1 + u * 3);
      segs.push(`M${f(x + jx - w / 2)} ${f(y)}h${f(w)}`);
    }
    moonPath.setAttribute('d', segs.join(' '));
    moonPath.setAttribute('opacity', f(k * 0.55));
  }

  function drawNear(v: View, clock: number) {
    // pooled ripples: spread over the visible water, drifting left to right, longer and thicker nearer the viewer
    const top = Math.max(WATER + 2, v.y), bot = v.y + v.h;
    if (bot <= top) { ripG.setAttribute('opacity', '0'); return; }
    ripG.setAttribute('opacity', '1');
    ripples.forEach((rp) => {
      const y = WATER + 3 + rp.depth * (bot - WATER + 20);
      const span = v.w + 120;
      const x = v.x - 60 + ((((rp.u * span + clock * rp.v + rp.off) % span) + span) % span);
      if (x < X.lake0 + 6) { rp.n.setAttribute('d', ''); return; }
      const k = 0.6 + rp.depth * 0.9;
      const wob = Math.sin(clock * 1.2 + rp.off) * 0.6;
      rp.n.setAttribute('d', `M${f(x)} ${f(y + wob)} q${f(rp.len * k * 0.5)} ${f(-1.1 * k)} ${f(rp.len * k)} 0`);
      rp.n.setAttribute('stroke-width', f(0.4 + rp.depth * 0.45));
      rp.n.setAttribute('opacity', f(0.45 + rp.depth * 0.35));
    });
  }
}

export { hl as _hl };
export type { Rnd };
