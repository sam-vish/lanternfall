// market.ts — market stalls with striped awnings, fruit crates, bunting and lantern strings on hang() + wind.
//
// Also home to the small drawing kit shared by town.ts and dock.ts:
//   Sheet   batches one plane's washes (by z-level and colour) and ink strokes (by pen width), so a whole
//           house is a dozen <path>s instead of hundreds.
// Everything static is built once. Per frame only the things on pendulums rewrite their path strings
// (one path per colour per string, so a string of 14 flags is 4 paths).
import { plane, wash, solidWash, ink, svgEl, wl, wp, wr, hl, we, rng, smoothPath, type Plane, type Rnd } from '../style/draw.ts';
import { registerColours, grade, COLOURS, mix, rgb, type Look } from '../style/palette.ts';
import { pendulum, wobble, smooth, type Pendulum } from '../lib/motion.ts';
import { hang, f } from '../lib/ink.ts';
import { LANES, SP, DP } from './world.ts';

registerColours({
  canvas: '#F8EEDA',       // awning cream stripes, cloth
  apple: '#D94B3A', lemon: '#F2D04C', greens: '#7FAE55', plumFruit: '#7A4A78',
  bread: '#D9A05B', breadDk: '#B97C3E',
  tin: '#AEB8C2', chalk: '#3C4442',
  geranium: '#E0473A', bloomPink: '#EE9AB0', bloomWhite: '#FBF6EA',
});

export { SP, DP };
export const BACK = LANES.back + 2;       // stall feet / crates stand just behind the walkers' back lane

// ------------------------------------------------------------------ drawing kit
interface FillOp { lv: number; c: string; d: string; solid: boolean; op: number; i: number }

/** Batches one plane: fills sorted by level (then call order) and merged per colour; ink merged per pen width. */
export class Sheet {
  private fills: FillOp[] = [];
  private lines = new Map<string, string[]>();
  private n = 0;
  constructor(public p: Plane, public r: Rnd) {}
  /** Shapes must be wound clockwise (merged same-colour shapes use nonzero fill). */
  fill(d: string, c: string, lv = 1, solid = false, op = 1): this { this.fills.push({ lv, c, d, solid, op, i: this.n++ }); return this; }
  line(d: string, w = SP, op = 1): this {
    const k = `${w}|${op}`;
    const a = this.lines.get(k);
    if (a) a.push(d); else this.lines.set(k, [d]);
    return this;
  }
  /** fill + outline in one go */
  shape(d: string, c: string, lv = 1, w = SP, solid = false): this { this.fill(d, c, lv, solid); return this.line(d, w); }
  flush(): void {
    // group by level, then by the first appearance of each colour within that level (so same colours merge)
    const first = new Map<string, number>();
    for (const x of this.fills) { const k = `${x.lv}|${x.c}|${x.solid}|${x.op}`; if (!first.has(k)) first.set(k, x.i); }
    const key = (x: FillOp) => first.get(`${x.lv}|${x.c}|${x.solid}|${x.op}`)!;
    const s = this.fills.slice().sort((a, b) => a.lv - b.lv || key(a) - key(b) || a.i - b.i);
    let cur: FillOp | null = null;
    const emit = (x: FillOp) => { if (x.solid) solidWash(this.p, x.d, x.c, x.op); else wash(this.p, x.d, x.c, x.op); };
    for (const x of s) {
      if (cur && cur.c === x.c && cur.solid === x.solid && cur.op === x.op && cur.lv === x.lv) cur.d += x.d;
      else { if (cur) emit(cur); cur = { ...x }; }
    }
    if (cur) emit(cur);
    for (const [k, ds] of this.lines) { const [w, op] = k.split('|').map(Number); ink(this.p, ds.join(''), w, op); }
    this.fills = []; this.lines.clear();
  }
}

export const FONT = "'Caveat', 'Bradley Hand', cursive";
/** Hand lettering (ink colour, in the plane's ink group). */
export function letter(p: Plane, x: number, y: number, s: string, size: number, opts: { anchor?: string; rot?: number; fill?: string } = {}): SVGTextElement {
  const t = svgEl('text', { x: f(x), y: f(y), 'font-size': size, 'font-family': FONT, 'font-weight': 500, 'text-anchor': opts.anchor ?? 'middle', 'dominant-baseline': 'central', fill: opts.fill ?? 'currentColor' }, p.ink);
  if (opts.rot) t.setAttribute('transform', `rotate(${opts.rot} ${f(x)} ${f(y)})`);
  t.textContent = s;
  return t;
}

