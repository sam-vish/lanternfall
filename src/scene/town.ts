// town.ts — the winding street of 2–3 storey houses: shutters, balconies, doors that open, lit windows.
//
// Layers (built in this order):
//   townBack (d 0.86)  a back row of taller houses, a bell tower and trees peeking above and between the
//                      front row — the street seems to wind up the hill behind.
//   town     (d 1)     street paving (y 592 → 1160), the front row of houses (fronts at y 592), market stalls
//                      and strings (market.ts), the slipway, quay and dock (dock.ts), one screen-blended glow group.
//   townFore (d 1.35)  a few foreground props (lamp post, pots, crates) — buildTownFore().
//
// Houses alternate between two planes (A, B) so neighbours can overlap without one's ink showing through the
// other's wash. Everything that moves (doors, hanging signs, flags, lanterns, the boat) lives in its own small
// plane so the wash filter of the big static planes never re-renders.
import type { Stack, SvgLayer } from './layers.ts';
import { type Look, registerColours, grade, COLOURS, mix, rgb } from '../style/palette.ts';
import { plane, wash, solidWash, ink, svgEl, wl, wp, wr, hl, we, rng, smoothPath, type Plane, type Rnd } from '../style/draw.ts';
import { pendulum, wobble, smooth, clamp, type Pendulum } from '../lib/motion.ts';
import { hang, f } from '../lib/ink.ts';
import { DEPTH, DOORS, X, SP, DP } from './world.ts';
import { Sheet, letter, buildMarket, crate, pile, type Anchor } from './market.ts';
import { buildWaterfront } from './dock.ts';

registerColours({
  glass: '#8E9FB6',
  interior: '#4B3C3E',
  wallPeach: '#F2D0AE', wallOchre: '#EDC98F', wallRose: '#EEC4B2', wallWhite: '#F8EEDC', wallBlue: '#D3DEE2', wallSage: '#DCE0BC',
  roofOld: '#C8613F', roofLt: '#E27755',
  shutterGreen: '#5E8F6A',
  sett: '#D9CFBC', settDk: '#BFB29C', flag: '#E6DCC8',
  brick: '#C46A4C',
});

export const BASE = 592;
const WARM: [number, number, number] = [255, 212, 138];

export interface Win { el: SVGElement; x: number; y: number; w: number; h: number; thr: number; glow: SVGEllipseElement; lit: number; depth: number }

export interface Town {
  /** The three opening doors, in order. x = door centre (DOORS[i]), y = threshold (street level), w/h = opening size. */
  doors: Array<{ x: number; y: number; w: number; h: number }>;
  setDoors(open: number[]): void;
  /** clickable lit windows for later interactions: element + centre */
  windows: Array<{ el: SVGElement; x: number; y: number }>;
  draw(P: { look: Look; clock: number; dt: number; wind: number; tChanged: boolean }): void;
  layers: SvgLayer[];
}

// ================================================================== drawing context for one house
interface Ctx { S: Sheet; P: Plane; r: Rnd; glowG: Element; wins: Win[]; depth: number; holes: Hole[]; glints?: string[]; groups?: Map<number, { el: SVGPathElement; d: string[] }> }

/** Flush a house: batched washes + ink, then the window glints on top. */
function flushCtx(C: Ctx): void {
  C.groups?.forEach((g) => g.el.setAttribute('d', g.d.join('')));
  C.S.flush();
  if (C.glints?.length) svgEl('path', { d: C.glints.join(''), fill: 'none', stroke: 'var(--c-bloomWhite)', 'stroke-width': 0.9, 'stroke-linecap': 'round', opacity: 0.75 }, C.P.ink);
  C.glints = [];
}
interface Hole { x0: number; x1: number; y0: number; y1: number }

const rectD = (x: number, y: number, w: number, h: number) => `M${f(x)} ${f(y)}L${f(x + w)} ${f(y)}L${f(x + w)} ${f(y + h)}L${f(x)} ${f(y + h)}Z`;
const archD = (x: number, y: number, w: number, h: number) => {
  const rr = w / 2;
  return `M${f(x)} ${f(y + h)}L${f(x)} ${f(y + rr)}Q${f(x)} ${f(y)} ${f(x + rr)} ${f(y)}Q${f(x + w)} ${f(y)} ${f(x + w)} ${f(y + rr)}L${f(x + w)} ${f(y + h)}Z`;
};

/** A lit-able pane: its own element in the plane's ink group (above the wash, under the frame lines). */
function pane(C: Ctx, d: string, x: number, y: number, w: number, h: number, thr: number, list = true): SVGPathElement {
  let el: SVGPathElement;
  if (C.depth !== DEPTH.town) {
    // back row: panes share one element per light-up threshold (they come on in waves)
    thr = Math.round(thr * 7) / 7;
    C.groups ??= new Map();
    let g = C.groups.get(thr);
    if (!g) { g = { el: svgEl('path', { style: 'fill:var(--c-glass)' }, C.P.ink), d: [] }; C.groups.set(thr, g); }
    g.d.push(d);
    el = g.el;
  } else el = svgEl('path', { d, style: 'fill:var(--c-glass)' }, C.P.ink);
  const glow = svgEl('ellipse', { cx: f(x + w / 2), cy: f(y + h / 2), rx: f(w * 1.1 + 9), ry: f(h * 0.9 + 9), fill: 'url(#g-warm)', opacity: 0 }, C.glowG);
  if (list) C.wins.push({ el, x: x + w / 2, y: y + h / 2, w, h, thr, glow, lit: -1, depth: C.depth });
  if (w > 5 && h > 8) {
    (C.glints ??= []).push(`M${f(x + w * 0.62)} ${f(y + h * 0.18)}l${f(-w * 0.22)} ${f(h * 0.2)}M${f(x + w * 0.8)} ${f(y + h * 0.2)}l${f(-w * 0.12)} ${f(h * 0.11)}`);
  }
  return el;
}

interface WinOpts { arch?: boolean; shut?: 'open' | 'closed' | 'none'; box?: string | null; curtain?: boolean; surround?: boolean; lintel?: boolean; shutC?: string; thr?: number; frameC?: string; bars?: number }

function windowAt(C: Ctx, x: number, y: number, w: number, h: number, o: WinOpts = {}): void {
  const { S, r } = C;
  const shut = o.shut ?? 'open';
  const shutC = o.shutC ?? 'shutter';
  if (o.surround) S.shape(o.arch ? archD(x - 2.4, y - 2.4, w + 4.8, h + 2.4) : wr(x - 2.4, y - 2.4, w + 4.8, h + 2.4, r, 0.2), 'stone', 1, DP);
  if (o.lintel && !o.arch) { S.shape(wr(x - 3.2, y - 5, w + 6.4, 3.4, r, 0.15), 'stone', 2, DP * 1.2); S.line(`M${f(x + w / 2 - 1.4)} ${f(y - 5)}l0.4 3.4M${f(x + w / 2 + 1.4)} ${f(y - 5)}l-0.4 3.4`, DP * 0.8); }
  const d = o.arch ? archD(x, y, w, h) : wr(x, y, w, h, r, 0.15);
  if (shut !== 'closed') {
    pane(C, d, x, y, w, h, o.thr ?? r(0, 0.62));
    if (o.curtain) {
      const cd = `M${f(x + 0.5)} ${f(y + (o.arch ? w / 2 : 0.6))}Q${f(x + w * 0.42)} ${f(y + h * 0.3)} ${f(x + w * 0.2)} ${f(y + h * 0.62)}Q${f(x + w * 0.1)} ${f(y + h * 0.75)} ${f(x + 0.5)} ${f(y + h * 0.7)}Z` +
        `M${f(x + w - 0.5)} ${f(y + (o.arch ? w / 2 : 0.6))}L${f(x + w - 0.5)} ${f(y + h * 0.7)}Q${f(x + w * 0.9)} ${f(y + h * 0.75)} ${f(x + w * 0.8)} ${f(y + h * 0.62)}Q${f(x + w * 0.58)} ${f(y + h * 0.3)} ${f(x + w - 0.5)} ${f(y + (o.arch ? w / 2 : 0.6))}Z`;
      svgEl('path', { d: cd, style: 'fill:var(--c-canvas)', stroke: 'currentColor', 'stroke-width': DP * 0.8, 'stroke-linejoin': 'round' }, C.P.ink);
    }
    // frame + glazing bars
    S.line(d, SP * 0.85);
    const mx = x + w / 2, ty = o.arch ? y + w * 0.5 : y;
    const bars = o.bars ?? 1;
    let m = `M${f(mx)} ${f(y + 0.6)}L${f(mx)} ${f(y + h)}`;
    for (let k = 1; k <= bars; k++) { const yy = ty + ((y + h - ty) * k) / (bars + 1); m += `M${f(x)} ${f(yy)}L${f(x + w)} ${f(yy)}`; }
    if (o.arch) m += `M${f(x)} ${f(ty)}L${f(x + w)} ${f(ty)}`;
    S.line(m, DP * 1.1);
  }
  // sill
  S.shape(wr(x - 3, y + h, w + 6, 2.4, r, 0.15), 'stone', 2, SP * 0.75);
  // shutters
  const slats = (sx: number, sw: number) => {
    const s: string[] = [];
    for (let yy = y + 3.2; yy < y + h - 2; yy += 2.7) s.push(`M${f(sx + 1.2)} ${f(yy)}L${f(sx + sw - 1.2)} ${f(yy + 0.3)}`);
    s.push(`M${f(sx + 0.6)} ${f(y + h * 0.5)}L${f(sx + sw - 0.6)} ${f(y + h * 0.5)}`);
    return s.join('');
  };
  if (shut === 'open') {
    const sw = w * 0.5 + 0.6;
    const top = o.arch ? y + w * 0.35 : y;
    [[x - sw - 1.2, top], [x + w + 1.2, top]].forEach(([sx, sy]) => {
      const sd = wr(sx, sy, sw, y + h - sy, r, 0.2);
      S.fill(sd, shutC, 2); S.line(sd, SP * 0.75); S.line(slats(sx, sw), DP * 0.65);
    });
  } else if (shut === 'closed') {
    const sd = o.arch ? archD(x, y, w, h) : wr(x, y, w, h, r, 0.15);
    S.fill(sd, shutC, 2); S.line(sd, SP * 0.85); S.line(slats(x, w) + `M${f(x + w / 2)} ${f(y + 0.5)}L${f(x + w / 2)} ${f(y + h)}`, DP * 0.65);
  }
  // flower box with geraniums trailing over
  if (o.box) {
    const by = y + h + 3.6;
    const bd = wr(x - 1.5, by, w + 3, 4.4, r, 0.15);
    S.fill(bd, o.box, 3); S.line(bd, SP * 0.75);
    const bl: string[] = [], lf: string[] = [], pk: string[] = [];
    for (let xx = x; xx <= x + w + 0.1; xx += 2.6) {
      const c = we(xx + r(-0.4, 0.4), by - 0.6 + r(-0.6, 0.4), 2, 1.8, r, 0.15, 7);
      (r() < 0.75 ? bl : pk).push(c);
      if (r() < 0.6) lf.push(we(xx + r(-1, 1), by + 5.2 + r(0, 2.2), 1.3, 1.6, r, 0.2, 6));
    }
    S.fill(lf.join(''), 'foliage', 4); S.line(lf.join(''), DP * 0.6);
    S.fill(bl.join(''), 'geranium', 4); if (pk.length) S.fill(pk.join(''), 'bloomPink', 4);
    S.line(bl.join('') + pk.join(''), DP * 0.6);
  }
}

