// perf-exp.ts — where does the frame time go? Same frozen t with filters selectively disabled.
import { chromium } from 'playwright';
const url = 'http://localhost:4173';
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--disable-renderer-backgrounding'] });
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
const css: Record<string, string> = {
  base: '',
  noFilters: '[filter], .wash, .inkl, g { filter: none !important; }',
  noWash: '.wash { filter: none !important; } g[filter*="wash"] { filter: none !important; }',
  noInk: '.inkl { filter: none !important; } g[filter*="ink"] { filter: none !important; }',
  noChars: 'svg.layer-chars { display: none !important; }',
  noTown: 'svg.layer-town, svg.layer-townBack { display: none !important; }',
  noSky: 'svg.layer-skyObjs, svg.layer-skyHigh { display: none !important; }',
  noCharFilters: 'svg.layer-chars [filter] { filter: none !important; }',
};
for (const t of [0.24]) for (const [name, rule] of Object.entries(css)) {
  if (name === 'dpr1') { await p.close(); } 
  const page = name === 'dpr1' ? await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage() : p;
  await page.goto(`${url}/?t=${t}`); await page.waitForFunction(() => document.documentElement.dataset.ready === '1');
  if (rule) await page.addStyleTag({ content: rule });
  await page.waitForTimeout(2500);
  const r = await page.evaluate(() => new Promise<string>((res) => { const d: number[] = []; let last = performance.now(); const end = last + 2000; const f = (n: number) => { d.push(n - last); last = n; if (n < end) requestAnimationFrame(f); else res((1000 / (d.reduce((a, b) => a + b, 0) / d.length)).toFixed(1)); }; requestAnimationFrame(f); }));
  console.log(`t=${t} ${name}: ${r} fps`);
  if (name === 'dpr1') break;
}
await b.close();