/** Fruit pile: rows of little wobbly circles, stacked as a mound. Returns nothing; fills + rims go on the sheet. */
export function pile(S: Sheet, x0: number, x1: number, yTop: number, colour: string, rad: number, lv = 3, rows = 2, leafy = false): void {
  const r = S.r;
  const fills: string[] = [], rims: string[] = [], marks: string[] = [];
  for (let row = 0; row < rows; row++) {
    const y = yTop - row * rad * 1.45;
    const inset = row * rad * 0.9;
    for (let x = x0 + rad + inset; x <= x1 - rad - inset + 0.01; x += rad * 1.9) {
      const cx = x + r(-0.4, 0.4), cy = y + r(-0.5, 0.3), rr = rad * r(0.88, 1.08);
      const d = we(cx, cy, rr, rr * 0.94, r, 0.06, 8);
      fills.push(d); rims.push(d);
      if (leafy) marks.push(`M${f(cx - rr * 0.5)} ${f(cy)}q${f(rr * 0.5)} ${f(-rr * 0.5)} ${f(rr)} 0`);
      else if (r() < 0.6) marks.push(`M${f(cx + rr * 0.1)} ${f(cy - rr * 0.95)}l${f(r(0.3, 0.9))} ${f(-r(0.7, 1.3))}`);
    }
  }
  S.fill(fills.join(''), colour, lv);
  S.line(rims.join(''), DP * 0.9);
  if (marks.length) S.line(marks.join(''), DP * 0.7);
}

/** Wooden crate (front face) at x0..x1, top yTop, bottom yBot. */
export function crate(S: Sheet, x0: number, x1: number, yTop: number, yBot: number, lv = 2, colour = 'wood'): void {
  const r = S.r;
  const d = wr(x0, yTop, x1 - x0, yBot - yTop, r, 0.25);
  S.fill(d, colour, lv);
  S.line(d, SP * 0.8);
  const n = Math.max(2, Math.round((yBot - yTop) / 5));
  const sl: string[] = [];
  for (let k = 1; k < n; k++) { const y = yTop + ((yBot - yTop) * k) / n; sl.push(hl(x0 + 0.6, y, x1 - 0.6, y + r(-0.3, 0.3), r, 0.2)); }
  S.line(sl.join(''), DP);
  S.line(hl(x0 + 2.2, yTop + 0.8, x0 + 2.2, yBot - 0.8, r, 0.1) + hl(x1 - 2.2, yTop + 0.8, x1 - 2.2, yBot - 0.8, r, 0.1), DP);
}

// ------------------------------------------------------------------ stalls
export type StallKind = 'fruit' | 'flowers' | 'bread' | 'lanterns' | 'fish';

interface StallSpec { kind: StallKind; x: number; w: number; awn: [string, string]; sign: string; seed: number }

interface Swinger { x: number; y: number; len: number; p: Pendulum; ph: number; k: number }

