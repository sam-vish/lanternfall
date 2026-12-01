// path.ts — print Ollo's path, swim blend and camera at key story t values.
import { story, _olloAt } from '../../src/story/timeline.ts';
import { filmS } from '../../src/story/beats.ts';
for (const t of [0, 0.12, 0.2, 0.24, 0.3, 0.335, 0.37, 0.405, 0.42, 0.46, 0.5, 0.52, 0.54, 0.556, 0.58, 0.62, 0.7, 0.8, 0.86, 0.95, 1]) {
  const S = story(t), o = S.ollo, p = _olloAt(t);
  console.log(`t=${t.toFixed(3)} s=${filmS(t).toFixed(2)} ollo x=${o.x.toFixed(1)} y=${o.y.toFixed(1)} ${o.mode} swim=${(o.swim ?? 0).toFixed(2)} go=${p.go.toFixed(2)} basket=${o.basket.toFixed(1)} | cam x=${S.cam.x.toFixed(0)} y=${S.cam.y.toFixed(0)} z=${S.cam.zoom.toFixed(2)}`);
}
