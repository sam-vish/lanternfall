// main.ts — boot, mode switch, run loop.
//   default        page mode: t from scroll (Lenis, 1200vh page, scene fixed)
//   ?mode=film     t from time over 30 s (the film clock in beats.ts)
//   ?t=0.42        freeze story t
//   ?debug         no rAF; window.__step(seconds) advances in exact 1/60 s steps (capture, checks)
//   ?clock=3       start the idle clock at 3 s
//   ?view=chars    the character sheet (Ollo + Pip look test)
import '@fontsource-variable/fraunces/full.css';
import '@fontsource-variable/fraunces/full-italic.css';
import '@fontsource/caveat/500.css';
import './style.css';
import { installDefs } from './style/wash.ts';
import { installPaper } from './style/paper.ts';
import { createStack } from './scene/layers.ts';
import { story } from './story/timeline.ts';
import { filmT, FILM_SECONDS } from './story/beats.ts';
import { buildWorld } from './scene/world-build.ts';
import { createFilmOverlay, attachMotion } from './ui/overlay.ts';
import { createCopy } from './ui/copy.ts';

const q = new URLSearchParams(location.search);
const mode: 'film' | 'page' = q.get('mode') === 'film' ? 'film' : 'page';
const debug = q.has('debug');
const frozenT = q.has('t') ? Number(q.get('t')) : null;
const view = q.get('view');

declare global {
  interface Window { __step?: (s?: number) => number; __lf?: Record<string, unknown> }
}

document.documentElement.classList.add(`mode-${mode}`);
if (q.has('nofx')) document.documentElement.classList.add('nofx');
if (debug) document.documentElement.classList.add('debug');

async function boot() {
  const stage = document.getElementById('stage')!;
  const mobile = innerWidth < 768;
  installDefs(mobile, mode === 'page' && !q.has('hq') ? 'page' : 'film');

  if (view === 'chars') { (await import('./characters/sheet.ts')).sheet(stage); return; }
  if (view) {
    const previews = import.meta.glob('./preview/*.ts');
    const load = previews[`./preview/${view}.ts`];
    if (load) { const m = (await load()) as { default: (stage: HTMLElement) => void }; m.default(stage); return; }
  }

  // the loader: Ollo draws himself in pencil while the fonts load (page mode only, never longer than 2 s)
  const loader = mode === 'page' && !debug && frozenT === null ? (await import('./ui/loader.ts')).showLoader() : null;
  // let him finish drawing while the main thread is idle; the world is built behind the finished sketch
  if (loader) await Promise.all([document.fonts.ready, new Promise((r) => setTimeout(r, 1450))]);
  const stack = createStack(stage);
  const world = buildWorld(stack);
  installPaper(document.getElementById('grain-host')!);

  // ---- where t comes from
  let scroll: { readonly t: number } = { t: 0 };
  if (mode === 'page' && frozenT === null) {
    const { createScroll } = await import('./ui/scroll.ts');
    scroll = createScroll(document.getElementById('scroller')!, { reduced: matchMedia('(prefers-reduced-motion: reduce)').matches });
    Object.assign((window.__lf ??= {}), { scroll });
  }
  const tAt = (clock: number) => frozenT ?? (mode === 'film' ? filmT(Math.min(FILM_SECONDS, clock)) : scroll.t);

  const filmUi = mode === 'film' ? createFilmOverlay(document.getElementById('ui')!) : null;
  const copy = mode === 'page' ? createCopy(document.getElementById('ui')!, stack) : null;
  const motion = copy ? attachMotion(copy, world.banner as { text: SVGTextElement }) : null;
  Object.assign((window.__lf ??= {}), { motion });
  if (debug) Object.assign((window.__lf ??= {}), { gsap: (await import('gsap')).gsap });
  if (copy) {
    const { mountWish } = await import('./ui/wish.ts');
    const wish = await mountWish(copy.els.get('wish')!, world.lanterns as import('./lanterns/sky.ts').LanternSky);
    Object.assign((window.__lf ??= {}), { wish });
  }
  let lastT = -1;
  const frame = (clock: number, dt: number) => {
    const t = tAt(clock);
    const S = story(t, stack.size.aspect);
    stack.update(S.cam, S.look);
    world.draw(S, clock, dt, t !== lastT);
    filmUi?.draw(t, clock);
    copy?.draw(t);
    lastT = t;
  };
  loop(frame);
  // performance: once things have moved for a moment, lift animated pieces out of the big filtered groups
  // performance (page mode): moving scenery shouldn't carry filters — each change would re-run them
  if (mode === 'page' && !debug && !q.has('hq')) {
    import('./scene/hoist.ts').then(async ({ unfilterAnimated, unfilterTownsfolk, oneFilterPerLayer }) => {
      if (!q.has('perplane')) console.info('one filter per layer, removed', oneFilterPerLayer(stage));
      unfilterTownsfolk(stage);
      setInterval(() => unfilterTownsfolk(stage), 4000); // new walkers spawn with filters
      console.info('unfiltered animated scenery', await unfilterAnimated(stage));
    });
  }
  if (loader) loader.done();
  Object.assign((window.__lf ??= {}), { stack, world, story });
  Object.defineProperty(window.__lf, 't', { get: () => lastT, configurable: true });
}

/** Like lib/ink.ts run(), but ?t is story time (not seconds), so the clock keeps its own flag. */
function loop(draw: (clock: number, dt: number) => void) {
  let clock = q.has('clock') ? Number(q.get('clock')) : 0;
  if (debug) {
    draw(clock, 1 / 60);
    window.__step = (s = 1) => { for (let i = 0, n = Math.max(1, Math.round(s * 60)); i < n; i++) draw((clock += 1 / 60), 1 / 60); return clock; };
    document.documentElement.dataset.ready = '1';
    return;
  }
  let prev = performance.now();
  let failed = 0;
  const tick = (now: number) => {
    requestAnimationFrame(tick); // keep going even if one frame throws
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now;
    clock += dt;
    try { draw(clock, dt); } catch (e) { if (failed++ < 3) console.error('frame failed', e); }
  };
  requestAnimationFrame(tick);
  document.documentElement.dataset.ready = '1';
}

boot();
