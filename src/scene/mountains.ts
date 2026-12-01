// mountains.ts — the ranges behind the lake, paler and bluer with distance.
//   far range (d 0.10)  a soft violet-blue silhouette, ink faint
//   main range (d 0.17) mountain blue, one big snowy peak, ridge lines and hatching on the shade side
//   foothills (d 0.25)  rolling green hills with little pines and round trees, meeting the far shore
// Everything is static: built once, coloured per frame by the layer's CSS variables.
import type { Stack } from './layers.ts';
import type { Look } from '../style/palette.ts';
import { smooth } from '../lib/motion.ts';
import { DEPTH, HORIZON_Y as H } from './world.ts';
import { plane, wash, solidWash, ink, wl, wp, rng, smoothPath, svgEl, type Rnd } from '../style/draw.ts';

type V = [number, number];

/** Ridge line through key peaks with midpoint displacement between them. */
function ridge(keys: V[], r: Rnd, rough: number, step = 10): V[] {
  const out: V[] = [];
  for (let i = 0; i < keys.length - 1; i++) {
    const seg: V[] = [keys[i], keys[i + 1]];
    let pts = seg;
    let amp = rough * Math.abs(keys[i + 1][0] - keys[i][0]) / 120;
    while (pts.length < Math.abs(keys[i + 1][0] - keys[i][0]) / step) {
      const next: V[] = [pts[0]];
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k], b = pts[k + 1];
        next.push([(a[0] + b[0]) / 2 + r(-1, 1) * amp * 0.15, (a[1] + b[1]) / 2 + r(-1, 1) * amp], b);
      }
      pts = next; amp *= 0.55;
    }
    out.push(...pts.slice(0, -1));
  }
  out.push(keys[keys.length - 1]);
  return out;
}

export interface Mountains {
  peak: V;
  /** Per-t touches (call when story t changes): sunlit glazes fade at night, hatching softens. */
  draw(L: Look): void;
}