/** One stall. Its hanging goods (lanterns, pretzels) are returned as swingers for the per-frame pass. */
function stall(root: Element, sp: StallSpec, mobile: boolean, glowG: Element) {
  const r = rng(sp.seed);
  const P = plane(root, mobile ? 'wash-lite' : 'wash');
  const S = new Sheet(P, r);
  const { x, w } = sp;
  const x0 = x - w / 2, x1 = x + w / 2;
  const top = BACK - 82 + r(-2, 2);           // awning top
  const val = top + 14;                       // valance line
  const table = BACK - 30;                    // counter top
  // ---- posts (behind everything)
  const posts = [x0 + 3, x1 - 3];
  posts.forEach((px) => S.shape(wp([[px - 1.1, top + 4], [px + 1.1, top + 4], [px + 1.3, BACK], [px - 1.3, BACK]], r, 0.15), 'woodDk', 0, SP * 0.7));
  // ---- back cloth (shade under the awning): a soft cool wash so the goods read
  const backD = wp([[x0 + 3, val], [x1 - 3, val], [x1 - 3, table], [x0 + 3, table]], r, 0.4);
  S.fill(backD, 'canvas', 0, true);
  S.fill(backD, 'shade', 1, false, 0.6);
  // ---- awning: a band that slopes toward us + scalloped valance, vertical stripes
  const aw = wp([[x0 - 4, top + 1.5], [x + 0.1 * w, top - 0.6], [x1 + 4, top + 1.5], [x1 + 5, val], [x0 - 5, val]], r, 0.3);
  S.fill(aw, sp.awn[0], 2, true);
  const nS = Math.max(6, Math.round((w + 10) / 7.5));
  const sw = (w + 10) / nS;
  const stripes: string[] = [], stripeL: string[] = [];
  let scal = `M${f(x0 - 5)} ${f(val)}`;
  for (let k = 0; k < nS; k++) {
    const a = x0 - 5 + k * sw, b = a + sw;
    scal += `Q${f(a + sw / 2)} ${f(val + 6.5 + r(-0.4, 0.4))} ${f(b)} ${f(val)}`;
    if (k % 2 === 1) {
      stripes.push(`M${f(a + 0.4)} ${f(top + 1)}L${f(b - 0.2)} ${f(top + 1)}L${f(b)} ${f(val)}Q${f(a + sw / 2)} ${f(val + 6.5)} ${f(a)} ${f(val)}Z`);
    }
    if (k > 0) stripeL.push(`M${f(a)} ${f(top + 1)}L${f(a)} ${f(val)}`);
  }
  const scallopFill = scal + `L${f(x1 + 5)} ${f(val - 0.5)}L${f(x0 - 5)} ${f(val - 0.5)}Z`;
  S.fill(scallopFill, sp.awn[0], 2, true);
  S.fill(stripes.join(''), sp.awn[1], 3);
  S.line(aw, SP);
  S.line(scal, SP * 0.85);
  S.line(stripeL.join(''), DP * 0.8);
  S.line(hl(x0 - 4, top + 5, x1 + 4, top + 5, r, 0.3), DP); // fold where the awning bends
  // ---- counter: table top, cloth front with a hem, legs
  const clothCol = sp.kind === 'bread' ? 'canvas' : sp.kind === 'flowers' ? 'teal' : sp.kind === 'lanterns' ? 'roofDk' : sp.kind === 'fish' ? 'shutter' : 'canvas';
  const tab = wr(x0 + 1, table, w - 2, 3, r, 0.15);
  S.shape(tab, 'wood', 3, SP * 0.8);
  const cloth = wp([[x0 + 2, table + 3], [x1 - 2, table + 3], [x1 - 1.5, table + 19], [x0 + 1.5, table + 19]], r, 0.3);
  S.fill(cloth, clothCol, 3, true);
  // cloth hem: little scallops + fold lines
  let hem = `M${f(x0 + 1.5)} ${f(table + 19)}`;
  for (let xx = x0 + 1.5; xx < x1 - 2; xx += 6) hem += `Q${f(xx + 3)} ${f(table + 21.5)} ${f(Math.min(x1 - 1.5, xx + 6))} ${f(table + 19)}`;
  S.line(`M${f(x0 + 2)} ${f(table + 3)}L${f(x0 + 1.5)} ${f(table + 19)}M${f(x1 - 2)} ${f(table + 3)}L${f(x1 - 1.5)} ${f(table + 19)}` + hem, SP * 0.8);
  const folds: string[] = [];
  for (let k = 0; k < 4; k++) { const fx = x0 + w * (0.18 + k * 0.22) + r(-2, 2); folds.push(hl(fx, table + 5, fx + r(-1, 1), table + 18, r, 0.4)); }
  S.line(folds.join(''), DP * 0.8, 0.8);
  if (clothCol === 'canvas') { // gingham-ish stripe on cream cloth
    S.fill(wr(x0 + 2, table + 13, w - 4, 3, r, 0.2), sp.kind === 'bread' ? 'roof' : 'shutter', 4, false, 0.7);
  }
  S.line(`M${f(x0 + 4)} ${f(table + 19)}l0 ${f(BACK - table - 19)}M${f(x1 - 4)} ${f(table + 19)}l0 ${f(BACK - table - 19)}`, SP * 0.8);
  // ---- goods
  const swingers: Swinger[] = [];
  const goods = (kind: StallKind) => {
    if (kind === 'fruit') {
      // three tilted display crates on the table + two crates on the ground
      const cw = (w - 8) / 3;
      const cols = ['orange', 'apple', 'greens'];
      for (let k = 0; k < 3; k++) {
        const a = x0 + 4 + k * cw + 0.6, b = a + cw - 1.2;
        crate(S, a, b, table - 8, table, 4);
        pile(S, a + 0.5, b - 0.5, table - 9.5, cols[k], cols[k] === 'greens' ? 2.6 : 2.2, 5, 2, cols[k] === 'greens');
      }
      // crates on the ground beside the stall
      crate(S, x1 + 2, x1 + 18, BACK - 11, BACK, 4);
      pile(S, x1 + 2.6, x1 + 17.4, BACK - 12.5, 'lemon', 2.1, 5, 2);
      crate(S, x0 - 17, x0 - 2, BACK - 10, BACK, 4);
      pile(S, x0 - 16.4, x0 - 2.6, BACK - 11.5, 'apple', 2.2, 5, 2);
      // price cards on sticks
      [x0 + 4 + cw * 0.5, x0 + 4 + cw * 1.5, x0 + 4 + cw * 2.5].forEach((cx, i) => {
        const card = wr(cx - 4, table - 21, 8, 5, r, 0.15);
        S.shape(card, 'paper', 6, DP);
        S.line(`M${f(cx)} ${f(table - 16)}l0 4`, DP);
        letter(P, cx, table - 18.6, ['2¢', '3¢', '1¢'][i], 4.2);
      });
    } else if (kind === 'flowers') {
      // tin buckets with bouquets on the table and on the ground
      const buckets: Array<[number, number, number]> = [[x0 + 10, table, 1], [x + 0, table, 1], [x1 - 10, table, 1], [x0 - 9, BACK, 1.25], [x1 + 9, BACK, 1.2]];
      const blooms = ['geranium', 'bloomPink', 'lemon', 'bloomWhite', 'plum', 'orange'];
      buckets.forEach(([bx, by, s], i) => {
        const bw = 5.5 * s, bh = 8 * s;
        const stems: string[] = [];
        const heads: Record<string, string[]> = {};
        const leaves: string[] = [];
        const n = 9;
        for (let k = 0; k < n; k++) {
          const ang = (k / (n - 1) - 0.5) * 1.5 + r(-0.12, 0.12);
          const len = (13 + r(-2, 4)) * s;
          const tx = bx + Math.sin(ang) * len, ty = by - bh - Math.cos(ang) * len;
          stems.push(`M${f(bx + (k / (n - 1) - 0.5) * bw)} ${f(by - bh + 1)}Q${f(bx + Math.sin(ang) * len * 0.3)} ${f(by - bh - len * 0.5)} ${f(tx)} ${f(ty)}`);
          const c = blooms[(i * 2 + k) % (i === 1 ? 2 : blooms.length)];
          (heads[c] ??= []).push(we(tx, ty, 2.1 * s, 1.9 * s, r, 0.15, 7));
          if (k % 2) leaves.push(`M${f(tx - Math.sin(ang) * len * 0.45)} ${f(ty + len * 0.4)}q${f(-2.5 * s)} ${f(-0.6 * s)} ${f(-3.5 * s)} ${f(-2.2 * s)}`);
        }
        S.line(stems.join(''), DP * 0.9);
        S.fill(leaves.join(''), 'foliage', 5);
        S.line(leaves.join(''), DP * 0.7);
        for (const c in heads) { S.fill(heads[c].join(''), c, 5); S.line(heads[c].join(''), DP * 0.7); }
        const b = wp([[bx - bw, by - bh], [bx + bw, by - bh], [bx + bw * 0.78, by], [bx - bw * 0.78, by]], r, 0.15);
        S.shape(b, 'tin', 6, SP * 0.8);
        S.line(hl(bx - bw * 0.9, by - bh * 0.45, bx + bw * 0.9, by - bh * 0.45, r, 0.1), DP * 0.7);
      });
      // a watering can on the ground
      const cx = x1 + 22;
      S.shape(wp([[cx - 5, BACK - 8], [cx + 4, BACK - 8], [cx + 4.5, BACK], [cx - 5.5, BACK]], r, 0.15), 'teal', 4, SP * 0.8);
      S.line(`M${f(cx + 4)} ${f(BACK - 4)}l6 -7l1.2 0.6M${f(cx - 3.5)} ${f(BACK - 8)}q3.5 -6 7 0`, SP * 0.7);
    } else if (kind === 'bread') {
      // baskets of round loaves, a basket of baguettes standing up, pretzels hanging from the awning bar
      const basket = (bx: number, bw: number, by: number) => {
        const b = wp([[bx - bw, by - 6], [bx + bw, by - 6], [bx + bw * 0.85, by], [bx - bw * 0.85, by]], r, 0.15);
        S.shape(b, 'awningDk', 5, SP * 0.8);
        const weave: string[] = [];
        for (let xx = bx - bw + 2; xx < bx + bw - 1; xx += 2.4) weave.push(`M${f(xx)} ${f(by - 5.6)}l${f(-0.3)} 5.2`);
        weave.push(hl(bx - bw * 0.95, by - 3, bx + bw * 0.95, by - 3, r, 0.1));
        S.line(weave.join(''), DP * 0.7);
      };
      // loaves
      const loaves = (bx: number, bw: number, by: number) => {
        const ds: string[] = [], sc: string[] = [];
        for (let xx = bx - bw + 4; xx < bx + bw - 2; xx += 7) {
          const d = we(xx, by - 7.5, 3.8, 2.8, r, 0.05, 9);
          ds.push(d);
          sc.push(`M${f(xx - 1.8)} ${f(by - 8.5)}l1.2 1.4M${f(xx)} ${f(by - 9)}l1.2 1.4M${f(xx + 1.8)} ${f(by - 8.5)}l1 1.2`);
        }
        S.fill(ds.join(''), 'bread', 4); S.line(ds.join(''), DP); S.line(sc.join(''), DP * 0.7);
      };
      loaves(x0 + 14, 11, table); basket(x0 + 14, 11, table);
      loaves(x + 6, 10, table); basket(x + 6, 10, table);
      // baguettes standing in a tall basket at the right end of the table
      const bx = x1 - 9;
      const bag: string[] = [];
      for (let k = 0; k < 5; k++) { const a = (k - 2) * 0.16; const L0 = 22 + r(-2, 3); bag.push(wp([[bx - 1.4 + (k - 2) * 1.8, table - 6], [bx + 1.4 + (k - 2) * 1.8, table - 6], [bx + (k - 2) * 1.8 + Math.sin(a) * L0 + 1.3, table - 6 - Math.cos(a) * L0], [bx + (k - 2) * 1.8 + Math.sin(a) * L0 - 1.3, table - 6 - Math.cos(a) * L0]], r, 0.15)); }
      S.fill(bag.join(''), 'bread', 4); S.line(bag.join(''), DP);
      const tb = wp([[bx - 6, table - 10], [bx + 6, table - 10], [bx + 5, table], [bx - 5, table]], r, 0.15);
      S.shape(tb, 'awningDk', 5, SP * 0.8);
      S.line(`M${f(bx - 5.5)} ${f(table - 6)}L${f(bx + 5.5)} ${f(table - 6)}M${f(bx - 5.2)} ${f(table - 3)}L${f(bx + 5.2)} ${f(table - 3)}`, DP * 0.7);
      // a stack of flour sacks on the ground
      const sack = (sx: number, sy: number) => { const d = wp([[sx - 6, sy - 9], [sx - 2, sy - 10.5], [sx + 2, sy - 10.5], [sx + 6, sy - 9], [sx + 6.8, sy], [sx - 6.8, sy]], r, 0.3); S.shape(d, 'canvas', 4, SP * 0.8); S.line(`M${f(sx - 2)} ${f(sy - 10)}q2 2.5 4 0`, DP); };
      sack(x0 - 9, BACK); sack(x0 - 21, BACK); sack(x0 - 15, BACK - 9.5);
      // pretzels: hang under the awning bar
      [x0 + 10, x0 + 22, x1 - 22].forEach((px, i) => swingers.push({ x: px, y: val + 2, len: 7 + i, p: pendulum(9, 1.2), ph: r(0, 6), k: 1 }));
    } else if (kind === 'lanterns') {
      // folded paper lanterns stacked on the table, lit ones hanging from the bar
      const cols = ['lantern', 'roof', 'lantern', 'canvas', 'rose', 'lantern'];
      for (let k = 0; k < 6; k++) {
        const lx = x0 + 7 + k * ((w - 14) / 5), ly = table - 4.5;
        const d = we(lx, ly, 4, 3.6, r, 0.05, 10);
        S.fill(d, cols[k], 4); S.line(d, DP);
        S.line(`M${f(lx - 3.6)} ${f(ly - 1.2)}q3.6 1 7.2 0M${f(lx - 3.6)} ${f(ly + 1.2)}q3.6 1 7.2 0M${f(lx - 1.6)} ${f(ly - 3.6)}l3.2 0`, DP * 0.6);
      }
      for (let k = 0; k < 4; k++) swingers.push({ x: x0 + 8 + k * ((w - 16) / 3), y: val + 1, len: 9 + (k % 2) * 4, p: pendulum(8, 1.0), ph: r(0, 6), k: 2 });
      // a paper bag of wicks + a pot of brushes (wish writing!)
      const jx = x1 + 8;
      S.shape(wp([[jx - 4, BACK - 9], [jx + 4, BACK - 9], [jx + 3.6, BACK], [jx - 3.6, BACK]], r, 0.15), 'roofDk', 4, SP * 0.8);
      S.line(`M${f(jx - 2)} ${f(BACK - 9)}l-1.5 -7M${f(jx)} ${f(BACK - 9)}l0.3 -8M${f(jx + 2)} ${f(BACK - 9)}l2 -6.5`, DP);
    } else if (kind === 'fish') {
      // ice trough with fish, a scale, a bucket
      const tr = wr(x0 + 4, table - 6, w - 8, 6, r, 0.2);
      S.shape(tr, 'tin', 4, SP * 0.8);
      const fishes: string[] = [], eyes: string[] = [];
      for (let xx = x0 + 9; xx < x1 - 8; xx += 9) {
        const y = table - 7.5 + r(-0.5, 0.5);
        fishes.push(`M${f(xx - 4)} ${f(y)}Q${f(xx)} ${f(y - 3)} ${f(xx + 3)} ${f(y)}L${f(xx + 5.5)} ${f(y - 2)}L${f(xx + 5.5)} ${f(y + 2)}L${f(xx + 3)} ${f(y)}Q${f(xx)} ${f(y + 3)} ${f(xx - 4)} ${f(y)}Z`);
        eyes.push(we(xx - 2.2, y - 0.5, 0.45, 0.45, r, 0, 5));
      }
      S.fill(fishes.join(''), 'lakeLt', 5); S.line(fishes.join(''), DP);
      S.fill(eyes.join(''), 'navy', 6);
      crate(S, x1 + 2, x1 + 16, BACK - 10, BACK, 4, 'woodDk');
    }
  };
  goods(sp.kind);
  // ---- sign board hanging from the valance, hand lettered
  const sw2 = Math.min(w - 16, sp.sign.length * 4.6 + 8);
  const sy = val + 6.5;
  S.line(`M${f(x - sw2 / 2 + 3)} ${f(val + 1)}l0 ${f(sy - val - 1)}M${f(x + sw2 / 2 - 3)} ${f(val + 1)}l0 ${f(sy - val - 1)}`, DP);
  const board = wr(x - sw2 / 2, sy, sw2, 9, r, 0.2);
  S.shape(board, sp.kind === 'fish' || sp.kind === 'flowers' ? 'chalk' : 'paper', 6, SP * 0.8);
  letter(P, x, sy + 4.6, sp.sign, 8, { fill: sp.kind === 'fish' || sp.kind === 'flowers' ? '#F3EBDD' : 'currentColor' });
  S.flush();

  // hanging goods: one path per kind, rewritten per frame
  let hangWash: SVGPathElement | null = null, hangInk: SVGPathElement | null = null, hangLit: SVGPathElement | null = null;
  const glows: SVGCircleElement[] = [];
  if (swingers.length) {
    hangWash = wash(P, '', swingers[0].k === 2 ? 'lantern' : 'breadDk');
    if (swingers[0].k === 2) {
      hangLit = svgEl('path', { fill: '#FFD27A', opacity: 0 }, P.ink);
      swingers.forEach(() => glows.push(svgEl('circle', { r: 18, fill: 'url(#g-lantern)', opacity: 0 }, glowG)));
    }
    hangInk = ink(P, '', DP);
  }
  return {
    draw(clock: number, dt: number, wind: number, lit: number, tChanged: boolean) {
      if (!swingers.length) return;
      const wd: string[] = [], id: string[] = [];
      swingers.forEach((s, i) => {
        const a = s.p.step(wind * 0.55 + wobble(clock * 0.8 + s.ph, 1) * 0.35, dt);
        const deg = a * 57.3;
        const end = hang([s.x, s.y], s.len, deg);
        id.push(`M${f(s.x)} ${f(s.y)}L${f(end[0])} ${f(end[1])}`);
        const c = Math.cos(a), sn = Math.sin(a);
        const T = (lx: number, ly: number) => `${f(end[0] + lx * c + ly * sn)} ${f(end[1] - lx * sn + ly * c)}`;
        if (s.k === 1) { // pretzel: a loop knot
          const d = `M${T(0, 0)}C${T(-6, 1)} ${T(-6, 8)} ${T(-1, 7)}C${T(2, 6)} ${T(-3, 1)} ${T(0, 1.5)}C${T(3, 1)} ${T(-2, 6)} ${T(1, 7)}C${T(6, 8)} ${T(6, 1)} ${T(0, 0)}Z`;
          wd.push(d); id.push(d);
        } else { // paper lantern
          const d = `M${T(-2.5, 1.2)}C${T(-6.5, 2)} ${T(-6.5, 10)} ${T(-2.5, 10.8)}L${T(2.5, 10.8)}C${T(6.5, 10)} ${T(6.5, 2)} ${T(2.5, 1.2)}Z`;
          wd.push(d); id.push(d, `M${T(-2.6, 0)}L${T(2.6, 0)}L${T(2.6, 1.2)}L${T(-2.6, 1.2)}Z M${T(-5.4, 4)}Q${T(0, 5)} ${T(5.4, 4)}M${T(-5.4, 7.6)}Q${T(0, 8.6)} ${T(5.4, 7.6)}`);
          const g = glows[i];
          if (g) { const cc = hang([s.x, s.y], s.len + 6, deg); g.setAttribute('cx', f(cc[0])); g.setAttribute('cy', f(cc[1])); }
        }
      });
      hangWash!.setAttribute('d', wd.join(''));
      hangInk!.setAttribute('d', id.join(''));
      if (hangLit) {
        hangLit.setAttribute('d', wd.join(''));
        if (tChanged) { hangLit.setAttribute('opacity', f(lit * 0.95)); glows.forEach((g) => g.setAttribute('opacity', f(lit * 0.9))); }
      }
    },
  };
}

