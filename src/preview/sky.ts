// preview/sky.ts — ?view=sky: the whole backdrop in isolation (sky canvas, sun/moon/clouds, mountains,
// balloons, lake + far shore, gulls) in the exact layer order world-build should use.
//   ?t=0.8 ?cx=2750 ?cy=-300 ?zoom=1.1 ?debug ?clock=2
//   window.__lf.scatter() flushes the gulls (for frame strips).
import { preview } from './kit.ts';
import { createSkyCanvas, buildSkyLayer, buildBalloons, buildBirds } from '../scene/sky.ts';
import { buildMountains } from '../scene/mountains.ts';
import { buildLake } from '../scene/lake.ts';
import { DEPTH } from '../scene/world.ts';

export default (stage: HTMLElement) => preview(stage, (stack) => {
  const mobile = stack.size.mobile;
  // ?full would make kit.ts build sky/mountains/lake too; this preview always builds its own
  const full = new URLSearchParams(location.search).has('full');
  const skyC = full ? null : createSkyCanvas(stack, stack.canvas('sky', DEPTH.skyGrad), DEPTH.farShore);
  const skyL = full ? null : buildSkyLayer(stack);
  const mountains = full ? null : buildMountains(stack, mobile);
  const balloons = buildBalloons(stack, mobile);
  const lake = full ? null : buildLake(stack, mobile);
  const birds = buildBirds(stack, mobile);
  stage.style.background = '';
  window.__lf = { ...(window.__lf ?? {}), scatter: () => birds.scatter() };
  return {
    draw(P) {
      skyC?.draw(P.cam, P.look, P.clock);
      skyL?.draw(P.look, P.clock, P.dt);
      if (P.tChanged) mountains?.draw(P.look);
      balloons.draw(P.look, P.clock, P.dt);
      lake?.draw(P.look, P.clock, P.dt, P.tChanged);
      birds.draw(P.look, P.clock, P.dt);
    },
  };
}, { x: 2750, y: 562, zoom: 2.1, t: 0.62 });
