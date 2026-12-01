// sky.ts — everything above the mountains.
//
//   createSkyCanvas  (canvas, d 0)   the sky wash: a gradient (top → horizon) laid like a watercolour
//                                    sky, blooms baked once into a texture, a warm glow low on the
//                                    horizon at dusk, a deeper zenith when the camera tilts up, and the
//                                    stars (fade in from t≈0.67, twinkle) + an occasional shooting star.
//   buildSkyLayer    (svg, d 0.04)   sun (high by day, sets behind the range at ≈0.64), the moon (pale
//                                    crescent with a soft glow at night), far scalloped cumulus + streaks
//                    (svg, d 0.12)   higher clouds that slide into view as the camera tilts up
//   buildBalloons    (svg ×3, d 0.14/0.2/0.27)  striped hot-air balloons that rise from behind the far
//                                    shore at nightfall and drift through the lanternfall sky
//   buildBirds       (svg, d 0.5)    a small flock of gulls wheeling over the camera's patch of sky by
//                                    day; click to scatter, they regroup; they head home at dusk
//
// Cloud colour follows the time: white-blue by day, peach with rose undersides at dusk (the approved
// t=0.62 look is exactly the graded cream/rose), dark blue-grey with pale ink rims at night.
import type { CanvasLayer, Stack, Camera, View, SvgLayer } from './layers.ts';
import type { Look } from '../style/palette.ts';
import { rgb, mix, grade, toRGB, COLOURS, type RGB } from '../style/palette.ts';
import { seeded, smooth, clamp, lerp, spring, type Spring } from '../lib/motion.ts';
import { plane, wash, ink, rng, smoothPath, svgEl, type Plane } from '../style/draw.ts';
import { DEPTH, REF, HORIZON_Y } from './world.ts';
import { f } from '../lib/ink.ts';

export { HORIZON_Y };

const ease = (x: number) => smooth(0, 1, x);

function bloomTexture(size = 512): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d')!;
  const r = seeded(31);
  x.fillStyle = 'rgb(128,128,128)';
  x.fillRect(0, 0, size, size);
  // soft blooms: lighter and darker patches, like a wash laid wet and left to dry unevenly
  for (let i = 0; i < 140; i++) {
    const cx = r(0, size), cy = r(0, size), rad = r(20, 120), v = r() < 0.5 ? 255 : 0, a = r(0.02, 0.07);
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      const g = x.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, rad);
      g.addColorStop(0, `rgba(${v},${v},${v},${a})`);
      g.addColorStop(1, `rgba(${v},${v},${v},0)`);
      x.fillStyle = g;
      x.fillRect(cx + ox - rad, cy + oy - rad, rad * 2, rad * 2);
    }
  }
  // dried-edge tide lines: faint darker rings
  x.lineWidth = 1.2;
  for (let i = 0; i < 26; i++) {
    const cx = r(0, size), cy = r(0, size), rad = r(30, 110);
    x.strokeStyle = `rgba(0,0,0,${r(0.015, 0.04)})`;
    x.beginPath();
    for (let k = 0; k <= 40; k++) {
      const a = (k / 40) * Math.PI * 2, rr = rad * (1 + 0.12 * Math.sin(a * 3 + i) + 0.06 * Math.sin(a * 7));
      const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr * 0.6;
      k ? x.lineTo(px, py) : x.moveTo(px, py);
    }
    x.stroke();
  }
  return c;
}

/** How dark it is for stars and the moon (0 until t≈0.66, 1 from t≈0.74). */
export const starsOf = (t: number) => smooth(0.665, 0.745, t);

// ------------------------------------------------------------------ stars (on the sky canvas)
const STAR_D = DEPTH.sky; // stars sit at the sky layer's depth: they barely move as the camera pans
interface Star { x: number; y: number; r: number; ph: number; sp: number; big: boolean; warm: number }
function makeStars(n: number): Star[] {
  const r = seeded(77);
  return Array.from({ length: n }, () => {
    const big = r() < 0.06;
    return { x: r(1750, 3450), y: r(-420, 520), r: big ? r(1.2, 1.7) : r() < 0.6 ? r(0.5, 0.85) : r(0.85, 1.25), ph: r(0, 6.3), sp: r(0.6, 2.2), big, warm: r() };
  });
}

export interface Sky { draw(cam: Camera, L: Look, clock: number): void; horizonPx(cam: Camera): number }

