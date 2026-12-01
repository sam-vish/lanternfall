// paper.ts — the faint paper grain over everything. One static full-viewport SVG on its own
// compositing layer (will-change), so it rasterises once and never repaints.
import { NS } from '../lib/ink.ts';

export function installPaper(root: HTMLElement): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'paper-grain';
  wrap.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('width', '100%'); svg.setAttribute('height', '100%');
  svg.innerHTML = `
    <filter id="grain" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" seed="4" result="fine"/>
      <feColorMatrix in="fine" type="matrix" values="0 0 0 0 0.42  0 0 0 0 0.36  0 0 0 0 0.28  0 0 0 -1.1 0.62" result="fineA"/>
      <feTurbulence type="fractalNoise" baseFrequency="0.012 0.018" numOctaves="3" seed="12" result="mott"/>
      <feColorMatrix in="mott" type="matrix" values="0 0 0 0 0.55  0 0 0 0 0.45  0 0 0 0 0.32  0 0 0 -0.55 0.3" result="mottA"/>
      <feMerge><feMergeNode in="mottA"/><feMergeNode in="fineA"/></feMerge>
    </filter>
    <rect width="100%" height="100%" filter="url(#grain)"/>`;
  wrap.appendChild(svg);
  root.appendChild(wrap);
  return wrap;
}
