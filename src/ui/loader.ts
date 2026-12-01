// loader.ts — while the fonts load, Ollo draws himself in pencil, line by line (max 2 s).
// Uses the real Ollo: draw him once standing, keep only his ink strokes, and animate each stroke's
// dash offset in sequence (back to front, the way he was drawn). Then the page takes over.
import { NS } from '../lib/ink.ts';
import { createOllo } from '../characters/ollo.ts';
import { layerVars, look } from '../style/palette.ts';

export function showLoader(): { done(): Promise<void> } {
  const wrap = document.createElement('div');
  wrap.className = 'loader';
  wrap.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS(NS, 'svg') as SVGSVGElement;
  svg.setAttribute('viewBox', '-14 10 140 118');
  const vars = layerVars(look(0.3), 1);
  for (const k in vars) svg.style.setProperty(k, vars[k]);
  svg.style.color = '#6d6873';
  wrap.appendChild(svg);
  document.body.appendChild(wrap);
  const g = document.createElementNS(NS, 'g') as SVGGElement;
  svg.appendChild(g);
  const ollo = createOllo(g);
  ollo.draw({ x: 40, y: 120, dir: 1, scale: 1, mode: 'walk', dist: 0, go: 0, basket: 3, lit: 0, wind: 0 }, 2, 1 / 60);
  // pencil only: hide fills, keep strokes
  g.querySelectorAll<SVGElement>('path, ellipse, circle').forEach((n) => {
    const stroke = n.getAttribute('stroke');
    if (!stroke || stroke === 'none') { n.style.display = 'none'; return; }
    n.style.fill = 'none';
  });
  const strokes = [...g.querySelectorAll<SVGGeometryElement>('path, ellipse, circle')].filter((n) => n.style.display !== 'none');
  const T = 1.25, per = T / Math.max(1, strokes.length);
  strokes.forEach((n, i) => {
    let len = 30; try { len = Math.max(1, n.getTotalLength()); } catch { /* */ }
    n.style.strokeDasharray = `${len}`;
    n.style.strokeDashoffset = `${len}`;
    n.style.animation = `lf-draw ${Math.min(0.45, per * 6).toFixed(3)}s ease-out ${(i * per).toFixed(3)}s forwards`;
  });
  const started = performance.now();
  return {
    async done() {
      const left = Math.max(0, 1500 - (performance.now() - started)); // he is fully drawn by now; never longer than 2 s
      await new Promise((r) => setTimeout(r, Math.min(left, 2000)));
      wrap.classList.add('gone');
      await new Promise((r) => setTimeout(r, 600));
      wrap.remove();
    },
  };
}
