// rough.ts — the pencil pass for beat 1.
//
// At t = 0 the page is bare paper with the market street drawn in pencil. The pencil lines are
// Rough.js versions of each layer's own ink paths, generated once and placed *inside* that layer
// (so they parallax with it), merged into a handful of <path> elements per layer. Then:
//   1. the watercolour washes bleed in under the pencil in noisy patches — every layer's
//      wash/under groups are masked by a turbulence field whose threshold rises with t;
//   2. the pencil hands over to the clean ink lines (cross-fade).
// Control: setSketch({ pencil, colour, ink }) each frame (all 0…1), from story(t).
import rough from 'roughjs';
import type { Stack, SvgLayer } from '../scene/layers.ts';
import { NS } from '../lib/ink.ts';

export interface SketchAmounts { pencil: number; colour: number; ink: number }
export interface Sketch { set(a: SketchAmounts): void; layers: string[] }

const mk = (tag: string, attrs: Record<string, string | number>, parent?: Element) => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, String(attrs[k]));
  parent?.appendChild(n);
  return n;
};

/**
 * @param pencilLayers names of layers whose ink gets a pencil twin (the ones the beat-1 camera sees)
 * @param region       only ink paths whose bbox intersects this main-plane-ish x range get a twin
 */
export function buildSketch(stack: Stack, defsSvg: SVGSVGElement, pencilLayers: string[], region: [number, number], lite = false): Sketch {
  // the reveal field, shared by every layer's mask
  const defs = defsSvg.querySelector('defs')!;
  const flt = mk('filter', { id: 'reveal', x: 0, y: 0, width: 1, height: 1, filterUnits: 'objectBoundingBox', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' }, defs);
  mk('feTurbulence', { type: 'fractalNoise', baseFrequency: 0.011, numOctaves: lite ? 2 : 4, seed: 17, result: 'n' }, flt);
  mk('feColorMatrix', { in: 'n', type: 'matrix', values: '0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  1.2 0.3 0 0 -0.25', result: 'a' }, flt);
  const ct = mk('feComponentTransfer', { in: 'a' }, flt);
  const funcA = mk('feFuncA', { type: 'linear', slope: 7, intercept: -7 }, ct);

  const gen = rough.generator();
  const masks: Array<{ layer: SvgLayer; rect: Element }> = [];
  const pencils: SVGGElement[] = [];

  // only the layers the beat-1 camera can see get the reveal (the rest are bare paper anyway)
  const BEAT1 = new Set([...pencilLayers, 'skyObjs', 'skyHigh', 'chars', 'banner', 'birds', 'lakeFar', 'farShore', 'lakeNear']);
  for (const l of stack.layers) {
    if (l.kind !== 'svg' || (lite && !BEAT1.has(l.name))) continue;
    // every svg layer gets a reveal mask for its colour
    const mask = mk('mask', { id: `reveal-${l.name}`, maskUnits: 'userSpaceOnUse', x: -20000, y: -20000, width: 40000, height: 40000 }, l.root);
    const rect = mk('rect', { x: 0, y: 0, width: 10, height: 10, fill: '#fff', filter: 'url(#reveal)' }, mask);
    masks.push({ layer: l, rect });
    if (!pencilLayers.includes(l.name)) continue;
    // pencil twin of this layer's ink
    const strokes: string[] = [];
    const inkPaths = l.root.querySelectorAll<SVGPathElement>('.inkl path');
    let seed = 1;
    inkPaths.forEach((p) => {
      const d = p.getAttribute('d');
      if (!d || d.length < 8) return;
      let bb: DOMRect;
      try { bb = p.getBBox(); } catch { return; }
      if (bb.x + bb.width < region[0] || bb.x > region[1]) return;
      if (bb.width < 9 && bb.height < 9) return; // skip specks and tile scallops — a sketch doesn't draw every tile
      const w = +(p.getAttribute('stroke-width') || 0.7);
      if (w < 0.33) return; // the finest detail (tile courses, cobbles) stays out of the sketch
      const complex = d.length > 320;
      try {
        const dr = gen.path(d, { roughness: complex ? 0.45 : 0.6 + Math.min(0.6, (bb.width + bb.height) / 500), bowing: 1, strokeWidth: w, seed: seed++, preserveVertices: false, disableMultiStroke: complex || bb.width + bb.height < 30 });
        for (const ps of gen.toPaths(dr)) if (ps.d) strokes.push(ps.d);
      } catch { /* rough can't parse a few exotic paths — the ink fallback covers them */ }
    });
    const g = mk('g', { class: 'pencil', 'pointer-events': 'none' }, l.root) as SVGGElement;
    // merge into a few big paths (cheap to render, cheap to fade)
    for (let i = 0; i < strokes.length; i += 400) {
      mk('path', { d: strokes.slice(i, i + 400).join(' '), fill: 'none', stroke: '#7d7883', 'stroke-width': 0.45, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0.75 }, g);
    }
    // a couple of construction lines, like a sketchbook page
    const v = stack.viewAt(l.depth, { x: (region[0] + region[1]) / 2, y: 470, zoom: 1 });
    if (l.name === 'town') {
      mk('path', { d: `M${region[0] - 400} 592.5 L${region[1] + 400} 591.8 M${region[0] - 400} 612.5 L${region[1] + 400} 613.2`, stroke: '#8a8590', 'stroke-width': 0.35, fill: 'none', opacity: 0.6 }, g);
    }
    void v;
    pencils.push(g);
  }

  let last: SketchAmounts = { pencil: -1, colour: -1, ink: -1 };
  let lastMode = '';
  return {
    layers: pencilLayers,
    set(a) {
      // three states: bare paper (washes hidden, no mask), bleeding in (mask), full colour (no mask)
      const mode = a.colour <= 0.001 ? 'paper' : a.colour < 0.999 ? 'bleed' : 'colour';
      if (mode === 'bleed' && !lite) {
        // alpha = 7·(noise − (1 − colour·1.25)) → patches grow from the noise peaks
        const ic = (-7 * (1 - a.colour * 1.25)).toFixed(3);
        if (funcA.getAttribute('intercept') !== ic) funcA.setAttribute('intercept', ic);
        for (const m of masks) {
          const v = m.layer.view;
          const vals = [(v.x - 20).toFixed(0), (v.y - 20).toFixed(0), (v.w + 40).toFixed(0), (v.h + 40).toFixed(0)];
          (['x', 'y', 'width', 'height'] as const).forEach((k, i) => { if (m.rect.getAttribute(k) !== vals[i]) m.rect.setAttribute(k, vals[i]); });
        }
      }
      if (lite && Math.abs(a.colour - last.colour) > 1e-3) {
        // page: the wash fades in under the pencil (the noisy patch reveal is the film's; too costly live)
        for (const m of masks) m.layer.el.style.setProperty('--wash-a', a.colour >= 0.999 ? '1' : Math.pow(a.colour, 0.8).toFixed(3));
      }
      if (mode !== lastMode) {
        for (const m of masks) m.layer.el.style.setProperty('--reveal', mode === 'bleed' && !lite ? `url(#reveal-${m.layer.name})` : 'none');
        for (const m of masks) m.layer.el.classList.toggle('bare-paper', mode === 'paper');
        for (const m of masks) m.layer.el.classList.toggle('sketching', lite && mode !== 'colour');
        lastMode = mode;
      }
      if (Math.abs(a.ink - last.ink) > 1e-3) for (const m of masks) m.layer.el.style.setProperty('--ink-a', a.ink.toFixed(3));
      if (Math.abs(a.pencil - last.pencil) > 1e-3) for (const g of pencils) { g.setAttribute('opacity', a.pencil.toFixed(3)); g.style.display = a.pencil < 0.002 ? 'none' : ''; }
      last = { ...a };
    },
  };
}
