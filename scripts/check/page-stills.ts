// page-stills.ts — real page-mode stills (lite path, no debug) at given t: node page-stills.ts out 0.03,0.06
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
const [out, ts] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: false });
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
for (const t of ts.split(',')) { await p.goto(`http://localhost:5173/?t=${t}`); await p.waitForTimeout(5000); await p.screenshot({ path: `${out}/t${t}.png` }); }
await b.close();
