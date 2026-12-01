// preview/town.ts — the market street, waterfront and dock in isolation.
//   ?view=town&t=0.3            day       ?t=0.75  dusk/night (windows, lanterns lit)
//   &doors=1  (or doors=0.3,1,0) open the three doors      &one=4  build only front house #4 (look test)
//   &cx=1400&zoom=1.6           slipway + dock              &full   sky/mountains/lake behind
import { preview } from './kit.ts';
import { buildTown, buildTownFore } from '../scene/town.ts';

export default (stage: HTMLElement) => {
  const q = new URLSearchParams(location.search);
  const dq = (q.get('doors') ?? '0').split(',').map(Number);
  const doors = [0, 1, 2].map((i) => dq[Math.min(i, dq.length - 1)] || 0);
  // ?doorAnim: doors swing open over 1.5 s from clock 0.5 (for frame strips)
  const anim = q.has('doorAnim');
  preview(stage, (stack) => {
    const town = buildTown(stack, stack.size.mobile);
    const fore = q.has('nofore') ? null : buildTownFore(stack, stack.size.mobile);
    (window as unknown as { __town: unknown }).__town = town;
    let c0 = -1;
    return {
      draw: (P) => {
        if (c0 < 0) c0 = P.clock;
        const u = anim ? Math.max(0, Math.min(1, (P.clock - c0 - 0.3) / 1.5)) : 1;
        town.setDoors(doors.map((d, i) => (anim ? Math.max(0, Math.min(1, u * 1.6 - i * 0.3)) : d * u)));
        town.draw(P);
        fore?.draw(P);
      },
    };
  }, { x: 700, y: 470, zoom: 1.2 });
};
