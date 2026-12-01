// perf-quick.ts — fps at a few frozen t values in a real headed Chrome tab.
import { chromium } from 'playwright';
const url = (process.argv[2] ?? 'http://localhost:4173').replace(/\/$/, '');
const ts = (process.argv[3] ?? '0.02,0.24,0.62,0.8').split(',').map(Number);
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })).newPage();
for (const t of ts) {
  await p.goto(`${url}/?t=${t}`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1'); await p.waitForTimeout(2500);
  const r = await p.evaluate(() => new Promise<string>((res) => { const d: number[] = []; let last = performance.now(); const end = last + 2500; const f = (n: number) => { d.push(n - last); last = n; if (n < end) requestAnimationFrame(f); else { d.sort((a, b) => a - b); res(`fps ${(1000 / (d.reduce((a, b) => a + b, 0) / d.length)).toFixed(1)} p95 ${d[Math.floor(d.length * 0.95)].toFixed(0)}ms`); } }; requestAnimationFrame(f); }));
  console.log(`t=${t}`, r);
}
await b.close();
