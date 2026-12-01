// banner.ts — the festival banner for landing 2. A cloth strung on a rope from the last house at
// the waterfront to a flag pole on the dock. It hangs there the whole time (blank), swaying on a
// pendulum with the wind; at landing 2 its words are painted in: "Every house writes one wish."
import type { Stack } from './layers.ts';
import { DOCK_Y } from './world.ts';
import { plane, solidWash, wash, ink, wl, rng, svgEl } from '../style/draw.ts';
import { pendulum } from '../lib/motion.ts';
import { f } from '../lib/ink.ts';

export interface Banner { draw(P: { clock: number; dt: number; wind: number }): void; text: SVGTextElement; setShown(v: number): void }

const A: [number, number] = [1238, 446];   // rope on the end house's corner
const POLE_X = 1432, POLE_TOP = 418;
const B: [number, number] = [POLE_X, POLE_TOP + 6];

export function buildBanner(stack: Stack): Banner {
  const L = stack.svg('banner', 1);
  const r = rng(808);
  // the pole on the dock
  const pole = plane(L.root, 'wash', 'ink');
  const pd = `M${POLE_X - 1.6} ${DOCK_Y} L${POLE_X - 1.2} ${POLE_TOP} L${POLE_X + 1.2} ${POLE_TOP} L${POLE_X + 1.6} ${DOCK_Y}Z`;
  solidWash(pole, pd, 'wood');
  ink(pole, pd, 0.7);
  ink(pole, `M${POLE_X - 3.4} ${POLE_TOP} q3.4 -4 6.8 0`, 0.7);
  // rope: a catenary-ish sag
  const ropeG = plane(L.root, 'wash', 'ink');
  const rope = ink(ropeG, '', 0.6);
  // the cloth on its own group so it can swing
  const clothG = svgEl('g', {}, L.root);
  const cloth = plane(clothG, 'wash', 'ink');
  const W = 178, H = 40, cx = (A[0] + B[0]) / 2 + 6;
  const top = (x: number) => { const u = (x - A[0]) / (B[0] - A[0]); return A[1] + (B[1] - A[1]) * u + 16 * Math.sin(Math.PI * u); };
  const x0 = cx - W / 2, x1 = cx + W / 2;
  const n = 9;
  // simpler, robust outline: straight-ish top, scalloped bottom drawn right → left
  let d = `M${f(x0)} ${f(top(x0))} Q${f(cx)} ${f(top(cx) - 1.5)} ${f(x1)} ${f(top(x1))} L${f(x1)} ${f(top(x1) + H)}`;
  for (let i = n; i > 0; i--) { const xa = x0 + (W * i) / n, xb = x0 + (W * (i - 1)) / n; d += ` Q${f((xa + xb) / 2)} ${f(top((xa + xb) / 2) + H + 5)} ${f(xb)} ${f(top(xb) + H)}`; }
  d += 'Z';
  solidWash(cloth, d, 'cream');
  // red border stripes top and bottom
  wash(cloth, `M${f(x0)} ${f(top(x0) + 1)} Q${f(cx)} ${f(top(cx) - 0.5)} ${f(x1)} ${f(top(x1) + 1)} L${f(x1)} ${f(top(x1) + 5)} Q${f(cx)} ${f(top(cx) + 3.5)} ${f(x0)} ${f(top(x0) + 5)}Z`, 'roof');
  ink(cloth, d, 0.7);
  ink(cloth, wl([[x0 + 4, top(x0 + 4) + H - 2], [x1 - 4, top(x1 - 4) + H - 2]], r, 0.4, 40), 0.35, 0.5);
  // ties to the rope
  ink(cloth, [0.08, 0.36, 0.64, 0.92].map((u) => { const x = x0 + W * u; return `M${f(x)} ${f(top(x) - 3)} l0 4`; }).join(' '), 0.5);
  const text = svgEl('text', { x: f(cx), y: f(top(cx) + H * 0.6), 'text-anchor': 'middle', class: 'banner-text', 'font-size': 11.2, fill: 'currentColor' }, clothG);
  text.textContent = 'Every house writes one wish.';
  text.setAttribute('data-split', '');
  const sw = pendulum(6, 1.4);
  let shown = 0;
  return {
    text,
    setShown(v) { shown = v; text.style.opacity = v.toFixed(3); },
    draw({ clock, dt, wind }) {
      const a = sw.step(wind * 0.35 + Math.sin(clock * 0.8) * 0.12, dt);
      clothG.setAttribute('transform', `rotate(${f(a * 4)} ${f(cx)} ${f(top(cx) - 6)})`);
      const mid = top(cx) - 6 + a * 2;
      rope.setAttribute('d', `M${A[0]} ${A[1]} Q${f(cx)} ${f(mid + 9)} ${B[0]} ${B[1]}`);
      void shown;
    },
  };
}