export function createSkyCanvas(stack: Stack, layer: CanvasLayer, horizonDepth: number): Sky {
  const tex = bloomTexture();
  let pattern: CanvasPattern | null = null;
  const stars = makeStars(stack.size.mobile ? 200 : 460);
  const horizonPx = (cam: Camera) => {
    const v = stack.viewAt(horizonDepth, cam);
    return ((HORIZON_Y - v.y) / v.h) * stack.size.h;
  };
  return {
    horizonPx,
    draw(cam, L, clock) {
      const { ctx, dpr } = layer;
      const W = layer.el.width, H = layer.el.height;
      const hz = horizonPx(cam) * dpr;
      const span = H * 0.95;
      const g = ctx.createLinearGradient(0, hz - span, 0, hz);
      const top: RGB = L.top, bot: RGB = L.horizon;
      const top0 = mix(top, [12, 14, 34], 0.15 * L.dn.night);
      g.addColorStop(0, rgb(top0));
      g.addColorStop(0.35, rgb(mix(top, bot, 0.1)));
      g.addColorStop(0.75, rgb(mix(top, bot, 0.55)));
      g.addColorStop(1, rgb(bot));
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      // tilted up: above the gradient the sky keeps deepening toward the zenith
      const z0 = hz - span;
      if (z0 > 0) {
        const zen = mix(top0, L.dn.night > 0.3 ? [10, 12, 30] : [58, 120, 190], 0.45);
        const zg = ctx.createLinearGradient(0, z0 - span * 1.2, 0, z0);
        zg.addColorStop(0, rgb(zen));
        zg.addColorStop(1, rgb(top0));
        ctx.fillStyle = zg;
        ctx.fillRect(0, 0, W, Math.ceil(z0) + 1);
      }
      // warm glow low on the horizon (golden hour → dusk)
      const warm = Math.max(0, Math.min(1, 1 - Math.abs(L.t - 0.6) / 0.09));
      if (warm > 0) {
        const rg = ctx.createRadialGradient(W * 0.5, hz, 0, W * 0.5, hz, W * 0.7);
        rg.addColorStop(0, `rgba(255,196,120,${0.45 * warm})`);
        rg.addColorStop(1, 'rgba(255,196,120,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, W, H);
      }
      // watercolour blooms, overlaid (soft-light keeps the hue, varies the density)
      if (!pattern) pattern = ctx.createPattern(tex, 'repeat');
      if (pattern) {
        const s = Math.max(1.6, (W / 512) * 0.9);
        pattern.setTransform(new DOMMatrix([s, 0, 0, s, -cam.x * 0.02 * dpr, -cam.y * 0.04 * dpr]));
        ctx.globalCompositeOperation = 'soft-light';
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, W, H);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      }
      // stars: fade in after sunset, thin out toward the glowing horizon, twinkle on the clock
      const night = starsOf(L.t);
      if (night > 0.01) {
        const v = stack.viewAt(STAR_D, cam);
        const kx = W / v.w, ky = H / v.h;
        const px = Math.max(1, dpr * Math.min(1.25, Math.sqrt(W / dpr / 1200)));
        for (const s of stars) {
          const sx = (s.x - v.x) * kx, sy = (s.y - v.y) * ky;
          if (sx < -4 || sx > W + 4 || sy < -4 || sy > hz) continue;
          const low = clamp((hz - sy) / (H * 0.35), 0, 1);
          const tw = 0.72 + 0.28 * Math.sin(clock * s.sp + s.ph) * Math.sin(clock * s.sp * 0.37 + s.ph * 2) + 0.12 * Math.sin(clock * s.sp * 2.3 + s.ph);
          const a = night * low * tw;
          if (a < 0.02) continue;
          const rr = s.r * px;
          ctx.globalAlpha = a;
          ctx.fillStyle = s.warm < 0.3 ? '#FFE9C4' : s.warm > 0.8 ? '#DCE6FF' : '#F7F1DE';
          ctx.beginPath(); ctx.arc(sx, sy, rr, 0, Math.PI * 2); ctx.fill();
          if (s.big) {
            // a small four-point sparkle on the brightest
            const L2 = rr * (3 + 1.6 * tw);
            ctx.globalAlpha = a * 0.55;
            ctx.strokeStyle = '#F7F1DE'; ctx.lineWidth = Math.max(0.6, px * 0.45);
            ctx.beginPath(); ctx.moveTo(sx - L2, sy); ctx.lineTo(sx + L2, sy); ctx.moveTo(sx, sy - L2); ctx.lineTo(sx, sy + L2); ctx.stroke();
          }
        }
        // now and then a shooting star (deterministic from the clock)
        const P = 11, k = Math.floor(clock / P), u = (clock - k * P) / 0.9;
        if (night > 0.6 && u < 1) {
          const r = seeded(1000 + k);
          const x0 = r(0.15, 0.85) * W, y0 = r(0.05, 0.3) * H, dir = r() < 0.5 ? -1 : 1, len = W * r(0.08, 0.14);
          if (y0 < hz - H * 0.15) {
            const hx = x0 + dir * len * u, hy = y0 + len * 0.45 * u;
            const tl = len * 0.45 * (1 - u * 0.6);
            const lg = ctx.createLinearGradient(hx, hy, hx - dir * tl, hy - tl * 0.45);
            lg.addColorStop(0, 'rgba(255,246,220,0.95)'); lg.addColorStop(1, 'rgba(255,246,220,0)');
            ctx.globalAlpha = night * Math.sin(Math.PI * u);
            ctx.strokeStyle = lg; ctx.lineWidth = 1.2 * px; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx - dir * tl, hy - tl * 0.45); ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;
      }
    },
  };
}

// ------------------------------------------------------------------ clouds
/** A soft cumulus: a flat base and a scalloped dome of round puffs (arcs bulging outward). */
function cloudPath(cx: number, cy: number, w: number, h: number, seed: number): { body: string; base: string; lobes: string } {
  const r = rng(seed);
  const n = 7 + Math.floor(r(0, 3));
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const env = Math.pow(Math.sin(Math.PI * (0.06 + 0.88 * u)), 0.7) * (1 - 0.25 * Math.abs(u - 0.42));
    pts.push([cx - w / 2 + w * u + r(-3, 3), cy - h * env * r(0.82, 1.08)]);
  }
  pts[0][1] = cy - h * 0.12; pts[n][1] = cy - h * 0.1;
  let body = `M${f(cx - w / 2 - 4)} ${f(cy)} Q${f(cx - w / 2 - 6)} ${f(cy - h * 0.1)} ${f(pts[0][0])} ${f(pts[0][1])}`;
  const lobes: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const rad = len * r(0.52, 0.7);
    body += ` A${f(rad)} ${f(rad)} 0 0 1 ${f(b[0])} ${f(b[1])}`;
    if (i > 0 && i < n - 1 && r() < 0.6) lobes.push(`M${f(a[0] + 2)} ${f(a[1] + 6)} q${f(len * 0.25)} ${f(-4)} ${f(len * 0.5)} ${f(-2)}`);
  }
  body += ` Q${f(cx + w / 2 + 6)} ${f(cy - h * 0.08)} ${f(cx + w / 2 + 3)} ${f(cy)} Q${f(cx)} ${f(cy + 3)} ${f(cx - w / 2 - 4)} ${f(cy)}Z`;
  const base = `M${f(cx - w / 2 + 6)} ${f(cy + 0.6)} q${f(w * 0.25)} 2 ${f(w * 0.5)} 0.8 q${f(w * 0.2)} -1.5 ${f(w * 0.42)} 0.2`;
  return { body, base, lobes: lobes.join(' ') };
}

