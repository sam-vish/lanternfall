// loader.ts — screenshots of the pencil loader as Ollo draws himself.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { serve } from '../serve.ts';
mkdirSync('shots/07-loader', { recursive: true });
const { url, close } = await serve();
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
p.goto(`${url}/`);
await p.waitForSelector('.loader svg', { state: 'attached', timeout: 20000 });
const t0 = Date.now();
for (const ms of [100, 350, 650, 950, 1300, 2600]) { await p.waitForTimeout(Math.max(0, ms - (Date.now() - t0))); await p.screenshot({ path: `shots/07-loader/l-${String(ms).padStart(4, '0')}.png` }); }
await b.close(); await close();