// ------------------------------------------------------------------ strings across the street
export interface Anchor { x: number; y: number }

interface StringPart {
  draw(clock: number, dt: number, wind: number, L: Look, tChanged: boolean): void;
}

const FLAG_COLS = ['roof', 'awning', 'shutter', 'canvas', 'teal', 'rose'];

/** Bunting: a catenary between two anchors with triangle flags on pendulums. 1 string path + 1 path per colour + 1 outline path. */
export function bunting(root: Element, a: Anchor, b: Anchor, sag: number, seed: number, mobile: boolean, palette = FLAG_COLS): StringPart {
  const r = rng(seed);
  const P = plane(root, mobile ? 'wash-lite' : 'wash');
  const cat = (u: number) => [a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u + sag * 4 * u * (1 - u)] as [number, number];
  const pts: Array<[number, number]> = [];
  for (let k = 0; k <= 24; k++) pts.push(cat(k / 24));
  ink(P, smoothPath(pts), DP * 1.1);
  const span = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.max(3, Math.floor(span / 10.5));
  const flags = Array.from({ length: n }, (_, i) => {
    const u = (i + 0.5) / n;
    const p0 = cat(u - 0.32 / n), p1 = cat(u + 0.32 / n);
    return { u, p0, p1, c: palette[i % palette.length], pen: pendulum(14 + r(-2, 2), 1.4), ph: r(0, 6), len: 9 + r(-0.6, 0.6) };
  });
  const cols = [...new Set(flags.map((fl) => fl.c))];
  const washes = new Map(cols.map((c) => [c, wash(P, '', c)]));
  const outline = ink(P, '', DP);
  return {
    draw(clock, dt, wind) {
      const by: Record<string, string[]> = {};
      const ol: string[] = [];
      for (const fl of flags) {
        // a flag catches the wind more near the middle of the string (where it is free to move)
        const free = 0.6 + 0.4 * Math.sin(Math.PI * fl.u);
        const a2 = fl.pen.step((wind * 0.9 + wobble(clock * 1.1 + fl.ph, 1.3) * 0.7) * free, dt);
        const mx = (fl.p0[0] + fl.p1[0]) / 2, my = (fl.p0[1] + fl.p1[1]) / 2;
        const tip = hang([mx, my], fl.len, a2 * 57.3);
        // the cloth bends: tip lags a little behind the swing
        const cx = (mx + tip[0]) / 2 - Math.sin(a2) * 1.2, cy = (my + tip[1]) / 2;
        const d = `M${f(fl.p0[0])} ${f(fl.p0[1])}L${f(fl.p1[0])} ${f(fl.p1[1])}Q${f(cx + 2)} ${f(cy)} ${f(tip[0])} ${f(tip[1])}Q${f(cx - 2)} ${f(cy)} ${f(fl.p0[0])} ${f(fl.p0[1])}Z`;
        (by[fl.c] ??= []).push(d);
        ol.push(d);
      }
      for (const [c, n] of washes) n.setAttribute('d', (by[c] ?? []).join(''));
      outline.setAttribute('d', ol.join(''));
    },
  };
}

