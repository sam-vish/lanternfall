// motion-rec.ts — deterministic frame strips of our page motions: GSAP's global timeline is paused and
// stepped 1/30 s per screenshot (like the skill's __step capture), so CPU load can't drop frames.
import { chromium } from 'playwright';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { serve } from '../serve.ts';
const out = 'motion/ours';
mkdirSync(out, { recursive: true });
const { url, close } = await serve();
const b = await chromium.launch();
type Job = { name: string; t: number; clip: { x: number; y: number; width: number; height: number }; frames: number; act?: string };
const only = process.argv[2];
const jobs0: Job[] = [
  { name: 'l1', t: 0.24, clip: { x: 680, y: 150, width: 770, height: 200 }, frames: 36 },
  { name: 'banner', t: 0.42, clip: { x: 640, y: 330, width: 640, height: 180 }, frames: 36 },
  { name: 'l2info', t: 0.42, clip: { x: 760, y: 60, width: 520, height: 170 }, frames: 36 },
  { name: 'counter', t: 0.91, clip: { x: 560, y: 260, width: 320, height: 80 }, frames: 24, act: 'roll' },
];
const jobs = only ? jobs0.filter((j) => j.name === only) : jobs0;
for (const j of jobs) {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  // freeze GSAP before any copy plays: pause the global timeline as soon as it exists
  await p.goto(`${url}/?t=${j.t}&debug&clock=2`);
  await p.waitForFunction(() => !!(window as any).__lf?.gsap && document.documentElement.dataset.ready === '1');
  await p.evaluate(() => document.fonts.ready);
  if (j.act === 'roll') { await p.waitForFunction(() => !!(window as any).__lf?.wish); await p.waitForTimeout(600); }
  await p.evaluate((act) => {
    const lf = (window as any).__lf, g = lf.gsap;
    g.globalTimeline.pause();
    (window as any).__g0 = g.globalTimeline.time();
    if (act === 'roll') lf.wish.setCount(4812);
    else { // replay this landing's motion from the start on the paused clock
      const ids = [...document.querySelectorAll<HTMLElement>('[data-copy]')].filter((e) => e.style.visibility === 'visible');
      ids.forEach((e) => { e.querySelectorAll('.mi').forEach((m) => g.set(m, { yPercent: 105 })); e.querySelectorAll('[data-line]').forEach((m) => g.set(m, { y: '0.55em', opacity: 0 })); });
      lf.motion?.replay?.();
    }
    lf.world.__step?.(0);
  }, j.act ?? '');
  if (j.act === 'roll') { const r = await p.evaluate(() => { const b = document.querySelector('.copy-wish .counter')!.getBoundingClientRect(); return { x: b.x - 10, y: b.y - 8, width: b.width + 20, height: b.height + 16 }; }); j.clip = r; }
  const dir = join(out, j.name); mkdirSync(dir, { recursive: true });
  for (let i = 0; i < j.frames; i++) {
    await p.evaluate((i) => { const g = (window as any).__lf.gsap; g.globalTimeline.time((window as any).__g0 + i / 30, false); }, i);
    await p.screenshot({ path: join(dir, `f${String(i).padStart(3, '0')}.png`), clip: j.clip });
  }
  await p.close();
  console.log(j.name, j.frames);
}
await b.close(); await close();