/** Plain or panelled street door with a stone step; the door wash is level 2 over the wall. */
function doorAt(C: Ctx, cx: number, w: number, h: number, colour: string, o: { arch?: boolean; fan?: boolean; glassTop?: boolean; step?: boolean } = {}): void {
  const { S, r } = C;
  const x = cx - w / 2, y = BASE - h;
  S.shape(o.arch ? archD(x - 2.6, y - 2.6, w + 5.2, h + 2.6) : wr(x - 2.6, y - 3, w + 5.2, h + 3, r, 0.2), 'stone', 1, DP);
  const d = o.arch ? archD(x, y, w, h) : wr(x, y, w, h, r, 0.15);
  S.fill(d, colour, 2); S.line(d, SP * 0.9);
  const pl: string[] = [];
  const top = o.arch ? y + w * 0.5 + 2 : y + 3;
  if (o.glassTop) {
    pane(C, wr(x + 2.6, top, w - 5.2, h * 0.28, r, 0.1), x + 2.6, top, w - 5.2, h * 0.28, r(0, 0.5));
    S.line(wr(x + 2.6, top, w - 5.2, h * 0.28, r, 0.1) + `M${f(cx)} ${f(top)}l0 ${f(h * 0.28)}`, DP);
    pl.push(wr(x + 2.6, top + h * 0.28 + 3, w - 5.2, h * 0.5, r, 0.1));
  } else {
    const ph = (BASE - 4 - top) / 2 - 1.5;
    pl.push(wr(x + 2.4, top, w / 2 - 3.4, ph, r, 0.1), wr(cx + 1, top, w / 2 - 3.4, ph, r, 0.1), wr(x + 2.4, top + ph + 3, w / 2 - 3.4, ph, r, 0.1), wr(cx + 1, top + ph + 3, w / 2 - 3.4, ph, r, 0.1));
  }
  S.line(pl.join(''), DP);
  S.fill(we(x + w - 3.2, y + h * 0.55, 0.8, 0.8, r, 0, 6), 'awningDk', 3);
  S.line(we(x + w - 3.2, y + h * 0.55, 0.8, 0.8, r, 0, 6), DP);
  if (o.fan && !o.arch) {
    const fd = `M${f(x)} ${f(y - 3)}Q${f(cx)} ${f(y - 3 - w * 0.55)} ${f(x + w)} ${f(y - 3)}Z`;
    pane(C, fd, x, y - 3 - w * 0.4, w, w * 0.4, r(0, 0.4));
    let rays = fd;
    for (let k = 1; k < 5; k++) { const a = Math.PI * (k / 5); rays += `M${f(cx)} ${f(y - 3)}L${f(cx - Math.cos(a) * w * 0.48)} ${f(y - 3 - Math.sin(a) * w * 0.42)}`; }
    S.line(rays, DP);
  }
  if (o.step !== false) S.shape(wr(x - 4, BASE - 2.2, w + 8, 2.6, r, 0.15), 'stone', 3, SP * 0.75);
}

// ------------------------------------------------------------------ roofs
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

/** Tile courses: scalloped rows between two sloping sides, broken around holes (chimneys, dormers). */
function tileCourses(C: Ctx, left: (y: number) => number, right: (y: number) => number, yEave: number, yTop: number, step = 4.6, tw = 4.2): string {
  const { r } = C;
  const out: string[] = [];
  let row = 0;
  for (let y = yEave - 0.6; y > yTop + 2.2; y -= step, row++) {
    const xl = left(y) + 0.8, xr = right(y) - 0.8;
    let x = xl + (row % 2 ? tw / 2 : 0) - (row % 2 ? tw : 0);
    let pen = false;
    let s = '';
    while (x < xr) {
      const a = Math.max(xl, x), b = Math.min(xr, x + tw);
      const blocked = C.holes.some((h) => b > h.x0 && a < h.x1 && y > h.y0 && y - step < h.y1);
      if (blocked || b - a < 1) { pen = false; x += tw; continue; }
      if (!pen) { s += `M${f(a)} ${f(y - 1)}`; pen = true; }
      const full = b - a > tw * 0.8;
      s += full ? `Q${f((a + b) / 2)} ${f(y + 2.6 + r(-0.25, 0.25))} ${f(b)} ${f(y - 1 + r(-0.15, 0.15))}` : `L${f(b)} ${f(y - 1)}`;
      if (full && b < xr - 0.5 && r() < 0.85) s += `L${f(b + r(-0.2, 0.2))} ${f(y - step + 1.2)}M${f(b)} ${f(y - 1)}`;
      x += tw;
    }
    out.push(s);
  }
  return out.join('');
}

/** A few darker tiles scattered on a roof (watercolour variation). */
function oddTiles(C: Ctx, left: (y: number) => number, right: (y: number) => number, yEave: number, yTop: number, n: number, colour = 'roofDk'): void {
  const { r } = C;
  const ds: string[] = [];
  for (let k = 0; k < n; k++) {
    const y = lerp(yEave - 3, yTop + 6, r());
    const x = lerp(left(y) + 4, right(y) - 6, r());
    if (C.holes.some((h) => x + 5 > h.x0 && x < h.x1 && y > h.y0 && y - 5 < h.y1)) continue;
    const tw = 4.6 * (r() < 0.4 ? 2 : 1);
    ds.push(`M${f(x)} ${f(y - 4.6)}L${f(x + tw)} ${f(y - 4.6)}L${f(x + tw)} ${f(y)}Q${f(x + tw / 2)} ${f(y + 2.2)} ${f(x)} ${f(y)}Z`);
  }
  C.S.fill(ds.join(''), colour, 2, false, 0.75);
}

function chimney(C: Ctx, x: number, w: number, yBase: number, yTop: number, colour: string): void {
  const { S, r } = C;
  C.holes.push({ x0: x - 1, x1: x + w + 1, y0: yTop - 8, y1: yBase + 0.5 });
  const d = wp([[x, yTop], [x + w, yTop], [x + w + 0.3, yBase], [x - 0.3, yBase]], r, 0.2);
  S.fill(d, colour, 3, true); S.line(d, SP * 0.85);
  S.shape(wr(x - 2, yTop - 3.2, w + 4, 3.4, r, 0.15), 'stoneDk', 4, SP * 0.8);
  // pots
  const pots: string[] = [];
  const n = w > 12 ? 2 : 1;
  for (let k = 0; k < n; k++) { const px = x + (w / (n + 1)) * (k + 1); pots.push(wp([[px - 1.8, yTop - 8], [px + 1.8, yTop - 8], [px + 2.2, yTop - 3.2], [px - 2.2, yTop - 3.2]], r, 0.1)); }
  S.fill(pots.join(''), 'orange', 4); S.line(pots.join(''), SP * 0.7);
  if (colour === 'brick') { // brick courses
    const b: string[] = [];
    for (let yy = yTop + 3; yy < yBase - 1; yy += 3.2) b.push(`M${f(x + 0.6)} ${f(yy)}L${f(x + w - 0.6)} ${f(yy)}`);
    S.line(b.join(''), DP * 0.6, 0.7);
  }
}

/** Hip roof seen from the street: trapezoid with scalloped tile courses, ridge caps, gutter on the eave. */
function hipRoof(C: Ctx, x0: number, x1: number, eave: number, h: number, ov: number, inset: number, colour: string): void {
  const { S, r } = C;
  const top = eave - h;
  const left = (y: number) => lerp(x0 - ov, x0 + inset, (eave - y) / h), right = (y: number) => lerp(x1 + ov, x1 - inset, (eave - y) / h);
  const d = wp([[x0 + inset, top], [x1 - inset, top], [x1 + ov, eave], [x0 - ov, eave]], r, 0.35);
  S.fill(d, colour, 2, true);
  S.fill(wp([[x0 + inset, top], [x1 - inset, top], [right(top + h * 0.3), top + h * 0.3], [left(top + h * 0.3), top + h * 0.3]], r, 0.3), 'roofDk', 2, false, 0.4);
  oddTiles(C, left, right, eave, top, Math.round((x1 - x0) / 14));
  S.line(d, SP);
  S.line(tileCourses(C, left, right, eave, top), DP);
  // hip lines + ridge caps
  S.line(hl(x0 - ov + 1, eave - 0.5, x0 + inset, top, r, 0.4) + hl(x1 + ov - 1, eave - 0.5, x1 - inset, top, r, 0.4), SP * 0.8);
  let cap = `M${f(x0 + inset - 1)} ${f(top + 0.4)}`;
  for (let x = x0 + inset - 1; x < x1 - inset; x += 4.4) cap += `Q${f(x + 2.2)} ${f(top - 2.6)} ${f(Math.min(x1 - inset + 1, x + 4.4))} ${f(top + 0.4)}`;
  S.fill(cap + 'Z', 'roofDk', 3); S.line(cap, SP * 0.8);
  // gutter
  const g = wr(x0 - ov - 1, eave - 0.4, x1 - x0 + 2 * ov + 2, 2.6, r, 0.1);
  S.fill(g, 'tin', 3); S.line(g, SP * 0.75);
}

/** Mansard: a steep tiled lower slope (with dormers) under a shallow cap. */
function mansardRoof(C: Ctx, x0: number, x1: number, eave: number, h1: number, h2: number, colour: string, dormers: number, wallC: string): void {
  const { S, r } = C;
  const mid = eave - h1, top = mid - h2;
  const in1 = 7, in2 = 18;
  // dormers first (they punch holes in the tile courses)
  const dw = 15, dh = 20;
  const dxs: number[] = [];
  for (let k = 0; k < dormers; k++) dxs.push(x0 + ((x1 - x0) / (dormers + 1)) * (k + 1) - dw / 2);
  dxs.forEach((dx) => C.holes.push({ x0: dx - 3, x1: dx + dw + 3, y0: mid - 6, y1: eave - 4 }));
  const L1 = (y: number) => lerp(x0 - 4, x0 + in1, (eave - y) / h1), R1 = (y: number) => lerp(x1 + 4, x1 - in1, (eave - y) / h1);
  const lower = wp([[x0 + in1, mid], [x1 - in1, mid], [x1 + 4, eave], [x0 - 4, eave]], r, 0.3);
  const upper = wp([[x0 + in2, top], [x1 - in2, top], [x1 - in1 + 1, mid + 0.5], [x0 + in1 - 1, mid + 0.5]], r, 0.3);
  S.fill(upper, 'roofDk', 2, true); S.fill(lower, colour, 2, true);
  oddTiles(C, L1, R1, eave, mid, Math.round((x1 - x0) / 16));
  S.line(lower + upper, SP);
  S.line(tileCourses(C, L1, R1, eave, mid, 4.8), DP);
  const L2 = (y: number) => lerp(x0 + in1 - 1, x0 + in2, (mid - y) / h2), R2 = (y: number) => lerp(x1 - in1 + 1, x1 - in2, (mid - y) / h2);
  void L2; void R2;
  let seam = '';
  for (let x = x0 + in2 + 6; x < x1 - in2 - 2; x += 9) seam += hl(x, top + 1, x - 0.5, mid - 1, r, 0.1);
  S.line(seam, DP * 0.8, 0.7);
  // dormers: little gabled boxes with a window
  dxs.forEach((dx) => {
    const wy = eave - 4 - dh;
    const box = wr(dx, wy, dw, dh, r, 0.15);
    S.fill(box, wallC, 4, true); S.line(box, SP * 0.85);
    const rf = wp([[dx - 3, wy + 1], [dx + dw / 2, wy - 8], [dx + dw + 3, wy + 1]], r, 0.15);
    S.fill(rf, colour, 5, true); S.line(rf, SP * 0.85);
    S.line(`M${f(dx - 1)} ${f(wy - 0.4)}L${f(dx + dw / 2)} ${f(wy - 6.6)}L${f(dx + dw + 1)} ${f(wy - 0.4)}`, DP);
    const ww = dw - 6;
    const wd = archD(dx + 3, wy + 3, ww, dh - 6);
    pane(C, wd, dx + 3, wy + 3, ww, dh - 6, r(0.05, 0.6));
    S.line(wd + `M${f(dx + dw / 2)} ${f(wy + 3 + ww / 2)}L${f(dx + dw / 2)} ${f(wy + dh - 3)}M${f(dx + 3)} ${f(wy + 3 + ww / 2)}L${f(dx + 3 + ww)} ${f(wy + 3 + ww / 2)}`, DP * 0.9);
  });
  const g = wr(x0 - 5, eave - 0.4, x1 - x0 + 10, 2.6, r, 0.1);
  S.fill(g, 'tin', 3); S.line(g, SP * 0.75);
}