/** A long thin streak (stratus / cirrus band): a lens with a wavy top, ink only along the base. */
function streakPath(cx: number, cy: number, w: number, h: number, seed: number): { body: string; inkD: string } {
  const r = rng(seed);
  const top: Array<[number, number]> = [], bot: Array<[number, number]> = [];
  const n = 14;
  for (let i = 0; i <= n; i++) {
    const u = i / n, x = cx - w / 2 + w * u;
    const env = Math.pow(Math.sin(Math.PI * u), 0.75);
    top.push([x, cy - h * env * (0.75 + 0.35 * Math.abs(Math.sin(u * 9 + seed))) + r(-0.4, 0.4)]);
    bot.push([x, cy + h * 0.18 * env]);
  }
  const body = smoothPath([...top, ...bot.reverse().slice(1, -1)], true, 0.5);
  const b = bot.reverse();
  const inkD = smoothPath(b.slice(1, n - 1), false, 0.5) + ' ' + smoothPath(top.slice(Math.floor(n * 0.3), Math.floor(n * 0.55)).map(([x, y]) => [x, y + 0.6]), false, 0.5);
  return { body, inkD };
}

type When = 'all' | 'day' | 'night';
interface CloudSpec { x: number; y: number; w: number; h: number; seed: number; drift: number; when: When; streak?: boolean; m?: boolean }
interface Cloud extends CloudSpec { g: SVGGElement; top: SVGPathElement; under: SVGPathElement | null; solid: SVGPathElement | null; inks: SVGPathElement[]; span: [number, number]; depth: number }

// d 0.04: the two approved dusk clouds (first two, unchanged), plus day cumulus/streaks that dissolve
// toward evening and a night streak that drifts in as it gets dark
const FAR_CLOUDS: CloudSpec[] = [
  { x: 2380, y: 300, w: 150, h: 46, seed: 11, drift: 1.6, when: 'all', m: true },
  { x: 2830, y: 262, w: 210, h: 62, seed: 23, drift: 1.1, when: 'all', m: true },
  { x: 2120, y: 338, w: 124, h: 38, seed: 31, drift: 1.3, when: 'day', m: true },
  { x: 3010, y: 344, w: 132, h: 40, seed: 37, drift: 0.9, when: 'day' },
  { x: 2590, y: 372, w: 290, h: 9, seed: 41, drift: 1.0, when: 'day', streak: true },
  { x: 2235, y: 246, w: 230, h: 7, seed: 43, drift: 1.2, when: 'day', streak: true },
  { x: 2720, y: 342, w: 330, h: 8, seed: 47, drift: 0.8, when: 'night', streak: true, m: true },
];
// d 0.12: higher sky, mostly above the landscape lake frame; slides into view as the camera tilts up
const HIGH_CLOUDS: CloudSpec[] = [
  { x: 2140, y: 150, w: 170, h: 50, seed: 51, drift: 0.8, when: 'all', m: true },
  { x: 3060, y: 180, w: 150, h: 44, seed: 53, drift: 1.0, when: 'all' },
  { x: 2620, y: 110, w: 236, h: 64, seed: 57, drift: 0.7, when: 'all', m: true },
  { x: 2380, y: -40, w: 160, h: 46, seed: 59, drift: 0.9, when: 'all' },
  { x: 2440, y: 20, w: 270, h: 8, seed: 63, drift: 1.1, when: 'all', streak: true, m: true },
  { x: 2760, y: -130, w: 190, h: 54, seed: 67, drift: 0.8, when: 'all' },
  { x: 2260, y: -230, w: 240, h: 9, seed: 69, drift: 1.0, when: 'all', streak: true },
];

