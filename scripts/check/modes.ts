// modes.ts — sanity check: wheel scrolling drives t in page mode; time drives t in film mode.
import { chromium } from 'playwright';
import { serve } from '../serve.ts';
const { url, close } = await serve();
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto(url + '/'); await p.waitForTimeout(1500);
for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, 1500); await p.waitForTimeout(400); console.log('page t =', (await p.evaluate(() => (window as any).__lf.t)).toFixed(3)); }
await p.goto(url + '/?mode=film'); await p.waitForTimeout(3000); console.log('film t after ~3s =', await p.evaluate(() => (window as any).__lf.t));
await b.close(); await close();