/** Front-facing gable (chalet): the wall triangle plus thick overhanging tiled rakes and a carved bargeboard. */
function gableRoof(C: Ctx, x0: number, x1: number, wallTop: number, pitch: number, colour: string, wallC: string): number {
  const { S, r } = C;
  const cx = (x0 + x1) / 2, half = (x1 - x0) / 2;
  const rise = half * Math.tan(pitch);
  const apex = wallTop - rise;
  // gable wall triangle (part of the wall)
  S.fill(wp([[cx, apex + 1], [x1, wallTop + 1], [x0, wallTop + 1]], r, 0.2), wallC, 0, true);
  // rakes: a band along each slope, overhanging past the walls
  const ov = 10, th = 6.2;
  const ux = Math.cos(pitch), uy = Math.sin(pitch);
  const nx = -uy, ny = -ux; // outward normal of the left rake (up-left)
  const L0: [number, number] = [x0 - ov * ux, wallTop + ov * uy], A: [number, number] = [cx, apex];
  const R0: [number, number] = [x1 + ov * ux, wallTop + ov * uy];
  const band = (p: [number, number], q: [number, number], sx: number) => {
    const o = (pt: [number, number], k: number): [number, number] => [pt[0] + nx * sx * k * -1 * -1 * (sx > 0 ? 1 : -1) * 0 + nx * k * sx, pt[1] + ny * k];
    void o;
    // outer edge raised by th along the normal; normal for the right rake mirrors x
    const ox = sx * nx * th, oy = ny * th;
    return wp([[p[0] + ox, p[1] + oy], [q[0] + ox, q[1] + oy], [q[0], q[1]], [p[0], p[1]]], r, 0.2);
  };
  // a single band shape over the apex: left outer → apex outer → right outer → right inner → apex inner → left inner
  const ax = 0, ay = -th / Math.cos(pitch);
  const bandD = wp([[L0[0] + nx * th, L0[1] + ny * th], [A[0] + ax, A[1] + ay], [R0[0] - nx * th, R0[1] + ny * th], [R0[0], R0[1]], [A[0], A[1] + 1.5], [L0[0], L0[1]]], r, 0.25);
  void band;
  S.fill(bandD, colour, 3, true);
  S.line(bandD, SP);
  // tile ends along the top of the rake (round ends seen edge-on)
  const ends: string[] = [];
  for (const side of [-1, 1]) {
    const p0: [number, number] = side < 0 ? [L0[0] + nx * th, L0[1] + ny * th] : [R0[0] - nx * th, R0[1] + ny * th];
    const p1: [number, number] = [A[0], A[1] + ay];
    const n = Math.floor(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / 4.4);
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n;
      const px = lerp(p0[0], p1[0], u), py = lerp(p0[1], p1[1], u);
      ends.push(`M${f(px - 1.6)} ${f(py + 0.2)}q${f(1.6)} ${f(-2.4)} ${f(3.2)} 0`);
    }
    // inner course line
    const q0: [number, number] = side < 0 ? [L0[0] + nx * th * 0.45, L0[1] + ny * th * 0.45] : [R0[0] - nx * th * 0.45, R0[1] + ny * th * 0.45];
    ends.push(hl(q0[0], q0[1], A[0], A[1] + ay * 0.45, r, 0.2));
  }
  S.line(ends.join(''), DP);
  // carved bargeboard under the rake (chalet), wood, with a scalloped lower edge
  const bb: string[] = [], bbF: string[] = [];
  for (const side of [-1, 1]) {
    const p0: [number, number] = side < 0 ? [L0[0] + 2 * ux, L0[1] - 2 * uy] : [R0[0] - 2 * ux, R0[1] - 2 * uy];
    const dirx = A[0] - p0[0], diry = A[1] - p0[1];
    const len = Math.hypot(dirx, diry), tx = dirx / len, ty = diry / len;
    const n = Math.floor(len / 5);
    let s = `M${f(p0[0])} ${f(p0[1])}`;
    const fillPts: string[] = [`M${f(p0[0])} ${f(p0[1])}`];
    for (let k = 0; k < n; k++) {
      const a: [number, number] = [p0[0] + tx * 5 * (k + 1), p0[1] + ty * 5 * (k + 1)];
      const m: [number, number] = [p0[0] + tx * 5 * (k + 0.5), p0[1] + ty * 5 * (k + 0.5) + 2.6];
      s += `Q${f(m[0])} ${f(m[1])} ${f(a[0])} ${f(a[1])}`;
    }
    bb.push(s);
    fillPts.push(s.slice(s.indexOf('Q')), `L${f(A[0])} ${f(A[1] + 0.5)}Z`);
    bbF.push(fillPts.join(''));
  }
  S.fill(bbF.join(''), 'wood', 2); S.line(bb.join(''), DP);
  // finial at the apex
  S.line(`M${f(cx)} ${f(apex + ay)}l0 -5`, SP * 0.8);
  S.fill(we(cx, apex + ay - 5.6, 1.3, 1.3, r, 0, 6), 'roofDk', 4);
  return apex;
}

// ------------------------------------------------------------------ house spec
type RoofKind = 'hip' | 'gable' | 'mansard' | 'stepped' | 'bell';
type Ground = 'door' | 'shop' | 'arch' | 'terrace';
interface HouseSpec {
  x0: number; x1: number; floors: number; wall: string; roof: RoofKind; roofC?: string; shutC?: string;
  ground: Ground; doorX?: number; doorC?: string; sign?: string; awning?: [string, string];
  balcony?: boolean; timber?: boolean; ivy?: -1 | 1; quoins?: boolean; pipe?: -1 | 1; arched?: boolean;
  closed?: number; chim?: number; lamp?: -1 | 1; hangSign?: 'cup' | 'pretzel' | 'fish' | 'key' | 'book'; seed: number;
  gh?: number; fh?: number; bandC?: string; specialDoor?: number; lean?: number;
  nWin?: number; winW?: number; winH?: number; plain?: boolean; juliet?: boolean;
}

export interface HouseOut { anchors: Anchor[]; swing: Array<{ x: number; y: number; kind: NonNullable<HouseSpec['hangSign']> }>; lamps: Array<{ x: number; y: number }> }