export function buildMountains(stack: Stack, mobile: boolean): Mountains {
  const sunlit: SVGPathElement[] = [];
  let hatch: SVGPathElement | null = null;
  let farInk: SVGPathElement | null = null;
  // ---------------------------------------------------------------- far range
  {
    const L = stack.svg('farRange', DEPTH.farRange, { haze: 0.05 });
    const r = rng(101);
    const p = plane(L.root, 'wash-far', null);
    const keys: V[] = [[1200, H - 20], [1500, H - 110], [1700, H - 80], [1900, H - 125], [2150, H - 90], [2380, H - 140], [2560, H - 100], [2700, H - 120], [2900, H - 150], [3100, H - 95], [3350, H - 130], [3600, H - 85], [3900, H - 110], [4100, H - 20]];
    const top = ridge(keys, r, 14);
    solidWash(p, smoothPath([...top, [4100, H + 900], [1200, H + 900]], true, 0.3), 'mountainLt');
    farInk = ink(p, smoothPath(top, false, 0.3), 0.5, 0.4);
  }

  // ---------------------------------------------------------------- main range with the snowy peak
  const peak: V = [2790, H - 178];
  {
    const L = stack.svg('range', DEPTH.range);
    const r = rng(202);
    const p = plane(L.root, 'wash-far', 'ink');
    const keys: V[] = [[1100, H + 10], [1400, H - 70], [1600, H - 40], [1800, H - 92], [2000, H - 58], [2200, H - 104], [2400, H - 66], [peak[0] - 150, H - 112], peak, [peak[0] + 130, H - 118], [3060, H - 70], [3250, H - 106], [3460, H - 52], [3700, H - 88], [3950, H - 40], [4200, H + 10]];
    const top = ridge(keys, r, 12, 6);
    const body = smoothPath([...top, [4200, H + 900], [1100, H + 900]], true, 0.25);
    solidWash(p, body, 'mountain');
    // shade sides: darker wash on the right flank of each big peak (light from the setting sun on the left)
    keys.forEach(([x, y], i) => {
      if (y > H - 50 || i === 0 || i === keys.length - 1) return;
      const h = H + 20 - y;
      wash(p, wp([[x, y + 1], [x + h * 0.8, y + h * 0.85], [x + h * 0.35, H + 30], [x + h * 0.02, y + h * 0.55]], r, 2), 'mountainDk', 0.5);
    });
    // sunlit flanks: the low sun from the left warms the left-facing slopes
    keys.forEach(([x, y], i) => {
      if (y > H - 50 || i === 0 || i === keys.length - 1) return;
      const h = H + 10 - y;
      sunlit.push(svgEl('path', { d: wp([[x - 1, y + 2], [x - h * 0.15, y + h * 0.6], [x - h * 0.75, H + 10], [x - h * 0.55, y + h * 0.7]], r, 2), class: 'sunlit', style: 'fill:var(--c-orange)', opacity: 0.16 }, p.wash));
    });
    // the one snowy peak: the cap follows the ridge near the summit; its lower edge drips down the gullies
    const capTop = top.filter(([x]) => x > peak[0] - 70 && x < peak[0] + 64);
    const yTop = (x: number) => capTop.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a))[1];
    const capEdge: V[] = [];
    const n = 10;
    for (let i = n; i >= 0; i--) {
      const x = peak[0] - 70 + (134 * i) / n;
      const drip = [8, 16, 6, 12, 19, 8, 14, 5, 11, 15, 7][i] + r(-2, 2);
      capEdge.push([x + r(-3, 3), Math.max(yTop(x) + 4, peak[1] + 22 + Math.abs(x - peak[0]) * 0.18 + drip - 10)]);
    }
    const cap = smoothPath([...capTop, ...capEdge], true, 0.45);
    wash(p, cap, 'snow');
    ink(p, smoothPath(capEdge, false, 0.45), 0.45, 0.6);
    // a thin dusting on the near shoulders
    [[peak[0] - 150, H - 112], [peak[0] + 130, H - 118]].forEach(([x, y]) => {
      const t2 = top.filter(([xx]) => xx > x - 22 && xx < x + 22);
      if (t2.length > 2) wash(p, smoothPath([...t2, [x + 16, y + 12], [x + 4, y + 9], [x - 6, y + 15], [x - 18, y + 10]], true, 0.2), 'snow', 0.8);
    });
    ink(p, smoothPath(top, false, 0.25), 0.7);
    // ridge lines falling from the peaks, and hatching on the shade sides
    const lines: string[] = [];
    keys.forEach(([x, y], i) => {
      if (y > H - 50 || i === 0) return;
      const h = H - y;
      lines.push(wl([[x, y + 2], [x + h * 0.08, y + h * 0.3], [x + h * 0.02, y + h * 0.62], [x + h * 0.12, y + h * 0.95]], r, 1.5, 18));
      for (let k = 0; k < 5; k++) {
        const hx = x + h * 0.12 + k * h * 0.07 + r(-1, 1), hy = y + h * 0.28 + k * h * 0.12 + r(-3, 3);
        lines.push(`M${hx.toFixed(1)} ${hy.toFixed(1)} l${r(3, 5).toFixed(1)} ${r(5, 8).toFixed(1)}`);
      }
    });
    hatch = ink(p, lines.join(' '), 0.42, 0.75);
  }

  // ---------------------------------------------------------------- foothills with trees
  {
    const L = stack.svg('hills', DEPTH.hills);
    const r = rng(303);
    const back = plane(L.root, 'wash-far', 'ink');
    const front = plane(L.root, mobile ? 'wash-lite' : 'wash', 'ink');
    const hill = (y0: number, amp: number, x0: number, x1: number, seed: number): V[] => {
      const rr = rng(seed), pts: V[] = [];
      for (let x = x0; x <= x1; x += 40) pts.push([x, y0 - amp * (0.5 + 0.5 * Math.sin(x * 0.006 + seed)) - rr(0, amp * 0.35)]);
      return pts;
    };
    const h1 = hill(H - 2, 30, 1000, 4200, 3), h2 = hill(H + 4, 15, 1000, 4200, 9);
    solidWash(back, smoothPath([...h1, [4200, H + 120], [1000, H + 120]], true, 0.4), 'foliageDk');
    ink(back, smoothPath(h1, false, 0.4), 0.55, 0.8);
    solidWash(front, smoothPath([...h2, [4200, H + 120], [1000, H + 120]], true, 0.4), 'foliage');
    ink(front, smoothPath(h2, false, 0.4), 0.55, 0.8);
    // trees: pines on the back hill, round trees on the front one
    const yAt = (pts: V[], x: number) => { for (let i = 0; i < pts.length - 1; i++) if (x >= pts[i][0] && x <= pts[i + 1][0]) { const u = (x - pts[i][0]) / (pts[i + 1][0] - pts[i][0]); return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * u; } return pts[0][1]; };
    const pines: string[] = [], pineInk: string[] = [];
    for (let x = 1040; x < 4150; x += r(10, 26)) {
      if (r() < 0.3) continue;
      const y = yAt(h1, x) + r(2, 10), h = r(9, 15), w = h * 0.36;
      const d = wp([[x, y - h], [x + w * 0.6, y - h * 0.45], [x + w, y], [x - w, y], [x - w * 0.6, y - h * 0.45]], r, 0.6);
      pines.push(d);
      pineInk.push(`M${(x - w).toFixed(1)} ${y.toFixed(1)} L${x.toFixed(1)} ${(y - h).toFixed(1)} L${(x + w).toFixed(1)} ${y.toFixed(1)} M${x.toFixed(1)} ${(y - h * 0.55).toFixed(1)} l${(-w * 0.45).toFixed(1)} ${(h * 0.2).toFixed(1)} M${x.toFixed(1)} ${(y - h * 0.3).toFixed(1)} l${(w * 0.5).toFixed(1)} ${(h * 0.2).toFixed(1)}`);
    }
    wash(back, pines.join(' '), 'foliageDk');
    svgEl('path', { d: pines.join(' '), style: 'fill:var(--c-mountainDk)', opacity: 0.35 }, back.wash);
    ink(back, pineInk.join(' '), 0.45, 0.85);
    const rounds: string[] = [];
    for (let x = 1060; x < 4120; x += r(18, 46)) {
      if (r() < 0.35) continue;
      const y = yAt(h2, x) + r(2, 6), rad = r(3.5, 6);
      rounds.push(wp([[x - rad, y], [x - rad * 1.1, y - rad], [x - rad * 0.4, y - rad * 1.8], [x + rad * 0.5, y - rad * 1.7], [x + rad * 1.1, y - rad * 0.9], [x + rad, y]], r, 0.8));
    }
    wash(front, rounds.join(' '), 'foliageDk', 0.9);
    ink(front, rounds.join(' '), 0.45, 0.8);
  }
  return {
    peak,
    draw(L) {
      const t = L.t;
      // the warm glaze is light from the low sun: faint at noon, full at golden hour/dusk, gone at night
      const glaze = 0.16 * (0.45 + 0.55 * smooth(0.4, 0.56, t)) * (1 - smooth(0.64, 0.7, t));
      sunlit.forEach((n) => { n.setAttribute('opacity', glaze.toFixed(3)); n.style.display = glaze < 0.002 ? 'none' : ''; });
      // pale night ink would make the hatching read as rain: keep the ridge lines, soften the strokes
      const night = smooth(0.64, 0.74, t);
      hatch?.setAttribute('opacity', (0.75 - 0.4 * night).toFixed(3));
      // the far range's crest stays legible against the night sky
      farInk?.setAttribute('opacity', (0.4 + 0.2 * night).toFixed(3));
    },
  };
}