/** `opaque`: a crisp body under the wash so a nearer cloud hides the sky (and farther clouds) behind it. */
function buildClouds(L: SvgLayer, specs: CloudSpec[], mobile: boolean, span: [number, number], opaque = false): Cloud[] {
  return specs.filter((c) => !mobile || c.m).map((c) => {
    const p: Plane = plane(L.root, mobile ? 'wash-lite' : 'wash', 'ink');
    if (c.streak) {
      const s = streakPath(c.x, c.y, c.w, c.h, c.seed);
      const solid = opaque ? svgEl('path', { d: s.body }, p.under) : null;
      const top = wash(p, s.body, 'cream', 0.85);
      const i1 = ink(p, s.inkD, 0.4, 0.5);
      return { ...c, g: p.g, top, under: null, solid, inks: [i1], span, depth: L.depth };
    }
    const shape = cloudPath(c.x, c.y, c.w, c.h, c.seed);
    const solid = opaque ? svgEl('path', { d: shape.body }, p.under) : null;
    const top = wash(p, shape.body, 'cream', 0.9);
    const under = wash(p, `M${f(c.x - c.w / 2)} ${f(c.y)} Q${f(c.x)} ${f(c.y - c.h * 0.42)} ${f(c.x + c.w / 2)} ${f(c.y)} Q${f(c.x)} ${f(c.y + 6)} ${f(c.x - c.w / 2)} ${f(c.y)}Z`, 'rose', 0.55);
    const i1 = ink(p, shape.body, 0.45, 0.55);
    const i2 = ink(p, shape.lobes, 0.38, 0.45);
    return { ...c, g: p.g, top, under, solid, inks: [i1, i2], span, depth: L.depth };
  });
}

const NIGHT_TOP: RGB = [74, 82, 124], NIGHT_UNDER: RGB = [44, 49, 86];
function colourClouds(clouds: Cloud[], Lk: Look, haze: number) {
  const t = Lk.t;
  const dayK = 1 - smooth(0.44, 0.56, t), nightK = smooth(0.635, 0.72, t);
  const byDepth = new Map<number, { top: string; under: string }>();
  for (const c of clouds) {
    let col = byDepth.get(c.depth);
    if (!col) {
      // dusk: exactly the layer's graded cream / rose (the approved look)
      const duskTop = grade(COLOURS.cream, Lk, c.depth, haze), duskUnder = grade(COLOURS.rose, Lk, c.depth, haze);
      const dayTop = mix(grade(COLOURS.white, Lk, c.depth, haze), [255, 255, 255], 0.4);
      const dayUnder = mix(grade(COLOURS.shade, Lk, c.depth, haze), [176, 190, 214], 0.3);
      const top = mix(mix(duskTop, dayTop, dayK), NIGHT_TOP, nightK);
      const under = mix(mix(duskUnder, dayUnder, dayK), NIGHT_UNDER, nightK);
      col = { top: rgb(top), under: rgb(under) };
      byDepth.set(c.depth, col);
    }
    c.top.style.fill = col.top;
    if (c.solid) c.solid.style.fill = col.top;
    if (c.under) c.under.style.fill = col.under;
    const vis = c.when === 'day' ? 1 - smooth(0.42, 0.5, t) : c.when === 'night' ? smooth(0.665, 0.72, t) : 1;
    c.g.style.display = vis < 0.01 ? 'none' : '';
    c.g.setAttribute('opacity', f(vis));
    // pale ink rims at night (the ink itself turns pale through the palette)
    c.inks.forEach((n, i) => n.setAttribute('opacity', f((i ? 0.45 : c.streak ? 0.5 : 0.55) + 0.3 * nightK)));
  }
}

function driftClouds(clouds: Cloud[], clock: number) {
  for (const c of clouds) {
    // same drift as the approved look, wrapped around a band wider than any view at this depth
    let dx = Math.sin(clock * 0.02 + c.seed) * 10 + clock * c.drift * 0.4;
    const [x0, x1] = c.span, w = x1 - x0;
    const cx = c.x + dx;
    if (cx > x1) dx -= Math.ceil((cx - x1) / w) * w;
    c.g.setAttribute('transform', `translate(${f(dx)} 0)`);
  }
}

// ------------------------------------------------------------------ sun, moon, cloud layers
export interface SkyLayer { draw(L: Look, clock: number, dt: number): void; scatterBirds?(): void }

/** Sun position on the sky layer (d 0.04) by story t: high in the market sky, sets behind the range at ≈0.64. */
function sunAt(t: number): [number, number] {
  const u = Math.min(1, Math.max(0, (t - 0.3) / 0.36));
  const sxOld = 2420 - 120 * u, syOld = 140 + 330 * u ** 1.4;
  if (t >= 0.5) return [sxOld, syOld];
  // by day it rides high to the right of the near cloud, then slides down to meet the dusk path
  if (t >= 0.42) { const k = smooth(0.42, 0.5, t); return [lerp(2520, 2420 - 120 * (0.2 / 0.36), k), lerp(245, 140 + 330 * (0.2 / 0.36) ** 1.4, k)]; }
  return [lerp(2720, 2520, t / 0.42), 245 - 8 * Math.sin((Math.PI * t) / 0.42)];
}

/** Moon centre on the sky layer (d 0.04) by story t. */
export function moonAt(t: number): [number, number] {
  return [2585 + 30 * smooth(0.66, 1, t), 262 - 34 * smooth(0.66, 1, t)];
}