function house(C: Ctx, h: HouseSpec, doorSlots: Array<{ x: number; w: number; h: number }>): HouseOut {
  const { S, r } = C;
  const { x0, x1 } = h;
  const w = x1 - x0, cx = (x0 + x1) / 2;
  const gh = h.gh ?? 70, fh = h.fh ?? 48;
  const wallTop = BASE - gh - (h.floors - 1) * fh;
  const out: HouseOut = { anchors: [], swing: [], lamps: [] };
  const roofC = h.roofC ?? 'roof';
  const shutC = h.shutC ?? 'shutter';
  // ---- wall
  const wallD = wp([[x0, wallTop], [x1, wallTop], [x1, BASE], [x0, BASE]], r, 0.35);
  S.fill(wallD, h.wall, 0, true);
  // big soft shading wash down one side (keeps large plain areas alive)
  S.fill(wp([[x1 - w * 0.22, wallTop + 2], [x1, wallTop + 2], [x1, BASE - 2], [x1 - w * 0.3, BASE - 2]], r, 0.6), 'wallDk', 1, false, 0.32);
  S.line(wl([[x0, BASE], [x0, wallTop]], r, 0.4, 30) + wl([[x1, wallTop], [x1, BASE]], r, 0.4, 30), SP);
  // plinth
  const pl = wp([[x0, BASE - 7], [x1, BASE - 7], [x1, BASE], [x0, BASE]], r, 0.2);
  S.fill(pl, 'stoneDk', 1, false, 0.85); S.line(hl(x0, BASE - 7, x1, BASE - 7, r, 0.3), DP);
  // floor bands (string courses)
  for (let k = 1; k < h.floors; k++) {
    const y = BASE - gh - (k - 1) * fh;
    if (h.timber && k === h.floors - 1) continue;
    S.fill(wr(x0, y - 2.4, w, 2.6, r, 0.15), h.bandC ?? 'stone', 1, false, 0.9);
    S.line(hl(x0, y - 2.4, x1, y - 2.4, r, 0.3) + hl(x0, y + 0.2, x1, y + 0.2, r, 0.3), DP);
  }
  // quoins
  if (h.quoins) {
    const q: string[] = [];
    for (let y = BASE - 7, k = 0; y > wallTop + 4; y -= 7, k++) {
      const qw = k % 2 ? 6 : 9.5;
      q.push(wr(x0, y - 6.6, qw, 6.4, r, 0.1), wp([[x1 - qw, y - 6.6], [x1, y - 6.6], [x1, y - 0.2], [x1 - qw, y - 0.2]], r, 0.1));
    }
    S.fill(q.join(''), 'stone', 1, false, 0.95); S.line(q.join(''), DP);
  }
  // half-timbered top floor
  if (h.timber) {
    const yb = BASE - gh - (h.floors - 2) * fh, yt = wallTop;
    const beams: string[] = [];
    beams.push(wr(x0, yb - 3, w, 3.4, r, 0.15), wr(x0, yt, w, 3.2, r, 0.15));
    const posts = Math.round(w / 22);
    for (let k = 0; k <= posts; k++) {
      const px = x0 + (w - 3) * (k / posts);
      beams.push(wr(px, yt + 3, 3, yb - yt - 6, r, 0.1));
    }
    // braces in alternate bays
    for (let k = 0; k < posts; k += 2) {
      const a = x0 + (w - 3) * (k / posts) + 3, b = x0 + (w - 3) * ((k + 1) / posts);
      beams.push(wp([[a, yb - 3], [a + 3, yb - 3], [b, yt + 6], [b, yt + 3.2 + 0.1], [b - 3, yt + 3.2]].reverse().reverse(), r, 0.1));
    }
    S.fill(beams.join(''), 'woodDk', 1); S.line(beams.join(''), DP * 1.1);
  }
  // ---- roof
  let apex = wallTop;
  if (h.roof === 'hip') {
    const rh = 30 + r(0, 10);
    const chimN = h.chim ?? 1;
    for (let k = 0; k < chimN; k++) {
      const chx = k === 0 ? x0 + w * (0.22 + r(0, 0.1)) : x1 - w * (0.25 + r(0, 0.08));
      chimney(C, chx, 9 + r(0, 4), wallTop - rh * 0.45, wallTop - rh - 9 - r(0, 8), r() < 0.5 ? 'brick' : h.wall);
    }
    hipRoof(C, x0, x1, wallTop, rh, 7, Math.min(w * 0.28, 30), roofC);
    apex = wallTop - rh;
  } else if (h.roof === 'mansard') {
    if (h.chim) chimney(C, x1 - w * 0.25, 10, wallTop - 34, wallTop - 52, 'brick');
    mansardRoof(C, x0, x1, wallTop, 30, 9, roofC, Math.max(1, Math.round(w / 48)), h.wall);
    apex = wallTop - 39;
  } else if (h.roof === 'gable') {
    const pitch = (w < 80 ? 50 : 38) * Math.PI / 180;
    if (h.chim) chimney(C, cx + w * 0.18, 8, wallTop - (w / 2) * Math.tan(pitch) * 0.55, wallTop - (w / 2) * Math.tan(pitch) - 4, 'brick');
    apex = gableRoof(C, x0, x1, wallTop, pitch, roofC, h.wall);
    // attic window in the gable
    const aw = Math.min(14, w * 0.2), ah = aw * 1.3;
    const ay = wallTop - (w / 2) * Math.tan(pitch) * 0.55;
    if (w > 90) {
      const bal = h.balcony;
      windowAt(C, cx - aw / 2, ay - ah * 0.4, aw, ah, { arch: true, shut: 'none', thr: r(0.2, 0.7) });
      if (bal) { /* chalet: balcony goes on the first floor */ }
    } else {
      const d = we(cx, ay + 2, aw * 0.42, aw * 0.42, r, 0.03, 12);
      pane(C, d, cx - aw * 0.42, ay + 2 - aw * 0.42, aw * 0.84, aw * 0.84, r(0.1, 0.7));
      S.line(d + `M${f(cx - aw * 0.42)} ${f(ay + 2)}L${f(cx + aw * 0.42)} ${f(ay + 2)}M${f(cx)} ${f(ay + 2 - aw * 0.42)}L${f(cx)} ${f(ay + 2 + aw * 0.42)}`, DP);
      S.shape(we(cx, ay + 2, aw * 0.42 + 2, aw * 0.42 + 2, r, 0.03, 12), 'stone', 1, DP);
    }
  } else if (h.roof === 'stepped' || h.roof === 'bell') {
    // canal-house gable: the wall rises in steps (or a curvy bell) hiding the roof behind
    const gt = wallTop - (h.roof === 'stepped' ? 46 : 42);
    let d: string;
    if (h.roof === 'stepped') {
      const st = 4, sw = w / (2 * st + 1);
      const pts: Array<[number, number]> = [[x0, wallTop]];
      for (let k = 0; k < st; k++) { const y = wallTop - ((k + 1) * (wallTop - gt)) / (st + 0.6); pts.push([x0 + k * sw, y], [x0 + (k + 1) * sw, y]); }
      const rp = pts.slice(1).map(([px, py]) => [x0 + x1 - px, py] as [number, number]).reverse();
      const all = [...pts, [x0 + st * sw, gt] as [number, number], [x1 - st * sw, gt] as [number, number], ...rp, [x1, wallTop] as [number, number]];
      d = wp(all, r, 0.15) ;
      // coping stones on the steps
      const cop: string[] = [];
      for (let k = 0; k < all.length - 1; k++) if (Math.abs(all[k][1] - all[k + 1][1]) < 0.1 && all[k + 1][0] > all[k][0]) cop.push(wr(all[k][0] - 1, all[k][1] - 2.4, all[k + 1][0] - all[k][0] + 2, 2.6, r, 0.1));
      S.fill(cop.join(''), 'stone', 3); S.line(cop.join(''), DP);
    } else {
      d = `M${f(x0)} ${f(wallTop)}C${f(x0 - 2)} ${f(wallTop - 14)} ${f(x0 + w * 0.3)} ${f(wallTop - 18)} ${f(x0 + w * 0.3)} ${f(gt + 12)}L${f(x0 + w * 0.3)} ${f(gt)}Q${f(cx)} ${f(gt - 10)} ${f(x1 - w * 0.3)} ${f(gt)}L${f(x1 - w * 0.3)} ${f(gt + 12)}C${f(x1 - w * 0.3)} ${f(wallTop - 18)} ${f(x1 + 2)} ${f(wallTop - 14)} ${f(x1)} ${f(wallTop)}Z`;
      S.fill(`M${f(x0 + w * 0.3 - 2)} ${f(gt - 1)}Q${f(cx)} ${f(gt - 12.5)} ${f(x1 - w * 0.3 + 2)} ${f(gt - 1)}L${f(x1 - w * 0.3 + 2)} ${f(gt + 1)}Q${f(cx)} ${f(gt - 9)} ${f(x0 + w * 0.3 - 2)} ${f(gt + 1)}Z`, 'stone', 3);
    }
    // a strip of roof peeking out behind each side
    const rk = wp([[x0 - 4, wallTop + 1], [x0 + 3, wallTop - 14], [x1 - 3, wallTop - 14], [x1 + 4, wallTop + 1]], r, 0.2);
    S.fill(rk, roofC, 0, true); S.line(rk, SP * 0.8);
    S.fill(d, h.wall, 1, true); S.line(d, SP);
    // hoist beam + hook at the top, a little round window
    const hy = gt + 7;
    S.shape(wr(cx - 1.6, hy - 1.6, 3.2, 3.2, r, 0.1), 'woodDk', 3, DP);
    S.line(`M${f(cx)} ${f(hy + 1.6)}l0 4q0 2 -1.6 1.4`, DP);
    const od = we(cx, wallTop - 14, 4.2, 4.2, r, 0.03, 10);
    pane(C, od, cx - 4.2, wallTop - 18.2, 8.4, 8.4, r(0.2, 0.7));
    S.line(od + `M${f(cx - 4.2)} ${f(wallTop - 14)}L${f(cx + 4.2)} ${f(wallTop - 14)}`, DP);
    S.shape(we(cx, wallTop - 14, 6, 6, r, 0.03, 10), 'stone', 1, DP);
    apex = gt;
  }
  // ---- upper floors
  const nWin = h.nWin ?? (w < 50 ? 1 : w < 100 ? 2 : 3);
  const winW = h.winW ?? (w < 50 ? 12 : 15 + r(0, 2)), winH = h.winH ?? (w < 50 ? 25 : 25 + r(0, 3));
  const box = (k: number) => (r() < 0.5 ? ['roofDk', 'woodDk', 'teal', 'shutter'][k % 4] : null);
  for (let fl = 1; fl < h.floors; fl++) {
    const yFloor = BASE - gh - (fl - 1) * fh; // floor line (bottom of this storey)
    const wy = yFloor - fh + 11;
    const balc = h.balcony && fl === 1 && nWin >= 2;
    for (let k = 0; k < nWin; k++) {
      const wx = x0 + (w / nWin) * (k + 0.5) - winW / 2;
      const isClosed = h.closed !== undefined && (fl * 7 + k) % (h.closed + 2) === 0;
      if (balc && (nWin === 2 || k === 1)) {
        // French door onto the balcony
        windowAt(C, wx - 1, wy - 2, winW + 2, fh - 13 + 4, { shut: 'open', shutC, curtain: false, arch: h.arched, bars: 2, lintel: !h.arched });
      } else {
        const yy = wy + (winH < 22 ? 4 : 0);
        if (h.plain) windowAt(C, wx, yy, winW, winH, { shut: isClosed ? 'closed' : 'none', shutC, arch: h.arched, box: ['geranium', 'roofDk', 'woodDk'][fl % 3] === 'geranium' ? 'roofDk' : 'woodDk', curtain: r() < 0.6, surround: true, bars: 2 });
        else windowAt(C, wx, yy, winW, winH, { shut: isClosed ? 'closed' : 'open', shutC, arch: h.arched && fl === h.floors - 1, box: balc || (h.juliet && fl === 1) ? null : box(k + fl), curtain: r() < 0.4, lintel: !h.arched && r() < 0.5, surround: !!h.quoins });
        if (h.juliet && fl === 1) {
          // a little juliet balcony: iron rail across the lower window
          const jy = yy + winH - 7;
          let jr = hl(wx - 3, jy, wx + winW + 3, jy, r, 0.1) + hl(wx - 3, yy + winH + 1, wx + winW + 3, yy + winH + 1, r, 0.1);
          for (let xx = wx - 1; xx < wx + winW + 2; xx += 2.6) jr += `M${f(xx)} ${f(jy)}L${f(xx)} ${f(yy + winH + 1)}`;
          S.line(jr, DP);
          const pp: string[] = [];
          for (let xx = wx - 1; xx < wx + winW + 2; xx += 3) pp.push(we(xx, jy - 1.4, 1.6, 1.4, r, 0.15, 6));
          S.fill(pp.join(''), 'bloomPink', 5); S.line(pp.join(''), DP * 0.6);
        }
      }
    }
    if (balc) {
      // balcony: stone slab on brackets, iron railing, flower boxes on the rail
      const bx0 = nWin === 2 ? x0 + w * 0.12 : x0 + w / 3 - 8, bx1 = nWin === 2 ? x1 - w * 0.12 : x0 + (2 * w) / 3 + 8;
      const by = yFloor - 2;
      S.shape(wr(bx0 - 3, by - 1, bx1 - bx0 + 6, 3.4, r, 0.15), 'stone', 4, SP * 0.85);
      const br: string[] = [];
      for (const bxx of [bx0 + 3, (bx0 + bx1) / 2, bx1 - 3]) br.push(`M${f(bxx - 2)} ${f(by + 2.4)}L${f(bxx + 2)} ${f(by + 2.4)}Q${f(bxx + 1.6)} ${f(by + 8)} ${f(bxx)} ${f(by + 9)}Q${f(bxx - 1.6)} ${f(by + 6)} ${f(bxx - 2)} ${f(by + 2.4)}Z`);
      S.fill(br.join(''), 'stone', 4); S.line(br.join(''), DP);
      const rh = 13;
      let rail = hl(bx0 - 2, by - 1 - rh, bx1 + 2, by - 1 - rh, r, 0.2) + hl(bx0 - 2, by - 4, bx1 + 2, by - 4, r, 0.2);
      for (let xx = bx0; xx <= bx1 + 0.1; xx += 3.2) rail += `M${f(xx)} ${f(by - 1 - rh)}L${f(xx)} ${f(by - 1)}`;
      // little curls between the bars (iron)
      for (let xx = bx0 + 1.6; xx < bx1; xx += 6.4) rail += `M${f(xx - 1.2)} ${f(by - 9)}q1.2 -2.4 2.4 0q-1.2 2.4 -2.4 0`;
      S.line(rail, DP * 1.05);
      S.line(`M${f(bx0 - 2)} ${f(by - 1 - rh)}L${f(bx0 - 2)} ${f(by - 1)}M${f(bx1 + 2)} ${f(by - 1 - rh)}L${f(bx1 + 2)} ${f(by - 1)}`, SP * 0.8);
      // pots of flowers on the rail ends + trailing ivy
      const bl: string[] = [], lv: string[] = [];
      for (const px of [bx0 + 4, bx1 - 4]) {
        S.shape(wp([[px - 3.6, by - rh - 5], [px + 3.6, by - rh - 5], [px + 2.8, by - rh - 0.6], [px - 2.8, by - rh - 0.6]], r, 0.1), 'orange', 5, DP);
        for (let k = 0; k < 5; k++) bl.push(we(px - 3 + k * 1.5 + r(-0.4, 0.4), by - rh - 6.6 - (k % 2) * 1.4, 1.4, 1.3, r, 0.15, 6));
      }
      for (let xx = bx0 + 8; xx < bx1 - 6; xx += 3.2) if (r() < 0.55) lv.push(we(xx, by - 1 - rh + 1.6 + r(0, 5), 1.2, 1.6, r, 0.2, 6));
      S.fill(lv.join(''), 'foliage', 5); S.line(lv.join(''), DP * 0.6);
      S.fill(bl.join(''), r() < 0.5 ? 'geranium' : 'bloomPink', 6); S.line(bl.join(''), DP * 0.6);
    }
    if (fl === 1) out.anchors.push({ x: x0 + 4, y: yFloor - 6 }, { x: x1 - 4, y: yFloor - 6 });
  }
  // ---- ground floor
  const doorC = h.doorC ?? 'shutterDk';
  if (h.ground === 'shop') {
    const sx0 = x0 + w * 0.1, sx1 = x1 - w * 0.1;
    const dx = h.doorX ?? sx1 - 13;
    const shopTop = BASE - 52;
    // fascia board with lettering
    const fb = wr(sx0 - 2, shopTop - 13, sx1 - sx0 + 4, 10, r, 0.2);
    S.fill(fb, doorC, 3); S.line(fb, SP * 0.85);
    if (h.sign) letter(C.P, (sx0 + sx1) / 2, shopTop - 7.6, h.sign, 9.4, { fill: '#FBF3E2' });
    // shop window (left of door) with stall riser
    const winX1 = dx - 12;
    const sw = winX1 - sx0;
    const frame = wr(sx0, shopTop, sw, BASE - 8 - shopTop, r, 0.15);
    S.fill(frame, doorC, 2);
    const gx = sx0 + 2.4, gy = shopTop + 2.4, gw = sw - 4.8, gh2 = BASE - 8 - shopTop - 15;
    pane(C, wr(gx, gy, gw, gh2, r, 0.1), gx, gy, gw, gh2, r(0, 0.35));
    const nP = Math.max(2, Math.round(gw / 16));
    let bars = '';
    for (let k = 1; k < nP; k++) bars += `M${f(gx + (gw * k) / nP)} ${f(gy)}L${f(gx + (gw * k) / nP)} ${f(gy + gh2)}`;
    bars += `M${f(gx)} ${f(gy + 8)}L${f(gx + gw)} ${f(gy + 8)}`;
    S.line(frame + wr(gx, gy, gw, gh2, r, 0.1), SP * 0.8); S.line(bars, DP);
    // riser panels
    S.line(wr(gx + 1, gy + gh2 + 3, gw - 2, 8, r, 0.1), DP);
    // display in the window: a few jars / loaves silhouettes
    // display in the window: jars, bottles and round things on a shelf
    const disp: string[] = [], disp2: string[] = [];
    let kk = 0;
    for (let xx = gx + 3; xx < gx + gw - 5; xx += r(5.5, 8), kk++) {
      const yb = gy + gh2 - 0.6, t = kk % 3;
      if (t === 0) disp.push(wr(xx, yb - 6, 4.4, 6, r, 0.1), wr(xx - 0.4, yb - 7.4, 5.2, 1.4, r, 0.05));
      else if (t === 1) disp2.push(`M${f(xx + 1)} ${f(yb)}L${f(xx + 1)} ${f(yb - 6)}Q${f(xx + 1)} ${f(yb - 8)} ${f(xx + 2)} ${f(yb - 8.5)}L${f(xx + 2)} ${f(yb - 11)}L${f(xx + 3)} ${f(yb - 11)}L${f(xx + 3)} ${f(yb - 8.5)}Q${f(xx + 4)} ${f(yb - 8)} ${f(xx + 4)} ${f(yb - 6)}L${f(xx + 4)} ${f(yb)}Z`);
      else disp.push(we(xx + 2.4, yb - 2.6, 2.8, 2.6, r, 0.1, 7));
    }
    svgEl('path', { d: disp.join(''), style: 'fill:var(--c-awning)', stroke: 'currentColor', 'stroke-width': DP * 0.7 }, C.P.ink);
    svgEl('path', { d: disp2.join(''), style: 'fill:var(--c-teal)', stroke: 'currentColor', 'stroke-width': DP * 0.7 }, C.P.ink);
    C.S.line(`M${f(gx)} ${f(gy + gh2 - 0.4)}L${f(gx + gw)} ${f(gy + gh2 - 0.4)}`, DP);
    doorAt(C, dx, 19, 58, doorC, { glassTop: true, step: true });
    if (h.awning) out.anchors.push({ x: sx0, y: shopTop - 16 });
    if (h.awning) {
      // fabric awning over the shop window
      const ay0 = shopTop - 3, ay1 = shopTop + 10;
      const aw = wp([[sx0 - 3, ay0], [winX1 + 3, ay0], [winX1 + 5, ay1], [sx0 - 5, ay1]], r, 0.2);
      S.fill(aw, h.awning[0], 4, true);
      let sc = `M${f(sx0 - 5)} ${f(ay1)}`;
      const n = Math.max(5, Math.round((winX1 - sx0 + 10) / 7));
      const sw2 = (winX1 - sx0 + 10) / n;
      const st: string[] = [];
      for (let k = 0; k < n; k++) {
        const a = sx0 - 5 + k * sw2;
        sc += `Q${f(a + sw2 / 2)} ${f(ay1 + 5)} ${f(a + sw2)} ${f(ay1)}`;
        if (k % 2) st.push(`M${f(a)} ${f(ay0)}L${f(a + sw2)} ${f(ay0)}L${f(a + sw2)} ${f(ay1)}Q${f(a + sw2 / 2)} ${f(ay1 + 5)} ${f(a)} ${f(ay1)}Z`);
      }
      S.fill(sc + `L${f(winX1 + 5)} ${f(ay1 - 0.5)}L${f(sx0 - 5)} ${f(ay1 - 0.5)}Z`, h.awning[0], 4, true);
      S.fill(st.join(''), h.awning[1], 5);
      S.line(aw + sc, SP * 0.85);
      let sl = '';
      for (let k = 1; k < n; k++) sl += `M${f(sx0 - 5 + k * sw2 + (k / n - 0.5) * -2)} ${f(ay0)}L${f(sx0 - 5 + k * sw2)} ${f(ay1)}`;
      S.line(sl, DP * 0.8);
    }
  } else if (h.ground === 'arch') {
    // carriage arch through to a courtyard, with voussoirs
    const aw = 30, ah = 52, ax = h.doorX ?? cx;
    const d = archD(ax - aw / 2, BASE - ah, aw, ah);
    S.fill(d, 'interior', 2);
    const vs: string[] = [];
    for (let k = 0; k <= 8; k++) {
      const a = Math.PI * (k / 8);
      const ix = ax - Math.cos(a) * aw / 2, iy = BASE - ah + aw / 2 - Math.sin(a) * aw / 2;
      const ox = ax - Math.cos(a) * (aw / 2 + 5), oy = BASE - ah + aw / 2 - Math.sin(a) * (aw / 2 + 5);
      vs.push(`M${f(ix)} ${f(iy)}L${f(ox)} ${f(oy)}`);
    }
    S.fill(archD(ax - aw / 2 - 5, BASE - ah - 5, aw + 10, ah + 5), 'stone', 1);
    S.line(archD(ax - aw / 2 - 5, BASE - ah - 5, aw + 10, ah + 5) + d, SP * 0.85); S.line(vs.join(''), DP);
    // courtyard glimpse: a lit doorway far inside + cobbles
    pane(C, wr(ax - 3.5, BASE - 26, 7, 18, r, 0.1), ax - 3.5, BASE - 26, 7, 18, 0.05);
    S.line(wr(ax - 3.5, BASE - 26, 7, 18, r, 0.1) + `M${f(ax - aw / 2 + 2)} ${f(BASE - 5)}Q${f(ax)} ${f(BASE - 7)} ${f(ax + aw / 2 - 2)} ${f(BASE - 5)}`, DP);
    // window either side
    for (const sx of [x0 + (ax - aw / 2 - x0) / 2, ax + aw / 2 + (x1 - ax - aw / 2) / 2]) if (Math.abs(sx - ax) > 26) windowAt(C, sx - 8, BASE - 52, 16, 26, { shut: 'none', box: 'roofDk', surround: true, bars: 1 });
  } else if (h.ground === 'door') {
    const dx = h.doorX ?? cx;
    doorAt(C, dx, 22, 62, doorC, { arch: h.arched, fan: !h.arched && w > 90 });
    const ws = [x0 + (dx - 11 - x0) / 2, dx + 11 + (x1 - dx - 11) / 2];
    ws.forEach((sx) => { if (Math.abs(sx - dx) > 22) windowAt(C, sx - 8, BASE - 54, 16, 27, { shut: r() < 0.3 ? 'closed' : 'open', shutC, box: box(Math.round(sx)), curtain: r() < 0.5 }); });
  } else if (h.ground === 'terrace') {
    // the opening door itself is drawn in its own plane (doorPlane); here the surround, step and a small window
    const slot = doorSlots[h.specialDoor ?? 0];
    const dx = slot.x;
    S.shape(wr(dx - slot.w / 2 - 2.6, BASE - slot.h - 3, slot.w + 5.2, slot.h + 3, r, 0.2), 'stone', 1, DP);
    S.shape(wr(dx - slot.w / 2 - 3.6, BASE - 2.2, slot.w + 7.2, 2.6, r, 0.15), 'stone', 3, SP * 0.75);
    const left = dx - slot.w / 2 - x0, right = x1 - dx - slot.w / 2;
    if (Math.max(left, right) > 14) {
      const ww = Math.min(11, Math.max(left, right) - 6);
      const wx = left > right ? x0 + (left - ww) / 2 : dx + slot.w / 2 + (right - ww) / 2;
      windowAt(C, wx, BASE - 50, ww, 24, { shut: 'none', box: 'roofDk', bars: 1 });
    }
    // house number plaque above the door
    S.shape(we(dx, BASE - slot.h - 8, 3, 2.4, r, 0.05, 8), 'shutter', 3, DP);
  }
  // ---- extras
  if (h.pipe) {
    const px = h.pipe < 0 ? x0 + 3 : x1 - 3;
    const pd = wp([[px - 1.1, wallTop + 2], [px + 1.1, wallTop + 2], [px + 1.1, BASE - 3], [px - 1.1, BASE - 3]], r, 0.05);
    S.fill(pd, 'tin', 4); S.line(pd, DP * 1.2);
    S.shape(wp([[px - 2.6, wallTop + 1], [px + 2.6, wallTop + 1], [px + 1.2, wallTop + 6], [px - 1.2, wallTop + 6]], r, 0.05), 'tin', 5, DP);
    S.line(`M${f(px - 1.1)} ${f(BASE - 4)}q1 3 4 3.4`, DP * 1.2);
    let br = '';
    for (let y = wallTop + 18; y < BASE - 10; y += 26) br += `M${f(px - 1.8)} ${f(y)}L${f(px + 1.8)} ${f(y)}`;
    S.line(br, DP);
  }
  if (h.ivy) {
    const ix = h.ivy < 0 ? x0 + 4 : x1 - 4;
    const ld: string[] = [], st: string[] = [];
    let sx = ix, sy = BASE - 2;
    const top = BASE - (BASE - wallTop) * 0.82;
    st.push(`M${f(sx)} ${f(sy)}`);
    while (sy > top) {
      const nx = ix + Math.sin(sy * 0.07) * 4 * h.ivy * -1, ny = sy - 8;
      st.push(`Q${f(sx + 3 * h.ivy)} ${f(sy - 4)} ${f(nx)} ${f(ny)}`);
      for (let k = 0; k < 3; k++) { const lx = nx + r(-5, 5) - h.ivy * r(0, 5), ly = ny + r(-4, 4); ld.push(we(lx, ly, r(1.6, 2.4), r(1.3, 2), r, 0.2, 6, r(0, 3))); }
      sx = nx; sy = ny;
    }
    S.line(st.join(''), DP * 1.2);
    S.fill(ld.join(''), r() < 0.5 ? 'foliage' : 'foliageDk', 6); S.line(ld.join(''), DP * 0.55);
  }
  if (h.lamp) {
    const lx = (h.doorX ?? cx) + h.lamp * 19, ly = BASE - 70;
    S.line(`M${f(lx - h.lamp * 6)} ${f(ly + 2)}l${f(h.lamp * 6)} 0l0 4M${f(lx - h.lamp * 6)} ${f(ly - 2)}q${f(h.lamp * 4)} 0 ${f(h.lamp * 6)} 4`, DP * 1.2);
    out.lamps.push({ x: lx, y: ly + 6 });
  }
  if (h.hangSign) out.swing.push({ x: x1 - 11, y: BASE - gh - 1, kind: h.hangSign });
  void apex;
  return out;
}

