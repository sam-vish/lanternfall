// wash.ts — the watercolour filter and the ink wobble, defined once in a hidden <svg> and
// referenced by url(#…) from every layer.
//
//  #wash      flat fills pushed out past the ink by low-frequency turbulence, with pigment
//             granulation (alpha varies with a fine noise) and darker pooled edges.
//  #wash-lite the same bleed without granulation/edges — far layers on mobile, perf fallback.
//  #ink       the line-art-animation wobble (turbulence 0.6, displacement 0.45, blur 0.12),
//             scaled for our scene units.
import { NS } from '../lib/ink.ts';

const mk = (tag: string, attrs: Record<string, string | number>, parent: Element) => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, String(attrs[k]));
  parent.appendChild(n);
  return n;
};

export interface WashOpts { bleed?: number; freq?: number; seed?: number; edge?: number; edgeA?: number }

export function washFilter(defs: Element, id: string, { bleed = 4.2, freq = 0.045, seed = 3, edge = 1.1, edgeA = 2.2 }: WashOpts = {}, lite = false) {
  const f = mk('filter', { id, x: '-8%', y: '-8%', width: '116%', height: '116%', 'color-interpolation-filters': 'sRGB' }, defs);
  // 1. bleed: the shape's edge wanders a few units past (and short of) the ink line
  mk('feTurbulence', { type: 'fractalNoise', baseFrequency: freq, numOctaves: lite ? 2 : 3, seed, result: 'n' }, f);
  mk('feDisplacementMap', { in: 'SourceGraphic', in2: 'n', scale: bleed, xChannelSelector: 'R', yChannelSelector: 'G', result: 'd' }, f);
  if (lite) return f;
  // 2. granulation: pigment settles unevenly — modulate alpha with a fine noise (0.72 … 1)
  mk('feTurbulence', { type: 'fractalNoise', baseFrequency: 0.6, numOctaves: 2, seed: seed + 5, result: 'g' }, f);
  mk('feColorMatrix', { in: 'g', type: 'matrix', values: '0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -0.55 1.12', result: 'ga' }, f);
  // 3. blooms: big soft variations in density across a wash (wet-in-wet)
  mk('feTurbulence', { type: 'fractalNoise', baseFrequency: freq * 0.35, numOctaves: 2, seed: seed + 11, result: 'b' }, f);
  mk('feColorMatrix', { in: 'b', type: 'matrix', values: '0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -0.7 1.25', result: 'ba' }, f);
  mk('feComposite', { in: 'ga', in2: 'ba', operator: 'arithmetic', k1: 1, k2: 0, k3: 0, k4: 0, result: 'tex' }, f);
  mk('feComposite', { in: 'd', in2: 'tex', operator: 'in', result: 'w' }, f);
  // 4. pooled edges: pigment collects where the wash dries — darken a thin band inside the edge
  mk('feGaussianBlur', { in: 'd', stdDeviation: edge, result: 'bl' }, f);
  mk('feComposite', { in: 'd', in2: 'bl', operator: 'arithmetic', k1: 0, k2: 1, k3: -1, k4: 0, result: 'edgeA' }, f);
  mk('feColorMatrix', { in: 'edgeA', type: 'matrix', values: `0 0 0 0 0.16  0 0 0 0 0.12  0 0 0 0 0.16  0 0 0 ${edgeA} 0`, result: 'edge' }, f);
  const m = mk('feMerge', {}, f);
  mk('feMergeNode', { in: 'w' }, m);
  mk('feMergeNode', { in: 'edge' }, m);
  return f;
}

function alpha(k: number) {
  const n = document.createElementNS(NS, 'feFuncA');
  n.setAttribute('type', 'linear'); n.setAttribute('slope', String(k));
  return n;
}

/** Ink wobble from line-art-animation, tuned for a scene pen of ~0.75 units. */
export function inkFilter(defs: Element, id: string, scale = 0.55, lite = false) {
  const f = mk('filter', { id, x: '-2%', y: '-2%', width: '104%', height: '104%' }, defs);
  mk('feTurbulence', { type: 'fractalNoise', baseFrequency: 0.55, numOctaves: 1, seed: 7, result: 'n' }, f);
  mk('feDisplacementMap', { in: 'SourceGraphic', in2: 'n', scale, xChannelSelector: 'R', yChannelSelector: 'G', result: 'd' }, f);
  if (!lite) mk('feGaussianBlur', { in: 'd', stdDeviation: 0.1 }, f);
  return f;
}

/** Soft radial glow gradient for lights (windows, lanterns) on the screen-blended glow layers. */
export function glowGradient(defs: Element, id: string, colour: string, a = 0.85) {
  const g = mk('radialGradient', { id }, defs);
  mk('stop', { offset: 0, 'stop-color': colour, 'stop-opacity': a }, g);
  mk('stop', { offset: 0.35, 'stop-color': colour, 'stop-opacity': a * 0.42 }, g);
  mk('stop', { offset: 1, 'stop-color': colour, 'stop-opacity': 0 }, g);
  return g;
}

/** Build the shared defs <svg>. Called once at boot. */
/**
 * quality 'film': the full watercolour (bleed + granulation + blooms + pooled edges) — rendered offline.
 * quality 'page': the bleed only (one turbulence + displacement) — the paper grain overlay carries the texture,
 * and the live page has to hold 60 fps (each filter primitive is a GPU pass, ×200 filtered groups).
 */
export function installDefs(mobile: boolean, quality: 'film' | 'page' = 'film'): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg') as SVGSVGElement;
  svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.id = 'lf-defs';
  svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  const defs = mk('defs', {}, svg);
  const lite = quality === 'page';
  washFilter(defs, 'wash', { bleed: 4.2, freq: 0.045, seed: 3 }, lite);
  washFilter(defs, 'wash-char', { bleed: 2.6, freq: 0.09, seed: 21, edge: 0.7, edgeA: 1.1 }, lite);   // smaller features for characters
  washFilter(defs, 'wash-far', { bleed: 6, freq: 0.03, seed: 8 }, mobile || lite); // far layers
  washFilter(defs, 'wash-lite', { bleed: 3, freq: 0.045, seed: 3 }, true);
  inkFilter(defs, 'ink', 0.55, lite);
  inkFilter(defs, 'ink-char', 0.9, lite);
  // page mode: one filter per layer — a gentle hand-drawn wobble over wash and ink together
  for (const [id, scale, freq] of [['layer-wobble', 1.6, 0.06], ['layer-wobble-far', 2.4, 0.035]] as const) {
    const f = mk('filter', { id, x: '-1%', y: '-1%', width: '102%', height: '102%' }, defs);
    mk('feTurbulence', { type: 'fractalNoise', baseFrequency: freq, numOctaves: 2, seed: 5, result: 'n' }, f);
    mk('feDisplacementMap', { in: 'SourceGraphic', in2: 'n', scale, xChannelSelector: 'R', yChannelSelector: 'G' }, f);
  }
  glowGradient(defs, 'g-warm', '#FFD58A');
  glowGradient(defs, 'g-lantern', '#FFE3A1', 0.9);
  document.body.prepend(svg);
  return svg;
}
