// preview/lanterns.ts — the lantern sky in isolation (?view=lanterns).
//   ?full             sky / mountains / lake backdrop (kit)
//   ?t=0.8            story t (lantern heights + colour)
//   ?cx ?cy ?zoom     camera (default: the lanternfall tilt 2800, −300, 1.1)
//   ?anim=1           sweep story t 0.66 → 0.86 over 6 s of clock (for frame strips)
//   &tilt             …and tilt the camera from the lake shot up to the lanternfall framing with it
//   ?wish=1           fire three wishes (clock 0.2 / 1.2 / 2.2); the second one gutters at clock 3.4
//   ?remote=40        add N database lanterns (with rise-in)
//   ?bench=1          exposes window.__bench(frames) → ms/frame of draw() (setLanterns + draw)
import { preview } from './kit.ts';
import { createLanternSky, type Lantern } from '../lanterns/sky.ts';
import { look } from '../style/palette.ts';

declare global { interface Window { __bench?: (n?: number) => { draw: number; set: number; wall: number; count: number; n: number } } }

export default (stage: HTMLElement) => preview(stage, (stack) => {
  const q = new URLSearchParams(location.search);
  const mobile = stack.size.mobile;
  const back = stack.canvas('lanternsBack', 0.6);
  const front = stack.canvas('lanternsFront', 1.2);
  const sky = createLanternSky(stack, back, front);
  // the same forty floaters world-build places at the lake
  sky.scatterOnWater(mobile ? 14 : 28, 2380, 3000, 7, [2540, 2700]);
  sky.scatterOnWater(mobile ? 6 : 12, 2470, 2800, 19, [2560, 2700]);

  const anim = q.has('anim');
  const tilt = q.has('tilt');
  const wishes: Lantern[] = [];
  const wishPlan = q.has('wish') ? [[0.2, 38], [1.2, 200], [2.2, 330]] : [];
  const gutterAt = 3.4;
  const nRemote = +(q.get('remote') ?? 0);
  let remoteDone = false;

  const label = document.createElement('div');
  if (q.has('debug') && anim) {
    label.style.cssText = 'position:fixed;left:8px;top:6px;font:12px monospace;color:#fff;z-index:9;text-shadow:0 0 2px #000';
    document.body.appendChild(label);
  }

  let last = { t: 0, cam: { x: 0, y: 0, zoom: 1 }, clock: 0 };
  window.__bench = (n = 120) => {
    let set = 0, drw = 0;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) {
      const c = last.clock + i / 60;
      const a = performance.now();
      sky.setLanterns(last.t);
      const b = performance.now();
      sky.draw(last.cam, look(last.t), c, 1 / 60);
      const e = performance.now();
      set += b - a; drw += e - b;
    }
    // force the canvases to finish (readback) so GPU work is counted once at the end
    back.ctx.getImageData(0, 0, 1, 1);
    return { draw: drw / n, set: set / n, wall: (performance.now() - t0) / n, count: sky.count(), n: sky.lanterns.length };
  };

  // how many lanterns are on screen, by band of depth
  (window as unknown as { __visible: () => Record<string, number> }).__visible = () => {
    const out: Record<string, number> = { far: 0, mid: 0, back: 0, front: 0, total: 0 };
    for (const l of sky.lanterns) {
      if (l.alpha * (l.vis ?? 1) < 0.05) continue;
      const v = stack.viewAt(l.d, last.cam);
      if (l.x < v.x || l.x > v.x + v.w || l.y < v.y || l.y > v.y + v.h) continue;
      out[l.d < 0.17 ? 'far' : l.d < 0.25 ? 'mid' : l.d <= 1 ? 'back' : 'front']++; out.total++;
    }
    return out;
  };

  // pop test: largest per-frame change of any lantern's alpha (story t + clock fades)
  (window as unknown as { __alphas: () => number[] }).__alphas = () => sky.lanterns.map((l) => l.alpha * (l.vis ?? 1));

  return {
    draw(P) {
      const t = anim ? 0.66 + 0.2 * Math.min(1, P.clock / 6) : P.t;
      if (anim && tilt) { // follow the story's tilt: lake shot → lanternfall (applies from the next frame)
        const u = Math.min(1, Math.max(0, (t - 0.66) / 0.14)), e = u * u * (3 - 2 * u);
        P.cam.x = 2750 + 50 * e; P.cam.y = 562 - 862 * e; P.cam.zoom = 2.1 - 1.0 * e;
      }
      if (!remoteDone && nRemote > 0 && P.clock > 0.1) {
        remoteDone = true;
        sky.addRemote(Array.from({ length: nRemote }, (_, i) => ({ id: 1000 + i, hue: [38, 200, 330, 120, 280][i % 5], created_at: new Date(Date.UTC(2026, 7, 31, 19, i)).toISOString() })), { rise: true });
      }
      while (wishPlan.length && P.clock >= wishPlan[0][0]) wishes.push(sky.addWish(wishPlan.shift()![1]));
      if (wishes[1] && P.clock >= gutterAt) sky.gutter(wishes[1]);
      sky.setLanterns(t);
      sky.draw(P.cam, anim ? look(t) : P.look, P.clock, P.dt);
      last = { t, cam: P.cam, clock: P.clock };
      if (label.isConnected) label.textContent = `t ${t.toFixed(3)}  clock ${P.clock.toFixed(2)}  in sky ${sky.count()}`;
    },
  };
}, { x: 2800, y: -300, zoom: 1.1, t: 0.8 });