// ------------------------------------------------------------------ the front row
function frontRow(): HouseSpec[] {
  const d0 = DOORS[0], d1 = DOORS[1], d2 = DOORS[2];
  const b0 = d0 - 19, b1 = (d0 + d1) / 2, b2 = (d1 + d2) / 2, b3 = X.slip0 + 1;
  return [
    { x0: -600, x1: -470, floors: 2, wall: 'wallWhite', roof: 'hip', ground: 'door', seed: 1, pipe: 1, shutC: 'shutterGreen', nWin: 2, roofC: 'roofOld' },
    { x0: -470, x1: -340, floors: 3, wall: 'wallPeach', roof: 'gable', ground: 'door', timber: true, seed: 2, doorC: 'roofDk', ivy: -1, winW: 13, winH: 20 },
    { x0: -322, x1: -168, floors: 3, wall: 'wall', roof: 'hip', ground: 'shop', sign: 'Café Mirelle', awning: ['roof', 'canvas'], balcony: true, seed: 3, pipe: -1, hangSign: 'cup', doorC: 'teal', chim: 2 },
    { x0: -168, x1: -34, floors: 2, wall: 'wallSage', roof: 'mansard', ground: 'shop', sign: 'Greengrocer', seed: 4, doorC: 'shutterGreen', chim: 1, quoins: true, nWin: 2, plain: true },
    { x0: -12, x1: 124, floors: 3, wall: 'wallRose', roof: 'hip', ground: 'door', seed: 5, timber: true, ivy: 1, closed: 3, lamp: -1, doorC: 'shutter', arched: true, nWin: 2, roofC: 'roofLt' },
    { x0: 124, x1: 262, floors: 2, wall: 'wallWhite', roof: 'gable', ground: 'shop', sign: 'Post', balcony: true, seed: 6, doorC: 'roofDk', shutC: 'shutter', hangSign: 'key' },
    { x0: 280, x1: 404, floors: 3, wall: 'wallOchre', roof: 'hip', ground: 'arch', seed: 7, quoins: true, pipe: 1, shutC: 'shutter', chim: 1, plain: true, winW: 14, winH: 22, roofC: 'roofOld' },
    { x0: 404, x1: 548, floors: 3, wall: 'wall', roof: 'mansard', ground: 'shop', sign: 'Boulangerie', seed: 8, doorC: 'roofDk', balcony: true, hangSign: 'pretzel', chim: 1, arched: true },
    { x0: 548, x1: 646, floors: 2, wall: 'wallBlue', roof: 'gable', ground: 'door', seed: 9, doorC: 'roofDk', shutC: 'shutterDk', chim: 1, lamp: 1, juliet: true, winW: 13 },
    { x0: 668, x1: 818, floors: 3, wall: 'wallPeach', roof: 'hip', ground: 'shop', sign: 'Paper & Lanterns', seed: 10, doorC: 'shutterDk', balcony: true, pipe: -1, chim: 2, shutC: 'shutterGreen', winH: 30 },
    { x0: 818, x1: 934, floors: 2, wall: 'wallWhite', roof: 'gable', ground: 'shop', sign: 'Books', seed: 11, doorC: 'shutterGreen', ivy: 1, hangSign: 'book', shutC: 'teal', nWin: 2, winW: 18, roofC: 'roofLt' },
    { x0: 934, x1: 1050, floors: 3, wall: 'wallOchre', roof: 'hip', ground: 'door', seed: 12, doorC: 'teal', closed: 2, hangSign: 'fish', quoins: true, chim: 1, doorX: 1012, nWin: 2, plain: true, juliet: true },
    { x0: 1066, x1: b0, floors: 3, wall: 'wallRose', roof: 'gable', ground: 'door', seed: 13, doorC: 'shutter', fh: 46, chim: 1, roofC: 'roofOld', juliet: true },
    { x0: b0, x1: b1, floors: 3, wall: 'wall', roof: 'stepped', ground: 'terrace', specialDoor: 0, seed: 14, fh: 46, roofC: 'roofOld' },
    { x0: b1, x1: b2, floors: 3, wall: 'wallBlue', roof: 'bell', ground: 'terrace', specialDoor: 1, seed: 15, fh: 47, shutC: 'shutterDk' },
    { x0: b2, x1: b3, floors: 2, wall: 'wallPeach', roof: 'gable', ground: 'terrace', specialDoor: 2, seed: 16, roofC: 'roofLt', pipe: 1 },
  ];
}