/** A string of round paper lanterns; each hangs on a short cord on its own pendulum and glows at dusk. */
export function lanternString(root: Element, glowG: Element, a: Anchor, b: Anchor, sag: number, seed: number, mobile: boolean, depth: number, scale = 1): StringPart {
  const r = rng(seed);
  const P = plane(root, mobile ? 'wash-lite' : 'wash');
  const cat = (u: number) => [a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u + sag * 4 * u * (1 - u)] as [number, number];
  const pts: Array<[number, number]> = [];
  for (let k = 0; k <= 24; k++) pts.push(cat(k / 24));
  ink(P, smoothPath(pts), DP * 1.1 * Math.max(1, scale * 0.8));
  const span = Math.abs(b.x - a.x);
  const n = Math.max(2, Math.floor(span / (26 * scale)));
  const cols = ['lantern', 'lantern', 'roof', 'lantern', 'rose', 'canvas'];
  const ls = Array.from({ length: n }, (_, i) => {
    const u = (i + 0.5) / n;
    return { u, at: cat(u), cord: (3 + r(0, 4)) * scale, rx: (4.6 + r(-0.6, 0.8)) * scale, ry: (5.6 + r(-0.6, 0.8)) * scale, c: cols[(i + seed) % cols.length], pen: pendulum(9 + r(-1.5, 1.5), 1.0), ph: r(0, 6), thr: r(0.05, 0.5), glow: svgEl('circle', { r: f(24 * scale), fill: 'url(#g-lantern)', opacity: 0 }, glowG) };
  });
  const cset = [...new Set(ls.map((l) => l.c))];
  const washes = new Map(cset.map((c) => [c, wash(P, '', c)]));
  const litP = svgEl('path', { fill: '#FFD98A', opacity: 0 }, P.ink);
  const outline = ink(P, '', DP * Math.max(1, scale * 0.85));
  const caps = svgEl('path', { fill: 'currentColor' }, P.ink);
  let lit = 0;
  return {
    draw(clock, dt, wind, L, tChanged) {
      if (tChanged) {
        lit = smooth(0.0, 0.5, L.dn.lamp);
        litP.setAttribute('opacity', f(lit * 0.92));
      }
      const by: Record<string, string[]> = {};
      const all: string[] = [], ol: string[] = [], cp: string[] = [];
      for (const l of ls) {
        const free = 0.55 + 0.45 * Math.sin(Math.PI * l.u);
        const a = l.pen.step((wind * 0.6 + wobble(clock * 0.7 + l.ph, 1) * 0.4) * free, dt);
        const c = Math.cos(a), s = Math.sin(a);
        const top = hang(l.at, l.cord, a * 57.3);
        const cy = l.ry;
        const T = (lx: number, ly: number) => `${f(top[0] + lx * c + ly * s)} ${f(top[1] - lx * s + ly * c)}`;
        const k = 0.552;
        const body = `M${T(0, 1)}C${T(l.rx * k, 1)} ${T(l.rx, cy - l.ry * k)} ${T(l.rx, cy + 1)}C${T(l.rx, cy + 1 + l.ry * k)} ${T(l.rx * k, cy * 2 + 1)} ${T(0, cy * 2 + 1)}C${T(-l.rx * k, cy * 2 + 1)} ${T(-l.rx, cy + 1 + l.ry * k)} ${T(-l.rx, cy + 1)}C${T(-l.rx, cy - l.ry * k)} ${T(-l.rx * k, 1)} ${T(0, 1)}Z`;
        (by[l.c] ??= []).push(body);
        all.push(body);
        ol.push(`M${f(l.at[0])} ${f(l.at[1])}L${f(top[0])} ${f(top[1])}`, body,
          `M${T(-l.rx * 0.92, cy - l.ry * 0.35)}Q${T(0, cy - l.ry * 0.2)} ${T(l.rx * 0.92, cy - l.ry * 0.35)}M${T(-l.rx * 0.92, cy + 2 + l.ry * 0.35)}Q${T(0, cy + 2 + l.ry * 0.5)} ${T(l.rx * 0.92, cy + 2 + l.ry * 0.35)}`);
        const cw = l.rx * 0.45;
        cp.push(`M${T(-cw, -0.6)}L${T(cw, -0.6)}L${T(cw, 1.4)}L${T(-cw, 1.4)}Z`, `M${T(-cw, cy * 2)}L${T(cw, cy * 2)}L${T(cw, cy * 2 + 2)}L${T(-cw, cy * 2 + 2)}Z`);
        const g = hang(l.at, l.cord + cy + 1, a * 57.3);
        l.glow.setAttribute('cx', f(g[0])); l.glow.setAttribute('cy', f(g[1]));
        if (tChanged) l.glow.setAttribute('opacity', f(smooth(l.thr * 0.6, l.thr * 0.6 + 0.4, L.dn.lamp) * 0.95));
      }
      for (const [c, n] of washes) n.setAttribute('d', (by[c] ?? []).join(''));
      litP.setAttribute('d', all.join(''));
      outline.setAttribute('d', ol.join(''));
      caps.setAttribute('d', cp.join(''));
    },
  };
}

