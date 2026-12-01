// wish.ts — release 5 lanterns, reload, confirm they're in the sky and the count matches; then a failure.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { serve } from '../serve.ts';
const out = 'shots/06-wish';
mkdirSync(out, { recursive: true });
const { url, close } = await serve();
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await ctx.newPage();
const errs: string[] = []; p.on('pageerror', (e) => errs.push(e.message));
const count = () => p.evaluate(() => (document.querySelector('.copy-wish .counter .n') as HTMLElement).textContent);
const skyCount = () => p.evaluate(() => (window as any).__lf.world.lanterns.count());
await p.goto(`${url}/?t=0.91&nocooldown`);
await p.waitForFunction(() => !!(window as any).__lf?.wish);
await p.evaluate(() => localStorage.removeItem('lanternfall:local-lanterns'));
await p.reload(); await p.waitForFunction(() => !!(window as any).__lf?.wish); await p.waitForTimeout(1500);
console.log('start counter', await count(), 'sky', await skyCount());
const wishes = ['that grandma gets well', 'a dog named Biscuit', 'more summers like this one', 'to see the sea', 'that we stay friends'];
for (let i = 0; i < wishes.length; i++) {
  const inp = p.locator('sakuga-input input');
  await inp.click(); await inp.fill(wishes[i]);
  await p.locator('sakuga-button').click();
  if (i === 0) for (let k = 0; k < 8; k++) { await p.waitForTimeout(330); await p.screenshot({ path: `${out}/fold-${k}.png` }); }
  await p.waitForTimeout(3600);
}
console.log('after 5 counter', await count(), 'sky', await skyCount());
await p.screenshot({ path: `${out}/after5.png` });
await p.reload(); await p.waitForFunction(() => !!(window as any).__lf?.wish); await p.waitForTimeout(2000);
console.log('after reload counter', await count(), 'sky', await skyCount(), 'local rows', await p.evaluate(() => JSON.parse(localStorage.getItem('lanternfall:local-lanterns') || '[]').length));
await p.screenshot({ path: `${out}/after-reload.png` });
// failure
await p.goto(`${url}/?t=0.91&nocooldown&failrelease`); await p.waitForFunction(() => !!(window as any).__lf?.wish); await p.waitForTimeout(1200);
await p.locator('sakuga-input input').fill('this one will not make it'); await p.locator('sakuga-button').click();
await p.waitForTimeout(4200);
await p.screenshot({ path: `${out}/failed.png` });
console.log('failure note:', await p.evaluate(() => document.querySelector('.copy-wish .note')?.textContent));
console.log('errors', errs);
await b.close(); await close();
