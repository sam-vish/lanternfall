// perf-metrics.ts — main-thread cost per frame (CDP Performance metrics) at a frozen t.
import { chromium } from 'playwright';
const t = process.argv[2] ?? '0.24';
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--disable-renderer-backgrounding'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const p = await ctx.newPage();
const cdp = await ctx.newCDPSession(p);
await cdp.send('Performance.enable');
await p.goto(`http://localhost:4173/?t=${t}`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1'); await p.waitForTimeout(3000);
const get = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m: any) => [m.name, m.value]));
const a = await get();
const frames = await p.evaluate(() => new Promise<number>((res) => { let n = 0; const end = performance.now() + 3000; const f = (x: number) => { n++; if (x < end) requestAnimationFrame(f); else res(n); }; requestAnimationFrame(f); }));
const z = await get();
const per = (k: string) => (((z[k] - a[k]) * 1000) / frames).toFixed(2);
console.log(`t=${t} frames in 3s: ${frames} (${(frames / 3).toFixed(1)} fps) | per frame ms: task ${per('TaskDuration')} script ${per('ScriptDuration')} style ${per('RecalcStyleDuration')} layout ${per('LayoutDuration')}`);
await b.close();