// ------------------------------------------------------------------ the back row (townBack, d 0.86)
function buildBackRow(layer: SvgLayer, mobile: boolean, wins: Win[]): void {
  const r = rng(404);
  const glowG = svgEl('g', { style: 'mix-blend-mode:screen' }, layer.root);
  const pA = plane(layer.root, mobile ? 'wash-lite' : 'wash');
  const pB = plane(layer.root, mobile ? 'wash-lite' : 'wash');
  layer.root.appendChild(glowG);
  // trees behind first (their own plane)
  const pT = plane(layer.root, mobile ? 'wash-lite' : 'wash');
  layer.root.insertBefore(pT.g, pA.g);
  const ST = new Sheet(pT, r);
  const tree = (x: number, base: number, hgt: number, kind: 'round' | 'poplar') => {
    ST.line(`M${f(x)} ${f(base)}Q${f(x + 1)} ${f(base - hgt * 0.4)} ${f(x)} ${f(base - hgt * 0.6)}`, SP * 0.9);
    const blobs: string[] = [];
    if (kind === 'poplar') {
      blobs.push(wp([[x, base - hgt - 6], [x + 7, base - hgt * 0.7], [x + 8, base - hgt * 0.35], [x, base - hgt * 0.15], [x - 8, base - hgt * 0.35], [x - 7, base - hgt * 0.7]], r, 0.8, 12));
    } else {
      for (let k = 0; k < 4; k++) blobs.push(we(x + r(-12, 12), base - hgt * 0.75 + r(-10, 8), r(12, 17), r(10, 14), r, 0.08, 10));
    }
    ST.fill(blobs.join(''), r() < 0.5 ? 'foliage' : 'foliageDk', 1, true);
    ST.line(blobs.join(''), DP * 1.1);
    let tufts = '';
    for (let k = 0; k < 8; k++) { const tx = x + r(-14, 14), ty = base - hgt * 0.75 + r(-14, 10); tufts += `M${f(tx)} ${f(ty)}q2 -2 4 0`; }
    ST.line(tufts, DP * 0.8, 0.7);
  };
  [[-380, 440, 'round'], [-80, 430, 'poplar'], [262, 440, 'round'], [600, 440, 'poplar'], [912, 430, 'round'], [1210, 440, 'poplar'], [1290, 450, 'round']].forEach(([x, hb, k]) => tree(x as number, 590, 590 - (hb as number), k as 'round' | 'poplar'));
  ST.flush();
  // houses: tall, simpler, tops 330–420 so they show above the 2-storey front houses and in the alleys
  let x = -640, k = 0, bellDone = false;
  const CA: Ctx = { S: new Sheet(pA, r), P: pA, r, glowG, wins, depth: DEPTH.townBack, holes: [], glints: [] };
  const CB: Ctx = { S: new Sheet(pB, r), P: pB, r, glowG, wins, depth: DEPTH.townBack, holes: [], glints: [] };
  const walls = ['wall', 'wallWhite', 'wallPeach', 'wallOchre', 'wallRose', 'wallBlue', 'wallSage'];
  while (x < 1330) {
    const w = r(70, 120);
    const C = k % 2 ? CB : CA;
    C.holes = [];
    const top = r(340, 410) - (Math.abs(x - 520) < 120 ? 20 : 0);
    const wallC = walls[(k * 3 + 1) % walls.length];
    const S = C.S;
    if (Math.abs(x + w / 2 - 560) < 60 && !bellDone) {
      // bell tower
      const tx = x + w / 2 - 18, tw = 36, tt = 250;
      S.fill(wr(tx, tt, tw, 600 - tt, r, 0.3), 'stone', 0, true); S.line(wr(tx, tt, tw, 600 - tt, r, 0.3), SP);
      const sp = wp([[tx - 4, tt + 1], [tx + tw / 2, tt - 52], [tx + tw + 4, tt + 1]], r, 0.3);
      S.fill(sp, 'roofDk', 2, true); S.line(sp, SP);
      S.line(tileCourses(C, (y) => lerp(tx - 4, tx + tw / 2, (tt - y) / 52), (y) => lerp(tx + tw + 4, tx + tw / 2, (tt - y) / 52), tt, tt - 48, 5.5, 5), DP);
      S.line(`M${f(tx + tw / 2)} ${f(tt - 52)}l0 -10M${f(tx + tw / 2 - 4)} ${f(tt - 58)}l8 0`, SP * 0.9);
      // belfry arches + clock
      const bel = archD(tx + 7, tt + 10, 9, 20) + archD(tx + 20, tt + 10, 9, 20);
      S.fill(bel, 'interior', 2); S.line(bel, SP * 0.8);
      S.fill(we(tx + 11.5, tt + 24, 2.6, 2.6, r, 0, 8), 'awningDk', 3); // the bell
      const ck = we(tx + tw / 2, tt + 48, 9, 9, r, 0.02, 14);
      S.fill(ck, 'canvas', 2); S.line(ck + `M${f(tx + tw / 2)} ${f(tt + 48)}l0 -6M${f(tx + tw / 2)} ${f(tt + 48)}l4.5 2`, SP * 0.8);
      S.line(hl(tx, tt + 36, tx + tw, tt + 36, r, 0.2) + hl(tx, tt + 62, tx + tw, tt + 62, r, 0.2), DP);
      windowAt(C, tx + tw / 2 - 5, tt + 80, 10, 20, { arch: true, shut: 'none', thr: 0.3 });
      bellDone = true;
      x += w * 0.7; k++;
      continue;
    }
    const x0 = x, x1 = x + w;
    S.fill(wp([[x0, top], [x1, top], [x1, 600], [x0, 600]], r, 0.4), wallC, 0, true);
    S.line(wl([[x0, 600], [x0, top]], r, 0.4, 40) + wl([[x1, top], [x1, 600]], r, 0.4, 40), SP * 0.9);
    const style = r();
    if (style < 0.55) {
      const rh = r(26, 36);
      if (r() < 0.7) chimney(C, x0 + w * r(0.2, 0.7), 8, top - rh * 0.5, top - rh - 8, 'brick');
      hipRoof(C, x0, x1, top, rh, 6, w * 0.26, r() < 0.3 ? 'roofOld' : 'roof');
    } else {
      gableRoof(C, x0, x1, top, (r(36, 46) * Math.PI) / 180, r() < 0.5 ? 'roofOld' : 'roof', wallC);
    }
    // windows: 3 rows, sparse
    const nw = w > 95 ? 3 : 2;
    for (let row = 0; row < 3; row++) {
      const wy = top + 14 + row * 46;
      if (wy > 560) break;
      for (let j = 0; j < nw; j++) {
        if (r() < 0.2) continue;
        const wx = x0 + (w / nw) * (j + 0.5) - 6.5;
        windowAt(C, wx, wy, 13, 21, { shut: r() < 0.25 ? 'closed' : r() < 0.6 ? 'open' : 'none', shutC: r() < 0.7 ? 'shutter' : 'shutterGreen', box: r() < 0.3 ? 'roofDk' : null, thr: r(0, 0.7) });
      }
    }
    x += w + (r() < 0.3 ? r(8, 30) : r(-6, 2));
    k++;
  }
  flushCtx(CA); flushCtx(CB);
}

// ------------------------------------------------------------------ alleys between front houses
function buildAlleys(root: Element, specs: HouseSpec[], mobile: boolean): void {
  const r = rng(909);
  const P = plane(root, mobile ? 'wash-lite' : 'wash');
  const S = new Sheet(P, r);
  for (let i = 0; i < specs.length - 1; i++) {
    const a = specs[i].x1, b = specs[i + 1].x0;
    if (b - a < 4) continue;
    const top = BASE - 150;
    const d = wp([[a - 2, top], [b + 2, top], [b + 2, BASE], [a - 2, BASE]], r, 0.2);
    S.fill(d, 'wallDk', 0, true);
    S.fill(wp([[a - 2, top], [b + 2, top], [b + 2, BASE - 40], [a - 2, BASE - 40]], r, 0.4), 'shade', 1, false, 0.55);
    // steps climbing away up the alley (each narrower and higher)
    let st = '';
    const stairs: string[] = [];
    for (let k = 0; k < 6; k++) {
      const y = BASE - k * 6, inset = k * 1.2;
      stairs.push(wr(a + inset, y - 6, b - a - inset * 2, 6, r, 0.1));
      st += hl(a + inset, y - 6, b - inset, y - 6, r, 0.1);
    }
    S.fill(stairs.join(''), 'stone', 2, false, 0.9);
    S.line(st, DP);
    // arch over the alley connecting the houses (the street winds on behind)
    const ay = BASE - 118;
    const arch = `M${f(a - 2)} ${f(top)}L${f(b + 2)} ${f(top)}L${f(b + 2)} ${f(ay + 10)}Q${f((a + b) / 2)} ${f(ay - 6)} ${f(a - 2)} ${f(ay + 10)}Z`;
    S.fill(arch, 'stoneDk', 3, true);
    S.line(`M${f(b)} ${f(ay + 10)}Q${f((a + b) / 2)} ${f(ay - 6)} ${f(a)} ${f(ay + 10)}`, SP * 0.8);
    // a little lit window deep in the alley + a lamp bracket
    const wx = (a + b) / 2;
    S.line(`M${f(a)} ${f(BASE - 36)}L${f(b)} ${f(BASE - 38)}`, DP, 0.6);
    void wx;
  }
  S.flush();
}

// ------------------------------------------------------------------ street paving (main plane)
function buildPaving(root: Element, mobile: boolean): void {
  const r = rng(808);
  const P = plane(root, mobile ? 'wash-lite' : 'wash');
  const S = new Sheet(P, r);
  const X0 = -720, X1 = X.slip0;
  // pavement in front of the houses (flagstones), kerb, then the setts down to the bottom of any screen
  S.fill(wp([[X0, BASE - 1], [X1, BASE - 1], [X1, 602], [X0, 602]], r, 0.3, 80), 'flag', 0, true);
  S.fill(wp([[X0, 602], [X1, 602], [X1, 1180], [X0, 1180]], r, 0.5, 120), 'sett', 0, true);
  // darker wash bands: a damp gutter line and the near street
  S.fill(wp([[X0, 603], [X1, 603], [X1, 610], [X0, 610]], r, 0.6, 60), 'settDk', 1, false, 0.45);
  S.fill(wp([[X0, 700], [X1, 690], [X1, 1180], [X0, 1180]], r, 1.2, 60), 'settDk', 1, false, 0.35);
  S.fill(wp([[X0, 820], [X1, 840], [X1, 1180], [X0, 1180]], r, 1.6, 60), 'stoneDk', 1, false, 0.35);
  // flagstone joints + kerb
  let fj = '';
  for (let x = X0 + r(4, 16); x < X1 - 4; x += r(16, 26)) fj += hl(x, BASE, x - 0.8, 601.5, r, 0.2);
  S.line(fj, DP * 0.8, 0.75);
  S.line(wl([[X0, 602], [X1, 602]], r, 0.35, 50), SP * 0.9);
  S.line(wl([[X0, 604.2], [X1, 604.2]], r, 0.3, 60), DP, 0.8);
  let kj = '';
  for (let x = X0 + 10; x < X1 - 4; x += r(24, 40)) kj += `M${f(x)} ${f(602)}l${f(r(-0.4, 0.4))} 2.2`;
  S.line(kj, DP * 0.8);
  // setts: patches of small rounded stones (the eye fills in the rest), bigger toward the viewer
  const stones: string[] = [], dark: string[] = [];
  const patch = (cx: number, cy: number, rad: number) => {
    const sh = 3 + (cy - 600) * 0.034; // stone height grows with nearness
    const sw = sh * 1.6;
    for (let y = cy - rad * 0.5; y < cy + rad * 0.5; y += sh + 0.6) {
      const row = Math.round(y / sh);
      for (let x = cx - rad + (row % 2) * sw * 0.5; x < cx + rad; x += sw + 0.7) {
        const dx = (x - cx) / rad, dy = (y - cy) / (rad * 0.5);
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (r() > smooth(1, 0.35, dist)) continue;  // feathered edge: stones thin out
        const w = sw * r(0.7, 1.05), h = sh * r(0.75, 1);
        const xx = x + r(-0.6, 0.6), yy = y + r(-0.4, 0.4);
        const d = we(xx + w / 2, yy + h / 2, w / 2, h / 2, r, 0.12, 7);
        stones.push(d);
        if (r() < 0.22) dark.push(d);
      }
    }
  };
  const nP = mobile ? 50 : 85;
  for (let k = 0; k < nP; k++) {
    const cy = 606 + Math.pow(r(), 1.5) * 540;
    const cx = r(X0 + 40, X1 - 30);
    patch(cx, cy, 12 + (cy - 600) * 0.1 + r(0, 14));
  }
  S.fill(dark.join(''), 'settDk', 2, false, 0.6);
  S.line(stones.join(''), DP * 0.85, 0.7);
  // long sweeping course lines that suggest rows of setts
  let rows = '';
  for (let y = 616; y < 1170; y += 9 + (y - 600) * 0.12) {
    for (let x = X0 + r(0, 160); x < X1 - 60; x += r(140, 320)) { const len = r(40, 120); rows += wl([[x, y + r(-1, 1)], [Math.min(X1 - 4, x + len), y + r(-1, 1)]], r, 0.4, 30); }
  }
  S.line(rows, DP * 0.7, 0.5);
  // a drain grate, a manhole, fallen petals
  const mh = we(140, 700, 18, 5.5, r, 0.02, 14);
  S.fill(mh, 'stoneDk', 3); S.line(mh + we(140, 700, 14, 4.2, r, 0.02, 14) + 'M128 699L152 699M132 701.5L148 701.5', DP);
  for (const gx of [-260, 330, 880]) { const g = wr(gx, 603.4, 16, 3, r, 0.1); S.fill(g, 'navy', 3, false, 0.7); S.line(g + `M${gx + 4} 603.4l0 3M${gx + 8} 603.4l0 3M${gx + 12} 603.4l0 3`, DP * 0.8); }
  const pet: string[] = [];
  for (let k = 0; k < 40; k++) { const px = r(X0, X1 - 20), py = 606 + Math.pow(r(), 1.3) * 300; pet.push(we(px, py, r(0.9, 1.5), r(0.5, 0.8), r, 0.2, 6, r(0, 3))); }
  S.fill(pet.join(''), 'bloomPink', 3, false, 0.85);
  S.flush();
}

