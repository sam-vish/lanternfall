// draw.ts — hand-drawn path helpers shared by every scene module.
// Nothing is ruler-straight: every line bows a little and every point is nudged by a seeded
// random, so the town is the same on every load but never looks like vector clip-art.
import { NS, f } from '../lib/ink.ts';
import { seeded } from '../lib/motion.ts';

export type P2 = readonly [number, number] | readonly number[];
export type Rnd = (a?: number, b?: number) => number;

export const rng = (seed: number): Rnd => seeded(seed);

/** Smooth path through points (Catmull-Rom → cubic Bézier). */
export function smoothPath(pts: P2[], closed = false, tension = 0.5): string {
  const n = pts.length;
  if (n < 2) return '';
  if (n === 2) return `M${f(pts[0][0])} ${f(pts[0][1])}L${f(pts[1][0])} ${f(pts[1][1])}`;
  const P = (i: number) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const k = tension / 3;
    d += `C${f(p1[0] + (p2[0] - p0[0]) * k)} ${f(p1[1] + (p2[1] - p0[1]) * k)} ${f(p2[0] - (p3[0] - p1[0]) * k)} ${f(p2[1] - (p3[1] - p1[1]) * k)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return closed ? d + 'Z' : d;
}

/** Subdivide a polyline and nudge interior points perpendicular to the segment. */
export function wobblePts(pts: P2[], r: Rnd, amp = 0.6, step = 26, closed = false): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const n = pts.length, segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    const k = Math.max(1, Math.round(L / step));
    const nx = -dy / L, ny = dx / L;
    const bow = r(-1, 1) * amp * Math.min(1.6, L / 40);
    for (let j = 0; j < k; j++) {
      const u = j / k;
      const off = j === 0 ? 0 : r(-amp, amp) * 0.6 + Math.sin(Math.PI * u) * bow;
      out.push([a[0] + dx * u + nx * off, a[1] + dy * u + ny * off]);
    }
  }
  if (!closed) out.push([pts[n - 1][0], pts[n - 1][1]]);
  return out;
}

/** A wobbly open line through points. */
export const wl = (pts: P2[], r: Rnd, amp = 0.6, step = 26) => smoothPath(wobblePts(pts, r, amp, step), false);
/** A wobbly closed shape through corner points (corners stay corners: low tension). */
export const wp = (pts: P2[], r: Rnd, amp = 0.6, step = 26) => smoothPath(wobblePts(pts, r, amp, step, true), true, 0.25);
/** Two-point hand line with a slight bow. */
export function hl(x1: number, y1: number, x2: number, y2: number, r: Rnd, bow = 0.5): string {
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, L = Math.hypot(x2 - x1, y2 - y1) || 1;
  const b = r(-1, 1) * bow * Math.min(2, L / 30);
  return `M${f(x1 + r(-0.15, 0.15))} ${f(y1 + r(-0.15, 0.15))}Q${f(mx - ((y2 - y1) / L) * b)} ${f(my + ((x2 - x1) / L) * b)} ${f(x2 + r(-0.15, 0.15))} ${f(y2 + r(-0.15, 0.15))}`;
}
/** A wobbly ellipse. */
export function we(cx: number, cy: number, rx: number, ry: number, r: Rnd, amp = 0.05, n = 10, rot = 0): string {
  const pts: Array<[number, number]> = [];
  const c = Math.cos(rot), s = Math.sin(rot);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, k = 1 + r(-amp, amp);
    const x = Math.cos(a) * rx * k, y = Math.sin(a) * ry * k;
    pts.push([cx + x * c - y * s, cy + x * s + y * c]);
  }
  return smoothPath(pts, true, 0.5);
}
/** Wobbly rectangle. */
export const wr = (x: number, y: number, w: number, h: number, r: Rnd, amp = 0.5) =>
  wp([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], r, amp, 30);

// ------------------------------------------------------------------ planes
// A plane is a group with a wash sub-group (watercolour filter) under an ink sub-group.
// Objects in one plane shouldn't overlap much; put things that occlude each other in
// separate planes, drawn back to front.

export interface Plane { g: SVGGElement; under: SVGGElement; wash: SVGGElement; ink: SVGGElement; glow: SVGGElement }

export function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, parent?: Element | null): SVGElementTagNameMap[K] {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, String(attrs[k]));
  if (parent) parent.appendChild(n);
  return n;
}

export function plane(parent: Element, wash = 'wash', ink: string | null = 'ink'): Plane {
  const g = svgEl('g', {}, parent);
  const u = svgEl('g', { class: 'under' }, g);
  const w = svgEl('g', { class: 'wash', filter: `url(#${wash})` }, g);
  const i = svgEl('g', ink ? { class: 'inkl', filter: `url(#${ink})` } : { class: 'inkl' }, g);
  const gl = svgEl('g', { class: 'glow' }, g);
  return { g, under: u, wash: w, ink: i, glow: gl };
}

/** Wash fill in a named colour (graded per layer through --c-<name>). */
export function wash(parentOrPlane: Plane | Element, d: string, colour: string, opacity = 1): SVGPathElement {
  const parent = 'wash' in parentOrPlane ? parentOrPlane.wash : parentOrPlane;
  const n = svgEl('path', { d, style: `fill:var(--c-${colour})` }, parent);
  if (opacity < 1) n.setAttribute('opacity', String(opacity));
  return n;
}
/** Opaque wash: a crisp solid copy underneath (hides what is behind), the bleeding wash on top. */
export function solidWash(p: Plane, d: string, colour: string, opacity = 1): SVGPathElement {
  svgEl('path', { d, style: `fill:var(--c-${colour})` }, p.under);
  return wash(p, d, colour, opacity);
}
/** Ink stroke. */
export function ink(parentOrPlane: Plane | Element, d: string, w = 0.75, opacity = 1): SVGPathElement {
  const parent = 'ink' in parentOrPlane ? parentOrPlane.ink : parentOrPlane;
  const n = svgEl('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, parent);
  if (opacity < 1) n.setAttribute('opacity', String(opacity));
  return n;
}
/** Paper occluder: hides what is behind (exact shape, under the wash). */
export function paperFill(parentOrPlane: Plane | Element, d: string): SVGPathElement {
  const parent = 'wash' in parentOrPlane ? parentOrPlane.wash : parentOrPlane;
  return svgEl('path', { d, class: 'pp' }, parent);
}
/** Solid ink blot (small dark parts). */
export function blotP(parentOrPlane: Plane | Element, d: string): SVGPathElement {
  const parent = 'ink' in parentOrPlane ? parentOrPlane.ink : parentOrPlane;
  return svgEl('path', { d, fill: 'currentColor' }, parent);
}
