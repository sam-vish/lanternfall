// lite-look.ts — the live page (lite filters, after the page-mode optimisations) vs the full-quality render.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
mkdirSync('shots/07-lite', { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: false });
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
for (const t of ['0.24', '0.62']) for (const [name, q] of [['page', ''], ['full', '&hq']]) {
  await p.goto(`http://localhost:4173/?t=${t}${q}`); await p.waitForTimeout(4500);
  await p.screenshot({ path: `shots/07-lite/${name}-t${t}.png` });
}
await b.close();
