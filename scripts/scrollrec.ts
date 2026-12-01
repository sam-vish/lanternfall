// scrollrec.ts — a real wheel scroll, top to bottom, recorded for review.
//   npm run scrollrec [-- --vp 1440x900 --out shots/scrollrec --step 120 --pause 900]
// Records the page with Playwright's screen recorder while wheel events scroll it in small steps
// (pausing now and then like a reader, so snapping is exercised), then extracts frames at 20 fps
// and builds a contact sheet. Also logs t, and the copy opacity per frame, to spot half-faded text.
import { chromium } from 'playwright';
import { mkdirSync, rmSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { serve } from './serve.ts';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const [W, H] = opt('vp', '1440x900').split('x').map(Number);
const out = opt('out', 'shots/scrollrec');
const step = +opt('step', '110');       // px per wheel event
const pauseEvery = +opt('every', '9');  // wheel events between reader pauses
const pause = +opt('pause', '1100');    // ms

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'frames'), { recursive: true });
const { url, close } = await serve();
const browser = await chromium.launch({ channel: 'chrome', headless: !args.includes('--headed'), args: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: out, size: { width: W, height: H } } });
const page = await ctx.newPage();
const log: Array<{ ms: number; t: number; copy: number; y: number }> = [];
await page.goto(`${url}/`);
await page.waitForFunction(() => document.documentElement.dataset.ready === '1');
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(1500);
await page.mouse.move(W / 2, H / 2);
const t0 = Date.now();
const sample = async () => {
  const s = await page.evaluate(() => {
    const lf = (window as unknown as { __lf?: { t?: number } }).__lf;
    const copies = [...document.querySelectorAll<HTMLElement>('[data-copy]')].map((e) => +getComputedStyle(e).opacity);
    return { t: lf?.t ?? -1, copy: copies.length ? Math.max(...copies) : -1, y: scrollY };
  });
  log.push({ ms: Date.now() - t0, ...s });
};
let n = 0;
for (;;) {
  const before = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, step);
  await page.waitForTimeout(60);
  await sample();
  if (++n % pauseEvery === 0) { await page.waitForTimeout(pause); await sample(); }
  const after = await page.evaluate(() => scrollY);
  if (after === before && n > 20) { await page.waitForTimeout(1500); break; }
  if (n > 2000) break;
}
await page.close();
await ctx.close();
await browser.close();
await close();
const vid = readdirSync(out).find((f) => f.endsWith('.webm'));
if (vid) {
  renameSync(join(out, vid), join(out, 'scroll.webm'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(out, 'scroll.webm'), '-vf', 'fps=20', '-q:v', '4', join(out, 'frames', 'f%05d.jpg')]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(out, 'scroll.webm'), '-vf', 'fps=1,scale=320:-1,tile=8x8:padding=3:color=white', '-frames:v', '1', '-update', '1', join(out, 'sheet.png')]);
}
writeFileSync(join(out, 'log.json'), JSON.stringify(log, null, 1));
// half-shown text check: copy opacity strictly between 0.05 and 0.95 while the reader is paused
const bad = log.filter((e, i) => i > 0 && e.y === log[i - 1].y && e.copy > 0.05 && e.copy < 0.95);
console.log(`recorded ${n} wheel steps; frames → ${out}/frames; sheet → ${out}/sheet.png; paused-with-half-text samples: ${bad.length}`);