/** Recover the main-plane camera from a layer's view (layers.ts viewAt, inverted). */
export function camFromView(v: View, d: number): Camera {
  return { x: REF.x + (v.x + v.w / 2 - REF.x) / d, y: REF.y + (v.y + v.h / 2 - REF.y) / d, zoom: 1 + (v.zoom - 1) / d };
}

let birdsRef: Birds | null = null;

export function buildSkyLayer(stack: Stack): SkyLayer {
  const mobile = stack.size.mobile;
  const L = stack.svg('skyObjs', DEPTH.sky, { haze: 0 });
  const defs = svgEl('defs', {}, L.root);
  const mg = svgEl('radialGradient', { id: 'moon-glow' }, defs);
  svgEl('stop', { offset: 0, 'stop-color': '#EDE8FF', 'stop-opacity': 0.5 }, mg);
  svgEl('stop', { offset: 0.3, 'stop-color': '#DCD8F6', 'stop-opacity': 0.18 }, mg);
  svgEl('stop', { offset: 1, 'stop-color': '#DCD8F6', 'stop-opacity': 0 }, mg);

  const sunG = svgEl('g', {}, L.root);
  const sunGlow = svgEl('circle', { r: 120, fill: 'url(#g-warm)', style: 'mix-blend-mode:screen' }, sunG);
  const sun = svgEl('circle', { r: 26, fill: '#FFE3A1', stroke: 'currentColor', 'stroke-width': 0.6, opacity: 0.95 }, sunG);

  // the moon: a pale waxing crescent, ink-outlined, with a soft halo
  const moonG = svgEl('g', { opacity: 0 }, L.root);
  svgEl('circle', { r: 70, fill: 'url(#moon-glow)', style: 'mix-blend-mode:screen' }, moonG);
  const mr = 13, mrnd = rng(88);
  const moonD = `M0 ${-mr} A${mr} ${mr} 0 1 1 0 ${mr} A${f(mr * 0.66)} ${mr} 0 1 0 0 ${-mr}Z`;
  svgEl('path', { d: `M0 ${-mr} A${mr} ${mr} 0 1 1 0 ${mr} A${mr} ${mr} 0 1 1 0 ${-mr}Z`, fill: '#C9C6E6', opacity: 0.07 }, moonG); // earthshine
  svgEl('path', { d: moonD, fill: '#F6F0DC' }, moonG);
  svgEl('path', { d: `M${f(6 + mrnd(-1, 1))} -5 a2.2 1.7 0 1 0 0.1 0 M8.6 4.4 a1.4 1.1 0 1 0 0.1 0 M4.2 8 a0.9 0.8 0 1 0 0.1 0`, fill: 'none', stroke: '#CFC6AD', 'stroke-width': 0.45, opacity: 0.8 }, moonG);
  svgEl('path', { d: moonD, fill: 'none', stroke: 'currentColor', 'stroke-width': 0.55, opacity: 0.7, 'stroke-linejoin': 'round' }, moonG);

  const far = buildClouds(L, FAR_CLOUDS, mobile, [1650, 3450]);
  const HL = stack.svg('skyHigh', 0.12, { haze: 0 });
  const high = buildClouds(HL, HIGH_CLOUDS, mobile, [1450, 3700], true);
  const clouds = [...far, ...high];

  let lastT = -1;
  return {
    scatterBirds: () => birdsRef?.scatter(),
    draw(Lk, clock) {
      const t = Lk.t;
      if (t !== lastT) {
        lastT = t;
        // sun: high and pale by day, warm and sinking at golden hour, gone behind the range by 0.68
        const [sx, sy] = sunAt(t);
        sun.setAttribute('cx', f(sx)); sun.setAttribute('cy', f(sy));
        sunGlow.setAttribute('cx', f(sx)); sunGlow.setAttribute('cy', f(sy));
        const warm = Math.min(1, Math.max(0, (t - 0.45) / 0.12));
        sun.setAttribute('fill', warm > 0 ? `rgb(255,${Math.round(227 - 70 * warm)},${Math.round(161 - 70 * warm)})` : '#FFF3D6');
        const sunVis = 1 - Math.min(1, Math.max(0, (t - 0.64) / 0.04));
        sunG.setAttribute('opacity', f(sunVis));
        sunG.style.display = sunVis <= 0 ? 'none' : '';
        sunGlow.setAttribute('opacity', f(0.5 + warm * 0.5));
        // moon: fades in after sunset, climbs a little through the night
        const mv = starsOf(t);
        moonG.setAttribute('opacity', f(mv));
        moonG.style.display = mv < 0.01 ? 'none' : '';
        const [mx, my] = moonAt(t);
        moonG.setAttribute('transform', `translate(${f(mx)} ${f(my)}) rotate(-28)`);
        colourClouds(far, Lk, L.haze);
        colourClouds(high, Lk, HL.haze);
      }
      driftClouds(clouds, clock);
    },
  };
}