// ------------------------------------------------------------------ hanging shop signs on brackets (swing)
function buildSigns(root: Element, list: HouseOut['swing'], mobile: boolean) {
  const r = rng(515);
  const P = plane(root, mobile ? 'wash-lite' : 'wash');
  const S = new Sheet(P, r);
  // static brackets
  list.forEach((s) => { const dir = s.x < 0 ? 1 : 1; S.line(`M${f(s.x - dir * 4)} ${f(s.y - 6)}L${f(s.x + 20)} ${f(s.y - 6)}M${f(s.x - dir * 4)} ${f(s.y + 2)}Q${f(s.x + 4)} ${f(s.y - 6)} ${f(s.x + 14)} ${f(s.y - 6)}M${f(s.x + 6)} ${f(s.y - 6)}q2 -4 5 -1`, SP * 0.85); });
  S.flush();
  const boardW = wash(P, '', 'canvas');
  const iconW = wash(P, '', 'awningDk');
  const outline = ink(P, '', SP * 0.8);
  const fine = ink(P, '', DP);
  const sw = list.map((s) => ({ ...s, hx: s.x + 13, p: pendulum(11, 1.3), ph: r(0, 6) }));
  return {
    draw(clock: number, dt: number, wind: number) {
      const bw: string[] = [], iw: string[] = [], ol: string[] = [], fl: string[] = [];
      for (const s of sw) {
        const a = s.p.step(wind * 0.45 + wobble(clock * 0.9 + s.ph, 1) * 0.3, dt);
        const c = Math.cos(a), sn = Math.sin(a);
        const T = (lx: number, ly: number) => `${f(s.hx + lx * c + ly * sn)} ${f(s.y - 6 - lx * sn + ly * c)}`;
        // two little chains + a board
        fl.push(`M${T(-6, 0)}L${T(-6, 4)}M${T(6, 0)}L${T(6, 4)}`);
        const board = `M${T(-9, 4)}L${T(9, 4)}L${T(9, 19)}L${T(-9, 19)}Z`;
        bw.push(board); ol.push(board);
        // icon
        let icon = '';
        if (s.kind === 'cup') icon = `M${T(-4, 8)}L${T(4, 8)}Q${T(4, 15)} ${T(0, 15)}Q${T(-4, 15)} ${T(-4, 8)}Z M${T(4, 9.5)}Q${T(7, 10)} ${T(4, 12.5)}`;
        else if (s.kind === 'pretzel') icon = `M${T(0, 7)}C${T(-6, 7)} ${T(-6, 15)} ${T(-1, 15)}C${T(2, 14)} ${T(-3, 9)} ${T(0, 9.5)}C${T(3, 9)} ${T(-2, 14)} ${T(1, 15)}C${T(6, 15)} ${T(6, 7)} ${T(0, 7)}Z`;
        else if (s.kind === 'fish') icon = `M${T(-6, 11.5)}Q${T(-1, 6.5)} ${T(3, 11.5)}L${T(6.5, 8.5)}L${T(6.5, 14.5)}L${T(3, 11.5)}Q${T(-1, 16.5)} ${T(-6, 11.5)}Z`;
        else if (s.kind === 'key') icon = `M${T(-6, 11.5)}A2.5 2.5 0 1 1 ${T(-1, 11.5)}L${T(6, 11.5)}L${T(6, 14)}M${T(3.5, 11.5)}L${T(3.5, 13.5)}`;
        else if (s.kind === 'book') icon = `M${T(-6, 8)}L${T(0, 9.5)}L${T(6, 8)}L${T(6, 16)}L${T(0, 17)}L${T(-6, 16)}Z M${T(0, 9.5)}L${T(0, 17)}`;
        iw.push(icon); fl.push(icon);
      }
      boardW.setAttribute('d', bw.join('')); iconW.setAttribute('d', iw.join(''));
      outline.setAttribute('d', ol.join('')); fine.setAttribute('d', fl.join(''));
    },
  };
}

