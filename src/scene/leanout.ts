// leanout.ts — click a window and someone leans out to wave, then ducks back in (≈3 s).
// Works on the town's window list; the figure is drawn in the window's own layer, clipped to the
// window opening so it really comes out *of* the window.
import { svgEl } from '../style/draw.ts';
import { f } from '../lib/ink.ts';
import { ease } from '../lib/motion.ts';

interface Lean { g: SVGGElement; t: number; arm: SVGPathElement; x: number; y: number; w: number; h: number }
const HAIR = ['#3B2A22', '#8A5A3C', '#D8B46A', '#5A5560', '#B5553A'];
const SHIRT = ['var(--c-teal)', 'var(--c-rose)', 'var(--c-shutter)', 'var(--c-awning)', 'var(--c-plum)'];

export function makeLeanouts(windows: Array<{ el: SVGElement; x: number; y: number }>) {
  const active: Lean[] = [];
  let k = 0;
  windows.forEach((w) => {
    const el = w.el;
    el.style.pointerEvents = 'auto';
    el.style.cursor = 'pointer';
    const title = svgEl('title', {}, el); title.textContent = 'Knock on the window';
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (active.some((a) => a.x === w.x && a.y === w.y)) return;
      let bb: DOMRect; try { bb = (el as SVGGraphicsElement).getBBox(); } catch { return; }
      const parent = el.parentNode as SVGElement;
      const id = `lean-${k++}`;
      const clip = svgEl('clipPath', { id }, parent);
      svgEl('rect', { x: bb.x - bb.width, y: bb.y - bb.height * 2, width: bb.width * 3, height: bb.height * 2 + bb.height * 0.92 }, clip);
      const g = svgEl('g', { 'clip-path': `url(#${id})`, style: 'pointer-events:none' }, parent);
      const s = bb.width / 9;
      const cx = bb.x + bb.width / 2, sill = bb.y + bb.height;
      const pick = k % HAIR.length;
      // body, head, hair: drawn around (0,0) = middle of the sill, then slid up
      const inner = svgEl('g', {}, g);
      svgEl('path', { d: `M${f(-3.4 * s)} ${f(4 * s)} Q${f(-3.6 * s)} ${f(-2.6 * s)} 0 ${f(-3 * s)} Q${f(3.6 * s)} ${f(-2.6 * s)} ${f(3.4 * s)} ${f(4 * s)}Z`, style: `fill:${SHIRT[pick]}`, stroke: 'currentColor', 'stroke-width': f(0.5 * s) }, inner);
      svgEl('ellipse', { cx: 0, cy: f(-5.6 * s), rx: f(2 * s), ry: f(2.4 * s), class: 'pp', stroke: 'currentColor', 'stroke-width': f(0.5 * s) }, inner);
      svgEl('path', { d: `M${f(-2.2 * s)} ${f(-5.8 * s)} Q${f(-2 * s)} ${f(-8.6 * s)} ${f(0.4 * s)} ${f(-8.2 * s)} Q${f(2.4 * s)} ${f(-7.8 * s)} ${f(2.1 * s)} ${f(-6.2 * s)} Q${f(0.4 * s)} ${f(-7.4 * s)} ${f(-2.2 * s)} ${f(-5.8 * s)}Z`, fill: HAIR[pick] }, inner);
      const arm = svgEl('path', { fill: 'none', stroke: 'currentColor', 'stroke-width': f(0.9 * s), 'stroke-linecap': 'round' }, inner);
      inner.dataset.cx = String(cx); inner.dataset.sill = String(sill); inner.dataset.s = String(s);
      active.push({ g, t: 0, arm, x: w.x, y: w.y, w: bb.width, h: bb.height });
      (g as SVGGElement & { _inner?: SVGGElement })._inner = inner;
    });
  });
  return {
    draw(dt: number) {
      for (let i = active.length - 1; i >= 0; i--) {
        const a = active[i];
        a.t += dt;
        const inner = (a.g as SVGGElement & { _inner?: SVGGElement })._inner!;
        const cx = +inner.dataset.cx!, sill = +inner.dataset.sill!, s = +inner.dataset.s!;
        // up 0.5 s, wave 2 s, down 0.5 s
        const up = a.t < 0.5 ? ease(a.t / 0.5) : a.t < 2.5 ? 1 : 1 - ease((a.t - 2.5) / 0.5);
        inner.setAttribute('transform', `translate(${f(cx)} ${f(sill + (1 - up) * 10 * s)})`);
        const wave = Math.sin(Math.max(0, a.t - 0.5) * 9) * 0.6;
        const sh: [number, number] = [2.6 * s, -2.4 * s];
        const hand: [number, number] = [sh[0] + Math.sin(0.5 + wave) * 4.6 * s, sh[1] - Math.cos(0.5 + wave) * 4.6 * s];
        a.arm.setAttribute('d', `M${f(sh[0])} ${f(sh[1])} Q${f(sh[0] + 2.4 * s)} ${f(sh[1] - 1.6 * s)} ${f(hand[0])} ${f(hand[1])}`);
        if (a.t > 3) { a.g.remove(); active.splice(i, 1); }
      }
    },
  };
}