// ------------------------------------------------------------------ the market
export const STALLS: StallSpec[] = [
  { kind: 'fruit', x: -66, w: 74, awn: ['awning', 'canvas'], sign: 'Fruit', seed: 31 },
  { kind: 'flowers', x: 236, w: 64, awn: ['roof', 'canvas'], sign: 'Fleurs', seed: 32 },
  { kind: 'bread', x: 470, w: 78, awn: ['awning', 'roof'], sign: 'Bread', seed: 33 },
  { kind: 'lanterns', x: 742, w: 70, awn: ['roof', 'canvas'], sign: 'Lanterns', seed: 34 },
  { kind: 'fish', x: 968, w: 60, awn: ['shutter', 'canvas'], sign: 'Fish', seed: 35 },
];

export interface Market { draw(P: { look: Look; clock: number; dt: number; wind: number; tChanged: boolean }): void }

/**
 * Stalls (in front of the houses, on the back lane) and the strings slung between houses.
 * `anchors` are pairs of facade points (from town.ts) for bunting / lantern strings.
 */
export function buildMarket(root: Element, glowG: Element, strings: Array<{ a: Anchor; b: Anchor; sag: number; kind: 'flags' | 'lanterns' }>, mobile: boolean, only?: StallKind[]): Market {
  const stalls = STALLS.filter((s) => !only || only.includes(s.kind)).map((s) => stall(root, s, mobile, glowG));
  const parts: StringPart[] = strings.map((s, i) => s.kind === 'flags'
    ? bunting(root, s.a, s.b, s.sag, 70 + i, mobile)
    : lanternString(root, glowG, s.a, s.b, s.sag, 90 + i, mobile, 1));
  let lit = 0;
  return {
    draw({ look: L, clock, dt, wind, tChanged }) {
      if (tChanged) lit = smooth(0.0, 0.45, L.dn.lamp);
      stalls.forEach((s) => s.draw(clock, dt, wind, lit, tChanged));
      parts.forEach((p) => p.draw(clock, dt, wind, L, tChanged));
    },
  };
}

// unused-import guards for helpers other modules re-export
export { wl, grade, COLOURS, mix, rgb };