// ------------------------------------------------------------------ the three doors that open
function buildDoor(root: Element, glowG: Element, slot: { x: number; w: number; h: number }, colour: string, seed: number, mobile: boolean) {
  const r = rng(seed);
  const P = plane(root, mobile ? 'wash-lite' : 'wash');
  const x0 = slot.x - slot.w / 2, x1 = slot.x + slot.w / 2, y0 = BASE - slot.h, y1 = BASE - 0.4;
  // interior (dark hall with a floor line and a picture on the wall), lit warm at dusk
  solidWash(P, wr(x0, y0, slot.w, y1 - y0, r, 0.15), 'interior');
  const warm = svgEl('path', { d: wr(x0 + 0.5, y0 + 0.5, slot.w - 1, y1 - y0 - 1, r, 0.1), fill: '#FFCE85', opacity: 0 }, P.wash);
  // a glimpse of the hall: floor line, a picture on the wall, a stair rail (under the leaf)
  svgEl('path', { d: `M${f(x0)} ${f(y1 - 9)}L${f(x1)} ${f(y1 - 11)}M${f(x0 + slot.w * 0.55)} ${f(y0 + 14)}l5 0l0 7l-5 0zM${f(x0 + 3)} ${f(y1 - 10)}L${f(x1 - 2)} ${f(y0 + 22)}`, fill: 'none', stroke: 'currentColor', 'stroke-width': DP, opacity: 0.55 }, P.wash);
  const leafW = wash(P, '', colour);
  const leafEdge = wash(P, '', 'woodDk');
  const leafI = ink(P, '', SP * 0.9);
  const leafD = ink(P, '', DP);
  ink(P, wr(x0, y0, slot.w, y1 - y0, r, 0.15), SP * 0.9);
  if (!document.getElementById('door-spill')) {
    const defs = svgEl('defs', {}, root);
    const g = svgEl('linearGradient', { id: 'door-spill', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    svgEl('stop', { offset: 0, 'stop-color': '#FFD58A', 'stop-opacity': 0.95 }, g);
    svgEl('stop', { offset: 1, 'stop-color': '#FFD58A', 'stop-opacity': 0 }, g);
  }
  const spill = svgEl('path', { fill: 'url(#door-spill)', opacity: 0 }, glowG);
  const glow = svgEl('ellipse', { cx: f(slot.x), cy: f(y0 + slot.h * 0.5), rx: f(slot.w * 1.6), ry: f(slot.h * 0.7), fill: 'url(#g-warm)', opacity: 0 }, glowG);
  let cur = -1, curLit = -1;
  const set = (open: number, lit: number) => {
    if (Math.abs(open - cur) < 1e-4 && Math.abs(lit - curLit) < 1e-4) return;
    cur = open; curLit = lit;
    const th = clamp(open, 0, 1) * 1.22; // swings out toward us, hinged on the left jamb
    const vis = Math.cos(th);               // projected width
    const near = Math.sin(th);              // the free edge comes toward us: a touch bigger
    const fx = x0 + slot.w * vis;
    const grow = near * 2.4;
    const T = y0 - grow, B = y1 + grow * 0.8;
    const leaf = `M${f(x0)} ${f(y0)}L${f(fx)} ${f(T)}L${f(fx)} ${f(B)}L${f(x0)} ${f(y1)}Z`;
    leafW.setAttribute('d', leaf);
    // the leaf's thickness shows as it opens
    const tw = near * 2.2;
    leafEdge.setAttribute('d', open > 0.02 ? `M${f(fx)} ${f(T)}L${f(fx + tw)} ${f(T + 0.6)}L${f(fx + tw)} ${f(B - 0.6)}L${f(fx)} ${f(B)}Z` : '');
    leafI.setAttribute('d', leaf + (open > 0.02 ? `M${f(fx + tw)} ${f(T + 0.6)}L${f(fx + tw)} ${f(B - 0.6)}` : ''));
    // panels, squashed with the leaf
    const P2 = (u: number, v: number) => { const x = x0 + (fx - x0) * u; const yt = y0 + (T - y0) * u, yb = y1 + (B - y1) * u; return `${f(x)} ${f(yt + (yb - yt) * v)}`; };
    let d = '';
    for (const [u0, u1] of [[0.14, 0.45], [0.55, 0.86]]) for (const [v0, v1] of [[0.06, 0.44], [0.52, 0.92]]) d += `M${P2(u0, v0)}L${P2(u1, v0)}L${P2(u1, v1)}L${P2(u0, v1)}Z`;
    d += `M${P2(0.82, 0.55)}L${P2(0.86, 0.55)}`;
    leafD.setAttribute('d', d);
    const inside = smooth(0, 0.25, open) * lit;
    warm.setAttribute('opacity', f(inside * 0.9));
    glow.setAttribute('opacity', f(inside * 0.85));
    // a wedge of light on the paving, from the opening toward the viewer
    spill.setAttribute('d', `M${f(fx)} ${f(BASE - 0.5)}L${f(x1)} ${f(BASE - 0.5)}Q${f(x1 + 8)} ${f(BASE + 14)} ${f(x1 + 16)} ${f(BASE + 30)}L${f(fx - 12)} ${f(BASE + 30)}Q${f(fx - 5)} ${f(BASE + 14)} ${f(fx)} ${f(BASE - 0.5)}Z`);
    spill.setAttribute('opacity', f(inside * 0.6));
  };
  return { set };
}

// ------------------------------------------------------------------ build
export function buildTown(stack: Stack, mobile: boolean): Town {
  const q = new URLSearchParams(location.search);
  const only = q.has('one') ? +q.get('one')! : -1; // preview: build a single house (look test)
  const back = stack.svg('townBack', DEPTH.townBack, { haze: 0.15 });
  const main = stack.svg('town', DEPTH.town);
  const wins: Win[] = [];
  if (only < 0) buildBackRow(back, mobile, wins);

  buildPaving(main.root, mobile);
  if (only < 0) buildAlleys(main.root, frontRow(), mobile);
  const glowG = svgEl('g', { style: 'mix-blend-mode:screen' }, main.root);
  const pA = plane(main.root, mobile ? 'wash-lite' : 'wash');
  const pB = plane(main.root, mobile ? 'wash-lite' : 'wash');
  const doorSlots = DOORS.map((x, i) => ({ x, w: i === 2 ? 17 : 19, h: 60 }));
  const outs: HouseOut[] = [];
  const specs = frontRow();
  const FA: Ctx = { S: new Sheet(pA, rng(1)), P: pA, r: rng(1), glowG, wins, depth: DEPTH.town, holes: [], glints: [] };
  const FB: Ctx = { S: new Sheet(pB, rng(2)), P: pB, r: rng(2), glowG, wins, depth: DEPTH.town, holes: [], glints: [] };
  specs.forEach((h, i) => {
    if (only >= 0 && i !== only) return;
    const C = i % 2 ? FB : FA;
    C.r = rng(1000 + h.seed * 17); C.S.r = C.r; C.holes = [];
    outs.push(house(C, h, doorSlots));
  });
  flushCtx(FA); flushCtx(FB);
  // wall lamps (glow at dusk): drawn small and static, light on the glow group
  const lamps = plane(main.root, mobile ? 'wash-lite' : 'wash');
  const lampLights: Array<{ el: SVGPathElement; glow: SVGCircleElement; thr: number }> = [];
  {
    const S = new Sheet(lamps, rng(77));
    outs.flatMap((o) => o.lamps).forEach(({ x, y }, i) => {
      const body = `M${f(x - 3)} ${f(y)}L${f(x + 3)} ${f(y)}L${f(x + 2.2)} ${f(y + 8)}L${f(x - 2.2)} ${f(y + 8)}Z`;
      const el = svgEl('path', { d: body, style: 'fill:var(--c-glass)' }, lamps.ink);
      S.line(body + `M${f(x - 4)} ${f(y)}L${f(x)} ${f(y - 3)}L${f(x + 4)} ${f(y)}Z M${f(x - 1.6)} ${f(y + 8)}L${f(x + 1.6)} ${f(y + 8)}L${f(x)} ${f(y + 10)}Z`, DP * 1.1);
      lampLights.push({ el, glow: svgEl('circle', { cx: f(x), cy: f(y + 4), r: 26, fill: 'url(#g-lantern)', opacity: 0 }, glowG), thr: 0.02 + i * 0.05 });
    });
    S.flush();
  }
  // the three doors
  const doorCols = ['shutter', 'teal', 'roofDk'];
  const doorParts = only >= 0 && only < 13 ? [] : doorSlots.map((s, i) => buildDoor(main.root, glowG, s, doorCols[i], 600 + i, mobile));
  const signs = buildSigns(main.root, outs.flatMap((o) => o.swing), mobile);
  // market stalls + strings between houses (balcony-level anchors, sagging over the street)
  const anchorsByHouse = outs.map((o) => o.anchors);
  const strings: Array<{ a: Anchor; b: Anchor; sag: number; kind: 'flags' | 'lanterns' }> = [];
  if (only < 0) {
    const spec = specs;
    const fl = (i: number) => BASE - (spec[i].gh ?? 70) - 8;
    const pairs: Array<[number, number, 'flags' | 'lanterns', number]> = [
      [-430, -200, 'flags', 0], [-230, 60, 'lanterns', 6], [40, 300, 'flags', -10], [260, 520, 'lanterns', 0], [500, 700, 'flags', -16], [690, 960, 'lanterns', -4], [930, 1110, 'flags', -8],
    ];
    pairs.forEach(([a, b, kind, dy], i) => {
      const ia = spec.findIndex((h) => a >= h.x0 && a <= h.x1), ib = spec.findIndex((h) => b >= h.x0 && b <= h.x1);
      const ya = fl(Math.max(0, ia)) - 40 + dy * 0.5, yb = fl(Math.max(0, ib)) - 44 + (i % 2) * 6;
      strings.push({ a: { x: a, y: ya }, b: { x: b, y: yb }, sag: kind === 'flags' ? 18 : 22, kind });
    });
    void anchorsByHouse;
  }
  const market = buildMarket(main.root, glowG, strings, mobile, only >= 0 ? ['fruit'] : undefined);
  const water = only >= 0 ? null : buildWaterfront(main.root, glowG, mobile);
  main.root.appendChild(glowG); // light on top of everything

  const doors = doorSlots.map((s) => ({ x: s.x, y: BASE, w: s.w, h: s.h }));
  let doorOpen = [0, 0, 0];
  let lampV = 0;
  return {
    doors,
    windows: wins.filter((w) => w.depth === DEPTH.town).map((w) => ({ el: w.el, x: w.x, y: w.y })),
    layers: [back, main],
    setDoors(open) { doorOpen = [open[0] ?? 0, open[1] ?? 0, open[2] ?? 0]; },
    draw({ look: L, clock, dt, wind, tChanged }) {
      if (tChanged) {
        lampV = L.dn.lamp;
        const g1 = grade(COLOURS.glass, L, DEPTH.town), g0 = grade(COLOURS.glass, L, DEPTH.townBack, 0.15);
        for (const w of wins) {
          const lit = smooth(w.thr, w.thr + 0.3, lampV);
          if (Math.abs(lit - w.lit) < 1e-3) continue;
          w.lit = lit;
          (w.el as SVGPathElement).style.fill = lit > 0.01 ? rgb(mix(w.depth === DEPTH.town ? g1 : g0, WARM, lit)) : 'var(--c-glass)';
          w.glow.setAttribute('opacity', f(lit * 0.85));
        }
        for (const l of lampLights) {
          const lit = smooth(l.thr, l.thr + 0.25, lampV);
          l.el.style.fill = lit > 0.01 ? rgb(mix(g1, [255, 226, 160], lit)) : 'var(--c-glass)';
          l.glow.setAttribute('opacity', f(lit * 0.9));
        }
      }
      doorParts.forEach((d, i) => d.set(doorOpen[i], smooth(0.05, 0.45, lampV)));
      signs.draw(clock, dt, wind);
      market.draw({ look: L, clock, dt, wind, tChanged });
      water?.draw({ look: L, clock, dt, wind, tChanged });
    },
  };
}

// ------------------------------------------------------------------ foreground props (d 1.35)
export function buildTownFore(stack: Stack, mobile: boolean): { draw(P: { look: Look; clock: number; dt: number; wind: number }): void } {
  const L = stack.svg('townFore', DEPTH.fore);
  const r = rng(1350);
  const P = plane(L.root, mobile ? 'wash-lite' : 'wash');
  const S = new Sheet(P, r);
  const glowG = svgEl('g', { style: 'mix-blend-mode:screen' }, L.root);
  // Local x where a prop sits at screen centre for main-plane camera x c:  1.35·c − 910.
  // Market camera runs 300 → 1100, so props live at local −500 … 560. Feet at y ≈ 700 (just under the frame).
  const FY = 706;
  // 1. an iron lamp post (left), lit at dusk
  const lx = -700;
  const post = `M${f(lx - 2.2)} ${f(FY)}L${f(lx - 1.4)} ${f(FY - 200)}L${f(lx + 1.4)} ${f(FY - 200)}L${f(lx + 2.2)} ${f(FY)}Z`;
  S.fill(post, 'navy', 1, true); S.line(post, SP * 1.1);
  S.fill(wp([[lx - 7, FY - 26], [lx + 7, FY - 26], [lx + 9, FY], [lx - 9, FY]], r, 0.2), 'navy', 1, true);
  S.line(wp([[lx - 7, FY - 26], [lx + 7, FY - 26], [lx + 9, FY], [lx - 9, FY]], r, 0.2) + `M${f(lx - 5)} ${f(FY - 40)}L${f(lx + 5)} ${f(FY - 40)}M${f(lx - 4)} ${f(FY - 37)}L${f(lx + 4)} ${f(FY - 37)}`, SP);
  const headY = FY - 222;
  const head = `M${f(lx - 8)} ${f(headY)}L${f(lx + 8)} ${f(headY)}L${f(lx + 5)} ${f(headY + 20)}L${f(lx - 5)} ${f(headY + 20)}Z`;
  const glassEl = svgEl('path', { d: head, style: 'fill:var(--c-glass)' }, P.ink);
  S.line(head + `M${f(lx)} ${f(headY)}L${f(lx)} ${f(headY + 20)}M${f(lx - 11)} ${f(headY)}L${f(lx)} ${f(headY - 9)}L${f(lx + 11)} ${f(headY)}Z M${f(lx - 4)} ${f(headY + 20)}L${f(lx + 4)} ${f(headY + 20)}L${f(lx + 2)} ${f(FY - 200)}L${f(lx - 2)} ${f(FY - 200)}Z M${f(lx)} ${f(headY - 9)}l0 -5`, SP);
  S.fill(`M${f(lx - 11)} ${f(headY)}L${f(lx)} ${f(headY - 9)}L${f(lx + 11)} ${f(headY)}Z`, 'navy', 2);
  // a scroll arm with a hanging flower basket
  S.line(`M${f(lx + 1.4)} ${f(FY - 150)}Q${f(lx + 18)} ${f(FY - 160)} ${f(lx + 26)} ${f(FY - 150)}q4 4 0 7M${f(lx + 1.4)} ${f(FY - 140)}q10 -2 14 -10`, SP);
  const glow = svgEl('circle', { cx: f(lx), cy: f(headY + 10), r: 60, fill: 'url(#g-lantern)', opacity: 0 }, glowG);
  const basket = { x: lx + 24, y: FY - 150, p: pendulum(7, 0.9), ph: 1 };
  const bW = wash(P, '', 'awningDk'), bF = wash(P, '', 'geranium'), bL = wash(P, '', 'foliage'), bI = ink(P, '', DP * 1.3);
  // 2. a cluster of flower pots (middle)
  const pots: Array<[number, number, string]> = [[-30, 16, 'orange'], [-10, 12, 'roofDk'], [8, 18, 'orange'], [28, 10, 'teal']];
  pots.forEach(([px, ps, c]) => {
    const pd = wp([[px - ps * 0.6, FY - ps * 1.3], [px + ps * 0.6, FY - ps * 1.3], [px + ps * 0.45, FY], [px - ps * 0.45, FY]], r, 0.25);
    S.fill(pd, c, 2); S.line(pd + hl(px - ps * 0.65, FY - ps * 1.05, px + ps * 0.65, FY - ps * 1.05, r, 0.2), SP);
    const bl: string[] = [], lv: string[] = [];
    for (let k = 0; k < 7; k++) {
      const a = (k / 6 - 0.5) * 2.2;
      lv.push(we(px + Math.sin(a) * ps * 0.7, FY - ps * 1.35 - Math.cos(a) * ps * 0.5, ps * 0.22, ps * 0.14, r, 0.2, 7, a));
      if (k % 2 === 0) bl.push(we(px + Math.sin(a) * ps * 0.55, FY - ps * 1.5 - Math.cos(a) * ps * 0.7, ps * 0.16, ps * 0.15, r, 0.2, 7));
    }
    S.fill(lv.join(''), 'foliage', 3); S.line(lv.join(''), DP * 1.2);
    S.fill(bl.join(''), c === 'teal' ? 'lemon' : 'geranium', 4); S.line(bl.join(''), DP * 1.2);
  });
  // 3. crates of apples + a barrel (right)
  crate(S, 420, 470, FY - 30, FY, 2);
  pile(S, 421, 469, FY - 33, 'apple', 4.2, 3, 2);
  crate(S, 474, 512, FY - 24, FY, 2, 'woodDk');
  pile(S, 475, 511, FY - 27, 'orange', 4, 3, 2);
  const brl = wp([[524, FY - 40], [552, FY - 40], [556, FY - 20], [552, FY], [524, FY], [520, FY - 20]], r, 0.3);
  S.fill(brl, 'wood', 2); S.line(brl + `M520.5 ${FY - 30}Q538 ${FY - 28} 555.5 ${FY - 30}M520.5 ${FY - 10}Q538 ${FY - 8} 555.5 ${FY - 10}M531 ${FY - 40}Q529 ${FY - 20} 531 ${FY}M545 ${FY - 40}Q547 ${FY - 20} 545 ${FY}`, SP);
  S.flush();
  let lampOn = -1;
  return {
    draw({ look: Lk, clock, dt, wind }) {
      const lit = smooth(0.0, 0.35, Lk.dn.lamp);
      if (Math.abs(lit - lampOn) > 1e-3) {
        lampOn = lit;
        glassEl.style.fill = lit > 0.01 ? rgb(mix(grade(COLOURS.glass, Lk, DEPTH.fore), [255, 226, 160], lit)) : 'var(--c-glass)';
        glow.setAttribute('opacity', f(lit * 0.95));
      }
      const a = basket.p.step(wind * 0.35 + wobble(clock * 0.7 + basket.ph, 1) * 0.25, dt);
      const deg = a * 57.3;
      const c = Math.cos(a), s = Math.sin(a);
      const T = (x: number, y: number) => `${f(basket.x + x * c + y * s)} ${f(basket.y - x * s + y * c)}`;
      const bowl = `M${T(-9, 12)}L${T(9, 12)}Q${T(8, 22)} ${T(0, 22)}Q${T(-8, 22)} ${T(-9, 12)}Z`;
      bW.setAttribute('d', bowl);
      let fl = '', lv = '';
      for (let k = 0; k < 5; k++) fl += `M${T(-7 + k * 3.5 - 1.6, 10.5)}a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0`;
      for (let k = 0; k < 4; k++) lv += `M${T(-8 + k * 5, 18 + (k % 2) * 3)}q1.5 3 0 6q-1.5 -3 0 -6Z`;
      bF.setAttribute('d', fl); bL.setAttribute('d', lv);
      const e = hang([basket.x, basket.y], 12, deg);
      bI.setAttribute('d', bowl + fl + lv + `M${f(basket.x)} ${f(basket.y)}L${T(-8, 12)}M${f(basket.x)} ${f(basket.y)}L${T(8, 12)}M${f(e[0])} ${f(e[1])}l0 0.1`);
    },
  };
}

// keep tree-shaking quiet for helpers exported for the preview
export { smoothPath, wash as _wash };
