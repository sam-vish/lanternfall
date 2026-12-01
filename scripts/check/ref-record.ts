// ref-record.ts — record a reference site: the intro, a full scroll top to bottom with reader pauses,
// then hovering its main buttons and links. Output: motion/ref/ref.webm + 30 fps frames + an event log
// (ms since start → what happened) so animations can be measured frame by frame.
//   node scripts/check/ref-record.ts https://cuberto.com
import { chromium } from 'playwright';
import { mkdirSync, rmSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const site = process.argv[2] || 'https://cuberto.com';
const out = 'motion/ref';
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'frames'), { recursive: true });
const W = 1440, H = 900;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: out, size: { width: W, height: H } } });
const page = await ctx.newPage();
const t0 = Date.now();
const log: Array<[number, string]> = [];
const mark = (s: string) => log.push([Date.now() - t0, s]);
mark('goto');
await page.goto(site, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(5000); mark('intro done');
// dismiss cookie banners if any
for (const sel of ['button:has-text("Accept")', 'button:has-text("OK")', 'button:has-text("Got it")']) { const b = page.locator(sel).first(); if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); mark('cookie ' + sel); } }
await page.mouse.move(W / 2, H / 2);
let last = -1, n = 0;
for (;;) {
  await page.mouse.wheel(0, 120); n++;
  await page.waitForTimeout(70);
  if (n % 10 === 0) { mark(`pause y=${await page.evaluate(() => scrollY)}`); await page.waitForTimeout(1300); }
  const y = await page.evaluate(() => scrollY);
  if (y === last && n > 30) break;
  last = y;
  if (n > 900) break;
}
mark('bottom');
await page.waitForTimeout(1500);
await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(2500); mark('top again');
// hover the main links and buttons near the top
const targets = await page.evaluate(() => [...document.querySelectorAll('a, button')].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, text: (e.textContent || '').trim().slice(0, 30) }; }).filter((r) => r.w > 20 && r.h > 10 && r.y > 0 && r.y < innerHeight && r.x > 0 && r.x < innerWidth).slice(0, 8));
for (const tg of targets) {
  await page.mouse.move(tg.x - 120, tg.y + 60, { steps: 4 }); await page.waitForTimeout(300);
  mark(`hover "${tg.text}"`);
  await page.mouse.move(tg.x, tg.y, { steps: 12 }); await page.waitForTimeout(1100);
  await page.mouse.move(tg.x + 140, tg.y + 80, { steps: 8 }); await page.waitForTimeout(700);
}
mark('end');
await page.close(); await ctx.close(); await browser.close();
const vid = readdirSync(out).find((f) => f.endsWith('.webm'))!;
renameSync(join(out, vid), join(out, 'ref.webm'));
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(out, 'ref.webm'), '-vf', 'fps=30', join(out, 'frames', 'f%05d.png')]);
writeFileSync(join(out, 'log.json'), JSON.stringify({ site, targets, log }, null, 1));
console.log(`recorded ${site}: ${readdirSync(join(out, 'frames')).length} frames at 30 fps`);