// ------------------------------------------------------------------ hot air balloons
// Envelope of a balloon of radius R, seen side-on: half-width at height y (y = -R top … 1.3R throat).
function halfWidth(y: number, R: number): number {
  if (y <= 0.1 * R) return R * Math.sqrt(Math.max(0, 1 - (y / R) ** 2));
  const u = Math.min(1, (y - 0.1 * R) / (1.2 * R));
  return 0.3 * R + (0.995 * R - 0.3 * R) * Math.pow(Math.cos((u * Math.PI) / 2), 1.15);
}
/** Meridian at s = sin(longitude) ∈ [-1, 1], from the top pole to the throat. */
function meridian(s: number, R: number, n = 22): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= n; i++) {
    const y = -R + (2.3 * R * i) / n;
    pts.push([s * halfWidth(y, R), y]);
  }
  return pts;
}
const poly = (pts: Array<readonly [number, number]>) => 'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L') + 'Z';

interface BalloonSpec { d: number; x: number; y: number; R: number; cols: [string, string]; gores: number; phase: number }
const BALLOONS: BalloonSpec[] = [
  { d: 0.14, x: 2455, y: 292, R: 15, cols: ['shutter', 'awning'], gores: 8, phase: 0 },
  { d: 0.2, x: 2765, y: 236, R: 19, cols: ['roof', 'cream'], gores: 10, phase: 1 },
  { d: 0.27, x: 2585, y: 196, R: 22, cols: ['plum', 'cream'], gores: 8, phase: 2 },
];


