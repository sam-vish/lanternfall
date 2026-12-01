// beat1-scroll.ts — real wheel scroll through beat 1 in headed Chrome; screenshot every few steps.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const out = process.argv[3] ?? 'shots/09-beat1'; mkdirSync(out, { recursive: true });
const [W, H] = (process.argv[2] ?? '1440x790').split('x').map(Number);
const b = await chromium.launch({ channel: 'chrome', headless: false });
const p = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2 })).newPage();
const errs: string[] = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://localhost:5173/'); await p.waitForTimeout(6000);
await p.mouse.move(W / 2, H / 2);
for (let i = 0; i < 15; i++) {
  for (let k = 0; k < 4; k++) { await p.mouse.wheel(0, 120); await p.waitForTimeout(40); }
  await p.waitForTimeout(60);
  const t = await p.evaluate(() => (window as any).__lf.t as number);
  await p.screenshot({ path: `${out}/s${String(i).padStart(2, '0')}-t${t.toFixed(3)}.png` });
}
console.log(errs);
await b.close();
