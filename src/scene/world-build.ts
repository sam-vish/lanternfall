// world-build.ts — builds every scene module into the layer stack (back to front) and draws
// them each frame from the story state.
import type { Stack } from './layers.ts';
import type { StoryState } from '../story/timeline.ts';
import { createSkyCanvas, buildSkyLayer, buildBalloons, buildBirds } from './sky.ts';
import { buildMountains } from './mountains.ts';
import { buildLake } from './lake.ts';
import { DEPTH, WATER } from './world.ts';
import { createOllo } from '../characters/ollo.ts';
import { createLanternSky } from '../lanterns/sky.ts';
import { pointerWind } from '../lib/motion.ts';
import { f } from '../lib/ink.ts';
import { buildSketch } from '../sketch/rough.ts';
import { buildTown, buildTownFore } from './town.ts';
import { buildBanner } from './banner.ts';
import { makeLeanouts } from './leanout.ts';
import { shownAt } from '../ui/copy.ts';
import { createTownsfolk } from '../characters/townsfolk.ts';
import { createEasterEgg } from '../characters/easterEgg.ts';
import { svgEl } from '../style/draw.ts';

export interface World { draw(S: StoryState, clock: number, dt: number, tChanged: boolean): void; [k: string]: unknown }

export function buildWorld(stack: Stack): World {
  const mobile = stack.size.mobile;
  const skyC = stack.canvas('sky', DEPTH.skyGrad);
  const sky = createSkyCanvas(stack, skyC, DEPTH.farShore);
  const skyL = buildSkyLayer(stack);
  const mountains = buildMountains(stack, mobile);
  const balloons = buildBalloons(stack, mobile);
  const lake = buildLake(stack, mobile);
  const birds = buildBirds(stack, mobile);
  const town = buildTown(stack, mobile);
  { const main = town.layers.find((l) => l.name === 'town')!; const r = svgEl('rect', { x: -900, y: 590, width: 2135, height: 700, class: 'pp' }); main.root.insertBefore(r, main.root.firstChild); }
  const banner = buildBanner(stack);
  const leanouts = makeLeanouts(town.windows);
  const film = document.documentElement.classList.contains('mode-film');
  const FREEZE_TOWN = new URLSearchParams(location.search).has('freezetown');
  const PROF = new URLSearchParams(location.search).has('prof');
  const prof: Record<string, number> = {}; let profN = 0;
  if (PROF) Object.assign(window, { __prof: () => Object.fromEntries(Object.entries(prof).map(([k, v]) => [k, +(v / Math.max(1, profN)).toFixed(2)])) });
  const townLayers = stack.layers.filter((l) => ['townBack', 'town', 'banner', 'townFore'].includes(l.name));
  let townWasOn = true;
  const lanBack = stack.canvas('lanternsBack', 0.6);
  const chars = stack.svg('chars', DEPTH.chars);
  const fore = buildTownFore(stack, mobile);
  const lanFront = stack.canvas('lanternsFront', 1.2);
  const lanterns = createLanternSky(stack, lanBack, lanFront);

  const folkG = svgEl('g', { class: 'townsfolk' }, chars.root);
  const folk = createTownsfolk(folkG, mobile);
  const egg = createEasterEgg(svgEl('g', { class: 'easter-egg' }, town.layers[0].root));
  const ollo = createOllo(chars.root);
  ollo.g.setAttribute('filter', 'url(#ink-char)');
  ollo.above.id = 'ollo-above';
  const olloRefl = lake.reflect('ollo-above');
  const wind = pointerWind(window, 0.25);
  const sketch = buildSketch(stack, document.getElementById('lf-defs') as unknown as SVGSVGElement, ['farRange', 'range', 'hills', 'townBack', 'town', 'townFore'], [-400, 1700], document.documentElement.classList.contains('mode-page'));

  // Part B: forty lanterns floating on and just above the water around Ollo's stretch of lake
  lanterns.scatterOnWater(mobile ? 14 : 28, 2380, 3000, 7, [2540, 2700]);
  lanterns.scatterOnWater(mobile ? 6 : 12, 2470, 2800, 19, [2560, 2700]); // a few floating close beside him

  // beat 1: things with no ink twin (people, sun, clouds, birds) arrive with the colour
  const colourLayers = stack.layers.filter((l) => ['chars', 'skyObjs', 'skyHigh', 'birds'].includes(l.name));
  let lastColour = -1;
  const colourIn = (c: number) => {
    if (Math.abs(c - lastColour) < 1e-3) return;
    lastColour = c;
    const o = Math.min(1, Math.max(0, (c - 0.35) / 0.55));
    colourLayers.forEach((l) => { l.el.style.opacity = o >= 1 ? '' : o.toFixed(3); });
    egg.g.style.opacity = o >= 1 ? '' : o.toFixed(3);
  };
  // beat 1: the sky starts as bare paper and the wash floods in
  const skyPaper = (colour: number) => {
    if (colour >= 0.999) return;
    const { ctx } = skyC;
    ctx.globalAlpha = Math.pow(1 - colour, 1.4);
    ctx.fillStyle = '#F3EBDD';
    ctx.fillRect(0, 0, skyC.el.width, skyC.el.height);
    ctx.globalAlpha = 1;
  };

  return {
    lake, ollo, lanterns, birds, town, folk, banner,
    draw(S, clock, dt, tChanged) {
      const P0 = PROF ? performance.now() : 0; let PL = P0; const mark = (k: string) => { if (!PROF) return; const n = performance.now(); prof[k] = (prof[k] ?? 0) + n - PL; PL = n; };
      wind.step(clock);
      sketch.set(S.sketch);
      colourIn(S.sketch.colour);
      sky.draw(S.cam, S.look, clock); mark('skyCanvas');
      skyPaper(S.sketch.colour);
      skyL.draw(S.look, clock, dt);
      if (tChanged) mountains.draw(S.look);
      balloons.draw(S.look, clock, dt);
      birds.draw(S.look, clock, dt); mark('skyLayers');
      lake.draw(S.look, clock, dt, tChanged); mark('lake');
      town.setDoors(S.doors);
      const TP = { look: S.look, clock, dt, wind: wind.value, tChanged };
      // culling: modules whose region is off screen don't animate, and their layers aren't drawn at all
      const v1 = stack.viewAt(1, S.cam);
      const townOn = v1.x < 1700 && v1.y + v1.h > 120 && v1.y < 1200;
      if (townOn !== townWasOn) { townLayers.forEach((l) => { l.el.style.display = townOn ? '' : 'none'; }); townWasOn = townOn; }
      const freeze = FREEZE_TOWN && clock > 1;
      if (townOn && !freeze) {
        town.draw(TP);
        fore.draw(TP);
        banner.draw(TP);
        banner.setShown(film || stack.size.aspect < 1 ? 0 : shownAt({ id: 'l2', landing: 0.42, depth: 1, at: [0, 0], atP: [0, 0], html: '' }, S.t));
        leanouts.draw(dt);
        egg.draw({ look: S.look, clock, dt });
        folk.draw({ t: S.t, look: S.look, clock, dt, wind: wind.value, basketAt: () => ollo.basketAt(), mobile });
        mark('town+folk');
      }
      const o = S.ollo;
      ollo.draw({ ...o, wind: wind.value }, clock, dt);
      olloRefl(`translate(${f(o.x)} ${f(WATER)}) scale(${f(o.dir * o.scale)} ${f(-o.scale * 0.7)}) translate(-40 -120)`, (o.swim ?? 0) * 0.85);
      mark('ollo'); lanterns.setLanterns(S.t);
      lanterns.draw(S.cam, S.look, clock, dt); mark('lanterns'); if (PROF) profN++;
    },
  };
}