export function buildBalloons(stack: Stack, mobile: boolean): { draw(L: Look, clock: number, dt: number): void } {
  const items = BALLOONS.map((b, i) => {
    const layer = stack.svg(`balloon${i}`, b.d);
    const r = rng(900 + i);
    const R = b.R;
    const defs = svgEl('defs', {}, layer.root);
    const clipId = `balloon-hz-${i}`;
    const clip = svgEl('clipPath', { id: clipId, clipPathUnits: 'userSpaceOnUse' }, defs);
    const clipRect = svgEl('rect', { x: -20000, y: -20000, width: 40000, height: 20000 }, clip);
    const outer = svgEl('g', { 'clip-path': `url(#${clipId})` }, layer.root);
    const g = svgEl('g', {}, outer);
    const glowBack = svgEl('g', { style: 'mix-blend-mode:screen' }, g);
    const envGlow = svgEl('circle', { cx: 0, cy: f(1.05 * R), r: f(R * 1.25), fill: 'url(#g-warm)', opacity: 0 }, glowBack);
    const p = plane(g, mobile ? 'wash-lite' : 'wash', 'ink');
    // gores: alternating stripes, foreshortened toward the edges like a real envelope
    const s = Array.from({ length: b.gores + 1 }, (_, k) => Math.sin(-Math.PI / 2 + (k * Math.PI) / b.gores));
    const goresA: string[] = [], goresB: string[] = [];
    for (let k = 0; k < b.gores; k++) {
      const m0 = meridian(s[k], R), m1 = meridian(s[k + 1], R).reverse();
      (k % 2 ? goresB : goresA).push(poly([...m0, ...m1]));
    }
    const silhouette = smoothPath([...meridian(-1, R, 30), ...meridian(1, R, 30).reverse().slice(1)], false, 0.5) + 'Z';
    svgEl('path', { d: silhouette, style: `fill:var(--c-${b.cols[1]})` }, p.under);
    const gA = wash(p, goresA.join(' '), b.cols[0]);
    const gB = wash(p, goresB.join(' '), b.cols[1]);
    // shade on the side away from the moon/sun, and a skirt band at the throat
    const shadeD = poly([...meridian(0.42, R), ...meridian(1, R).reverse()]);
    const shade = wash(p, shadeD, 'navy', 0.2);
    const yb = 1.08 * R, yb2 = 1.2 * R;
    const band = poly([...[-1, -0.5, 0, 0.5, 1].map((k) => [k * halfWidth(yb, R), yb + 0.06 * R * (1 - k * k)] as [number, number]), ...[1, 0.5, 0, -0.5, -1].map((k) => [k * halfWidth(yb2, R), yb2 + 0.05 * R * (1 - k * k)] as [number, number])]);
    wash(p, band, b.cols[0] === 'awning' ? 'shutter' : b.cols[0]);
    // basket on ropes
    const bw = 0.23 * R, by0 = 1.68 * R, by1 = 1.98 * R;
    const basket = `M${f(-bw)} ${f(by0)} L${f(bw)} ${f(by0)} L${f(bw * 0.86)} ${f(by1)} Q0 ${f(by1 + 0.6)} ${f(-bw * 0.86)} ${f(by1)}Z`;
    svgEl('path', { d: basket, style: 'fill:var(--c-wood)' }, p.under);
    wash(p, basket, 'wood');
    const thr = 0.3 * R, yt = 1.3 * R;
    // ink: silhouette, meridians, band, ropes, basket weave
    ink(p, silhouette, 0.62);
    const mer = s.slice(1, -1).map((sk) => smoothPath(meridian(sk, R, 12), false, 0.5)).join(' ');
    ink(p, mer, 0.36, 0.8);
    ink(p, [yb, yb2].map((yy) => smoothPath([-1, -0.5, 0, 0.5, 1].map((k) => [k * halfWidth(yy, R), yy + (yy === yb ? 0.06 : 0.05) * R * (1 - k * k)]), false, 0.5)).join(' '), 0.42);
    const ropes = [[-thr, -bw], [-thr * 0.35, -bw * 0.35], [thr * 0.35, bw * 0.35], [thr, bw]].map(([a, c]) => `M${f(a)} ${f(yt)} Q${f((a + c) / 2 + r(-0.3, 0.3))} ${f((yt + by0) / 2)} ${f(c)} ${f(by0)}`).join(' ');
    ink(p, ropes, 0.32);
    ink(p, basket + ` M${f(-bw * 0.92)} ${f((by0 + by1) / 2)} Q0 ${f((by0 + by1) / 2 + 0.5)} ${f(bw * 0.92)} ${f((by0 + by1) / 2)} M${f(-bw * 0.33)} ${f(by0)} l${f(-0.04 * R)} ${f(by1 - by0)} M${f(bw * 0.33)} ${f(by0)} l${f(0.04 * R)} ${f(by1 - by0)}`, 0.4);
    // a small highlight stroke on the lit shoulder
    ink(p, smoothPath([[-0.62 * R, -0.55 * R], [-0.78 * R, -0.25 * R], [-0.82 * R, 0.05 * R]], false, 0.5), 0.3, 0.5);
    // burner: flame under the throat + glows (screen-blended, only noticeable at night)
    const flame = svgEl('path', { fill: '#FFC861', stroke: '#FF9B3D', 'stroke-width': 0.3, opacity: 0 }, g);
    const glowFront = svgEl('g', { style: 'mix-blend-mode:screen' }, g);
    const burnGlow = svgEl('circle', { cx: 0, cy: f(1.5 * R), r: f(R * 0.7), fill: 'url(#g-warm)', opacity: 0 }, glowFront);
    return { b, i, layer, g, clipRect, shade, flame, envGlow, burnGlow, R, gA, gB, lastT: -1 };
  });

  return {
    draw(Lk, clock) {
      const t = Lk.t;
      const night = smooth(0.6, 0.74, t);
      for (const it of items) {
        const { b, i, R } = it;
        const rise = smooth(0.635 + 0.018 * i, 0.79 + 0.02 * i, t);
        if (rise <= 0.0005) { it.layer.el.style.display = 'none'; continue; }
        it.layer.el.style.display = '';
        // burner cycles: a short roar every few seconds lifts the envelope a touch and lights it from inside
        const ph = (clock + b.phase * 2.7) % 7.3;
        const burn = ph < 1.4 ? Math.sin((Math.PI * ph) / 1.4) : 0;
        const x = b.x + 60 * (t - 0.8) + 12 * Math.sin(clock * 0.023 + b.phase * 2.1);
        const y = lerp(660 + R * 1.2, b.y, ease(rise)) + 2.2 * Math.sin(clock * 0.37 + b.phase) - 0.6 * burn;
        const rot = 1.4 * Math.sin(clock * 0.31 + b.phase * 1.7);
        it.g.setAttribute('transform', `translate(${f(x)} ${f(y)}) rotate(${f(rot)})`);
        // hide whatever is still below the far shore line (the lake wash is not fully opaque)
        const v = it.layer.view;
        const lv = stack.viewAt(DEPTH.lakeFar, camFromView(v, b.d));
        const yClip = v.y + ((HORIZON_Y - lv.y) / lv.h) * v.h;
        it.clipRect.setAttribute('height', f(20000 + yClip));
        it.shade.setAttribute('opacity', f(0.2 + 0.15 * night));
        if (t !== it.lastT) {
          // at night the envelopes are lit from below by thousands of lanterns: keep some of their colour
          it.lastT = t;
          [it.gA, it.gB].forEach((n, k) => {
            const hex = COLOURS[b.cols[k]];
            n.style.fill = rgb(mix(grade(hex, Lk, b.d), mix(toRGB(hex), [255, 214, 150], 0.12), 0.38 * night));
          });
        }
        const fl = burn * (0.85 + 0.15 * Math.sin(clock * 31 + i));
        const fh = R * (0.1 + 0.32 * fl);
        it.flame.setAttribute('d', `M${f(-0.07 * R)} ${f(1.58 * R)} Q${f(-0.09 * R)} ${f(1.58 * R - fh * 0.5)} 0 ${f(1.58 * R - fh)} Q${f(0.09 * R)} ${f(1.58 * R - fh * 0.5)} ${f(0.07 * R)} ${f(1.58 * R)}Z`);
        it.flame.setAttribute('opacity', f(Math.min(1, 0.35 + fl) * (0.4 + 0.6 * night)));
        it.burnGlow.setAttribute('opacity', f(night * (0.35 + 0.65 * fl)));
        it.envGlow.setAttribute('opacity', f(night * (0.28 + 0.5 * fl)));
      }
    },
  };
}

// ------------------------------------------------------------------ gulls
export interface Birds { draw(L: Look, clock: number, dt: number): void; scatter(): void }

/**
 * A small flock of gulls wheeling lazily over the camera's patch of sky (they follow along as the
 * camera travels, a little behind it). Click them (transparent hit area with a title) and they
 * flush outward with fast wingbeats, then drift back into their circles. They head home at dusk.
 */
