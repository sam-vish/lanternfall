// sheet.ts — character look-test page (?view=chars).
//   row 1: Ollo + Pip standing (breathing, blinking), Ollo waddling across
//   row 2: Ollo swimming across a strip of lake
//   ?t=0.62 tints the sheet with that story time; ?lit=1 lights the lantern; ?debug steps.
import { NS, f } from '../lib/ink.ts';
import { pointerWind } from '../lib/motion.ts';
import { look, layerVars } from '../style/palette.ts';
import { createOllo, OLLO_GAIT, SWIM, type OlloState } from './ollo.ts';
import { wl, rng, wr } from '../style/draw.ts';

export function sheet(stage: HTMLElement) {
  const q = new URLSearchParams(location.search);
  const t = q.has('t') ? +q.get('t')! : 0.3;
  const L = look(t);
  const svg = document.createElementNS(NS, 'svg') as SVGSVGElement;
  svg.setAttribute('class', 'layer');
  svg.setAttribute('viewBox', '0 0 960 540');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  svg.style.background = 'var(--paper)';
  const vars = layerVars(L, 1);
  for (const k in vars) svg.style.setProperty(k, vars[k]);
  svg.style.color = vars['--ink'];
  stage.appendChild(svg);
  const root = document.createElementNS(NS, 'g');
  root.setAttribute('filter', 'url(#ink-char)');
  svg.appendChild(root);
  const r = rng(3);
  const ink = (d: string, w = 0.8) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', String(w)); p.setAttribute('stroke-linecap', 'round'); root.appendChild(p); return p; };
  const wash = (d: string, c: string, o = 1) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('style', `fill:var(--c-${c})`); p.setAttribute('opacity', String(o)); p.setAttribute('filter', 'url(#wash)'); root.appendChild(p); return p; };

  const G1 = 250, W2 = 478, S = 1.45;
  ink(wl([[20, G1], [940, G1]], r, 0.5, 60), 0.9);
  ink(wl([[20, G1 + 6], [940, G1 + 7]], r, 0.4, 60), 0.4);
  wash(wr(-10, W2, 980, 80, r), 'lake', 0.9);
  ink(wl([[0, W2], [960, W2]], r, 0.5, 60), 0.8);
  for (let i = 0; i < 14; i++) { const x = r(20, 900), y = W2 + r(10, 55); ink(`M${f(x)} ${f(y)} q${f(r(8, 16))} -1.2 ${f(r(20, 34))} 0`, 0.45); }
  const label = (x: number, y: number, s: string) => { const tx = document.createElementNS(NS, 'text'); tx.setAttribute('x', String(x)); tx.setAttribute('y', String(y)); tx.setAttribute('font-family', 'Caveat, cursive'); tx.setAttribute('font-size', '16'); tx.setAttribute('fill', 'currentColor'); tx.textContent = s; svg.appendChild(tx); };
  label(30, 30, 'Ollo + Pip — look test');
  label(30, G1 + 30, 'standing · waddle (gait shuffle, slow)');
  label(30, W2 + 52, 'swimming');

  const stand = createOllo(root), walker = createOllo(root), swimmer = createOllo(root);
  const wind = pointerWind(svg, 0.15);
  const lit = q.has('lit') ? +q.get('lit')! : t > 0.55 ? 1 : 0;
  const walkSpeed = OLLO_GAIT.speed * S, swimSpeed = SWIM.speed * S;
  let walkDist = 0, swimDist = 0;
  const st = (x: number, y: number, mode: OlloState['mode'], dist: number, go: number): OlloState => ({ x, y, dir: 1, scale: S, mode, dist, go, basket: 3, lit, wind: wind.value });
  const state = { walkX: 0, swimX: 0 };
  const draw = (clock: number, dt: number) => {
    wind.step(clock);
    walkDist += walkSpeed * dt; swimDist += swimSpeed * dt;
    state.walkX = 420 + (walkDist % 420);
    state.swimX = 160 + (swimDist % 640);
    stand.draw(q.has('sleep') ? { ...st(150, G1, 'sleep', 0, 0), sleep: 1 } : st(150, G1, 'walk', 0, 0), clock, dt);
    walker.draw(st(state.walkX, G1, 'walk', walkDist, 1), clock, dt);
    swimmer.draw(st(state.swimX, W2, 'swim', swimDist, 1), clock, dt);
  };
  let clock = q.has('clock') ? +q.get('clock')! : 0;
  if (q.has('debug')) {
    draw(clock, 1 / 60);
    window.__step = (s = 1) => { for (let i = 0, n = Math.max(1, Math.round(s * 60)); i < n; i++) draw((clock += 1 / 60), 1 / 60); return clock; };
  } else {
    let prev = performance.now();
    const tick = (now: number) => { const dt = Math.min(0.05, (now - prev) / 1000); prev = now; clock += dt; draw(clock, dt); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
  window.__lf = { stand, walker, swimmer, state, S };
  document.documentElement.dataset.ready = '1';
}
