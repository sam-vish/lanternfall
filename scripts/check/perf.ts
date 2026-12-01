// perf.ts — frames per second per beat in a real (headed) Chrome tab, steady state and while scrolling.
//   node scripts/check/perf.ts [url] [--vp 1440x900] [--mobile]
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
const url = (args.find((a) => a.startsWith('http')) ?? 'http://localhost:4173').replace(/\/$/, '');
const mobile = args.includes('--mobile');
const [W, H] = (args[args.indexOf('--vp') + 1] && args.includes('--vp') ? args[args.indexOf('--vp') + 1] : mobile ? '390x844' : '1440x900').split('x').map(Number);
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: mobile ? 3 : 2, isMobile: mobile, hasTouch: mobile });
const p = await ctx.newPage();
const measure = (ms: number) => p.evaluate((ms) => new Promise<{ fps: number; p95: number; worst: number }>((res) => {
  const d: number[] = []; let last = performance.now(); const end = last + ms;
  const f = (now: number) => { d.push(now - last); last = now; if (now < end) requestAnimationFrame(f); else { d.sort((a, b) => a - b); res({ fps: +(1000 / (d.reduce((a, b) => a + b, 0) / d.length)).toFixed(1), p95: +d[Math.floor(d.length * 0.95)].toFixed(1), worst: +d[d.length - 1].toFixed(1) }); } };
  requestAnimationFrame(f);
}), ms);
const extra = args.find((a) => a.startsWith('q='))?.slice(2) ?? '';
const out: Record<string, unknown> = {};
for (const t of args.includes('--scroll-only') ? [] : [0.05, 0.24, 0.33, 0.42, 0.55, 0.62, 0.72, 0.8, 0.91, 1]) {
  await p.goto(`${url}/?t=${t}${extra ? '&' + extra : ''}`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1'); await p.waitForTimeout(1800);
  out[`still t=${t}`] = await measure(2500);
  console.log(`still t=${t}`, out[`still t=${t}`]);
}
// real scrolling through each stretch
await p.goto(`${url}/${extra ? '?' + extra : ''}`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1'); await p.waitForTimeout(3500);
const segs: Array<[number, number]> = [[0, 0.24], [0.24, 0.42], [0.42, 0.62], [0.62, 0.8], [0.8, 1]];
for (const [a, z] of segs) {
  await p.evaluate((a) => (window as any).__lf.scroll.goTo(a, 0.01), a); await p.waitForTimeout(1200);
  const m = measure(3000);
  await p.evaluate((z) => (window as any).__lf.scroll.goTo(z, 2.8), z);
  out[`scroll ${a}→${z}`] = await m;
  console.log(`scroll ${a}→${z}`, out[`scroll ${a}→${z}`]);
}
writeFileSync(`notes/perf-${mobile ? 'mobile' : `${W}x${H}`}${extra ? '-' + extra : ''}.json`, JSON.stringify(out, null, 1));
await b.close();