export function buildBirds(stack: Stack, mobile: boolean): Birds {
  const D = 0.5;
  const L = stack.svg('birds', D, { className: 'interactive' });
  const r = seeded(808);
  const n = mobile ? 6 : 9;
  const g = svgEl('g', {}, L.root);
  const birds = Array.from({ length: n }, (_, i) => {
    const bg = svgEl('g', {}, g);
    return {
      rx: r(14, 46), ry: 0, w: r(0.22, 0.36) * (i % 3 === 2 ? -1 : 1), th: r(0, 6.3), bob: r(0, 6.3), size: r(0.85, 1.15),
      flapPh: r(0, 6.3), burst: r(2, 7), sx: spring(1.1, 1.5), sy: spring(1.1, 1.5), excite: 0,
      body: svgEl('path', { class: 'pp', stroke: 'currentColor', 'stroke-width': 0.5 }, bg),
      wings: svgEl('path', { fill: 'none', stroke: 'currentColor', 'stroke-width': 0.85, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, bg),
      lx: 0, ly: 0,
    };
  });
  birds.forEach((b) => { b.ry = b.rx * 0.32; });
  const hit = svgEl('ellipse', { class: 'hit', fill: 'transparent', rx: 70, ry: 34 }, L.root);
  svgEl('title', {}, hit).textContent = 'Gulls — click to scatter them';
  let cx = NaN, cy = NaN;
  const vx: Spring = spring(0.8, 1.8), vy: Spring = spring(0.8, 1.8);
  const scatter = () => {
    birds.forEach((b) => {
      const dx = b.lx - cx, dy = b.ly - cy, d = Math.hypot(dx, dy) || 1;
      const sp = 120 + 70 * r();
      b.sx.kick((dx / d) * sp + (r() - 0.5) * 60);
      b.sy.kick((dy / d) * sp * 0.45 - 60 - 50 * r());
      b.excite = 1;
    });
  };
  hit.addEventListener('pointerdown', (e) => { e.stopPropagation(); scatter(); });

  const me: Birds = {
    scatter,
    draw(Lk, clock, dt) {
      const t = Lk.t;
      // home at dusk: they climb away over the hills and are gone before the lake landing
      const leave = smooth(0.48, 0.58, t);
      if (leave >= 1) { L.el.style.display = 'none'; return; }
      L.el.style.display = '';
      const v = L.view;
      const hx = v.x + v.w * (0.64 + 0.1 * Math.sin(clock * 0.045)), hy = v.y + v.h * (0.17 + 0.03 * Math.sin(clock * 0.09 + 1));
      if (Number.isNaN(cx)) { cx = hx; cy = hy; vx.x = hx; vy.x = hy; }
      cx = vx.step(hx, dt); cy = vy.step(hy, dt);
      const ox = leave * v.w * 0.5, oy = -leave * v.h * 0.35;
      g.setAttribute('opacity', f(1 - leave));
      hit.setAttribute('cx', f(cx)); hit.setAttribute('cy', f(cy));
      hit.style.display = leave > 0.3 ? 'none' : '';
      birds.forEach((b) => {
        b.th += b.w * dt;
        const px = b.sx.step(0, dt), py = b.sy.step(0, dt);
        const sp = Math.hypot(b.sx.v, b.sy.v);
        b.excite = Math.max(0, b.excite - dt * 0.25);
        const x = cx + Math.cos(b.th) * b.rx + px + ox * (0.8 + b.size * 0.3);
        const y = cy + Math.sin(b.th) * b.ry + Math.sin(clock * 0.7 + b.bob) * 1.5 + py + oy;
        b.lx = x; b.ly = y;
        // wingbeats: mostly gliding with a few flaps now and then; fast flapping when flushed
        const flapping = b.excite > 0.05 || ((clock + b.burst) % 6.5) < 1.1 || leave > 0.02;
        const rate = 7 + 9 * Math.min(1, sp / 80 + b.excite);
        b.flapPh += dt * (flapping ? rate : 0.9);
        const flap = flapping ? Math.sin(b.flapPh) : 0.25 + 0.1 * Math.sin(b.flapPh);
        const bank = clamp(Math.sin(b.th) * 0.35 * Math.sign(b.w) + (b.sy.v + b.sx.v * 0.2) * 0.004, -0.5, 0.5);
        const s = 5.4 * b.size, tipY = -flap * 3.2 * b.size, elbowY = -flap * 1.4 * b.size - 0.9;
        const lT = -s - bank * 1.2, rT = s - bank * 1.2;
        b.wings.setAttribute('d', `M${f(x + lT)} ${f(y + tipY + bank * 2)} Q${f(x - s * 0.55)} ${f(y + elbowY - 1.2)} ${f(x - 0.4)} ${f(y)} Q${f(x + s * 0.55)} ${f(y + elbowY - 1.2)} ${f(x + rT)} ${f(y + tipY - bank * 2)}`);
        b.body.setAttribute('d', `M${f(x - 0.9)} ${f(y - 0.1)} Q${f(x)} ${f(y - 0.9)} ${f(x + 0.9)} ${f(y - 0.1)} Q${f(x + 0.4)} ${f(y + 1.6)} ${f(x)} ${f(y + 2)} Q${f(x - 0.4)} ${f(y + 1.6)} ${f(x - 0.9)} ${f(y - 0.1)}Z`);
      });
    },
  };
  birdsRef = me;
  return me;
}
