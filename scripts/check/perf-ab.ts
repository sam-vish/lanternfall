// perf-ab.ts — compare query variants at the same t in a real tab: node perf-ab.ts 0.24 "" "hoist"
import { chromium } from 'playwright';
const [tArg, ...variants] = process.argv.slice(2);
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--disable-renderer-backgrounding'] });
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
for (const t of tArg.split(',')) for (const v of variants) for (let rep = 0; rep < 2; rep++) {
  await p.goto(`http://localhost:4173/?t=${t}${v ? '&' + v : ''}`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1'); await p.waitForTimeout(3000);
  const r = await p.evaluate(() => new Promise<string>((res) => { const d: number[] = []; let last = performance.now(); const end = last + 2500; const f = (n: number) => { d.push(n - last); last = n; if (n < end) requestAnimationFrame(f); else res((1000 / (d.reduce((a, b) => a + b, 0) / d.length)).toFixed(1)); }; requestAnimationFrame(f); }));
  console.log(`t=${t} [${v || 'base'}] ${r} fps`);
}
await b.close();
