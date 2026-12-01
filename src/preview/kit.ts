// preview/kit.ts — a small harness for previewing one area in isolation (?view=<name>).
//   ?t=0.3        story time for colour/time of day (default 0.3)
//   ?cx= ?cy= ?zoom=   camera on the main plane (defaults per preview)
//   ?debug        no rAF; window.__step(seconds) for frame strips
//   ?full         also build the existing backdrop (sky, mountains, lake) behind your layers
// Usage in src/preview/<name>.ts:
//   export default (stage: HTMLElement) => preview(stage, (stack) => { const x = buildX(stack); return { draw: (P) => x.draw(...) } }, { cx: 600, cy: 470, zoom: 1.2 });
import { createStack, type Stack, type Camera } from '../scene/layers.ts';
import { installPaper } from '../style/paper.ts';
import { look, type Look } from '../style/palette.ts';
import { createSkyCanvas, buildSkyLayer } from '../scene/sky.ts';
import { buildMountains } from '../scene/mountains.ts';
import { buildLake } from '../scene/lake.ts';
import { DEPTH } from '../scene/world.ts';
import { pointerWind } from '../lib/motion.ts';
import { beatAt } from '../story/beats.ts';

export interface PreviewFrame { t: number; cam: Camera; look: Look; clock: number; dt: number; wind: number; tChanged: boolean; stack: Stack }
export interface PreviewParts { draw(P: PreviewFrame): void }

export function preview(stage: HTMLElement, build: (stack: Stack) => PreviewParts, defaults: Partial<Camera> & { t?: number } = {}) {
  const q = new URLSearchParams(location.search);
  const t = q.has('t') ? +q.get('t')! : defaults.t ?? 0.3;
  const cam: Camera = { x: q.has('cx') ? +q.get('cx')! : defaults.x ?? 600, y: q.has('cy') ? +q.get('cy')! : defaults.y ?? 470, zoom: q.has('zoom') ? +q.get('zoom')! : defaults.zoom ?? 1.2 };
  const stack = createStack(stage);
  let backdrop: ((L: Look, clock: number, dt: number, tc: boolean) => void) | null = null;
  if (q.has('full')) {
    const skyC = stack.canvas('sky', DEPTH.skyGrad);
    const sky = createSkyCanvas(stack, skyC, DEPTH.farShore);
    const skyL = buildSkyLayer(stack);
    buildMountains(stack, stack.size.mobile);
    const lake = buildLake(stack, stack.size.mobile);
    backdrop = (L, clock, dt, tc) => { sky.draw(cam, L, clock); skyL.draw(L, clock, dt); lake.draw(L, clock, dt, tc); };
  } else {
    stage.style.background = 'var(--paper, #F3EBDD)';
  }
  const parts = build(stack);
  installPaper(document.getElementById('grain-host')!);
  const wind = pointerWind(window, 0.25);
  const L = look(t);
  let first = true;
  const draw = (clock: number, dt: number) => {
    wind.step(clock);
    stack.update(cam, L, first);
    backdrop?.(L, clock, dt, first);
    parts.draw({ t, cam, look: L, clock, dt, wind: wind.value, tChanged: first, stack });
    first = false;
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
  window.__lf = { ...(window.__lf ?? {}), stack, cam, beatAt };
  document.documentElement.dataset.ready = '1';
}
