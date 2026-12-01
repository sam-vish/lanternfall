// interact.ts — click a townsperson, a lit window and the gulls on the real page; capture before/after crops.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { serve } from '../serve.ts';
const out = process.argv[2] || 'shots/04-interact';
mkdirSync(out, { recursive: true });
const { url, close } = await serve();
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const errs: string[] = [];
p.on('pageerror', (e) => errs.push(e.message));
await p.goto(`${url}/?t=0.24&debug&clock=2`);
await p.waitForFunction(() => document.documentElement.dataset.ready === '1');
await p.evaluate(() => (window as any).__step(0.5));
// a townsperson on screen
const person = await p.evaluate(() => {
  const ppl = (window as any).__lf.world.folk.people as Array<{ g: SVGGElement; kind: string }>;
  for (const q of ppl) { const r = q.g.getBoundingClientRect(); if (r.width > 4 && r.x > 50 && r.right < 1870 && r.y > 50) return { x: r.x + r.width / 2, y: r.y + r.height * 0.45, w: r.width, h: r.height, kind: q.kind }; }
  return null;
});
console.log('person', person);
if (person) {
  const clip = { x: Math.max(0, person.x - 120), y: Math.max(0, person.y - 140), width: 240, height: 220 };
  await p.screenshot({ path: `${out}/person-before.png`, clip });
  await p.mouse.click(person.x, person.y);
  for (const [i, s] of [[1, 0.4], [2, 0.5], [3, 0.8]] as const) { await p.evaluate((s) => (window as any).__step(s), s); await p.screenshot({ path: `${out}/person-${i}.png`, clip }); }
}
// a window
const win = await p.evaluate(() => {
  const ws = (window as any).__lf.world.town.windows as Array<{ el: SVGElement }>;
  for (const w of ws) { const r = w.el.getBoundingClientRect(); if (r.width > 10 && r.x > 300 && r.right < 1500 && r.y > 200 && r.bottom < 800) return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }
  return null;
});
console.log('window', win);
if (win) {
  const clip = { x: win.x - 110, y: win.y - 110, width: 220, height: 200 };
  await p.mouse.click(win.x, win.y);
  for (const [i, s] of [[1, 0.3], [2, 0.6], [3, 0.8], [4, 2.0]] as const) { await p.evaluate((s) => (window as any).__step(s), s); await p.screenshot({ path: `${out}/window-${i}.png`, clip }); }
}
console.log('errors', errs);
await b.close(); await close();
