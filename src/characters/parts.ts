// parts.ts — small shared pieces for characters: planes with occluders, coloured limbs, vector math.
import { NS, f, limb, type Limb, type Pt, type Vec } from '../lib/ink.ts';

export interface CPlane { g: SVGGElement; occ: SVGGElement; wash: SVGGElement; ink: SVGGElement }

const mk = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent: Element): SVGElementTagNameMap[K] => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, String(attrs[k]));
  parent.appendChild(n);
  return n;
};
export { mk };

/**
 * A character plane: paper occluders (exact shapes, opaque — hide what is behind),
 * then the watercolour wash (bleeds past the lines), then ink on top.
 */
export function cplane(parent: Element, washFilter = 'wash-char'): CPlane {
  const g = mk('g', {}, parent);
  return {
    g,
    occ: mk('g', {}, g),
    wash: mk('g', { filter: `url(#${washFilter})` }, g),
    ink: mk('g', {}, g),
  };
}

/** Exact occluder in paper or a named colour (no filter, so it stays crisp under the wash). */
export const occ = (p: CPlane, colour = 'paper'): SVGPathElement =>
  mk('path', colour === 'paper' ? { class: 'pp' } : { style: `fill:var(--c-${colour})` }, p.occ);
export const wsh = (p: CPlane, colour: string, opacity = 1): SVGPathElement =>
  mk('path', { style: `fill:var(--c-${colour})`, opacity }, p.wash);
export const pn = (p: CPlane | Element, w: number, opacity = 1): SVGPathElement =>
  mk('path', { fill: 'none', stroke: 'currentColor', 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity }, 'ink' in p ? p.ink : p);
export const bl = (p: CPlane | Element): SVGPathElement => mk('path', { fill: 'currentColor' }, 'ink' in p ? p.ink : p);

/** A filled shape: occluder + wash with the same path, and an ink outline. */
export interface Fill { set(d: string, outline?: string | null): void; occ: SVGPathElement; wash: SVGPathElement; line: SVGPathElement }
export function fill(p: CPlane, colour: string, w: number, occColour?: string): Fill {
  const o = occ(p, occColour ?? 'paper');
  const ws = wsh(p, colour);
  const line = pn(p, w);
  return {
    occ: o, wash: ws, line,
    set(d, outline) { o.setAttribute('d', d); ws.setAttribute('d', d); line.setAttribute('d', outline === undefined ? d : outline ?? ''); },
  };
}

/** limb() from ink.ts with a coloured band between the two pen lines. */
export function cLimb(parent: Element, width: number, w: number, colour: string | null): Limb {
  const l = limb(parent, width, w);
  const band = l.g.querySelector('path');
  if (band && colour) { band.classList.remove('pp'); band.removeAttribute('fill'); band.setAttribute('style', `fill:var(--c-${colour})`); }
  return l;
}

export const rot = (p: Pt, c: Pt, deg: number): Vec => {
  const r = (deg * Math.PI) / 180, s = Math.sin(r), k = Math.cos(r);
  const x = p[0] - c[0], y = p[1] - c[1];
  return [c[0] + x * k - y * s, c[1] + x * s + y * k];
};
export const add = (a: Pt, b: Pt): Vec => [a[0] + b[0], a[1] + b[1]];
export const lerpV = (a: Pt, b: Pt, t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const P = (p: Pt) => `${f(p[0])} ${f(p[1])}`;
export const M = (...pts: Pt[]) => 'M' + pts.map(P).join(' ');
/** Quadratic chain: M a Q c1 b Q c2 c … */
export const Q = (a: Pt, ...rest: Pt[]) => { let d = `M${P(a)}`; for (let i = 0; i + 1 < rest.length; i += 2) d += `Q${P(rest[i])} ${P(rest[i + 1])}`; return d; };
export const oval = (cx: number, cy: number, rx: number, ry: number) => `M${f(cx - rx)} ${f(cy)}a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0Z`;

/** Deterministic pseudo-random intervals for idle events (blinks, twitches) from the clock. */
export function blinkAt(clock: number, seed: number, minGap = 2.6, maxGap = 5.2, dur = 0.2): number {
  // walk a seeded sequence of gaps until we pass `clock`
  let s = seed * 9301 + 49297, t = 0.8 + (seed % 7) * 0.31;
  for (let i = 0; i < 400 && t < clock - dur; i++) { s = (s * 16807) % 2147483647; t += minGap + ((s % 1000) / 1000) * (maxGap - minGap); }
  const u = (clock - t) / dur;
  if (u < 0 || u > 1) return 0;
  return Math.sin(Math.PI * u) ** 0.6;
}
