// shots.ts — stills at every beat for three viewports, plus a contact sheet per viewport.
//   npm run shots                       t = 0, 0.1 … 1.0 (+ landings) at 1440x900, 1920x1080, 390x844
//   npm run shots -- --t 0.62,0.8       only these t
//   npm run shots -- --vp 1920x1080     only this viewport
//   npm run shots -- --out shots/r2     output folder (default shots/latest)
//   npm run shots -- --q "view=chars"   extra query
import { chromium } from 'playwright';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { serve } from './serve.ts';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const ts = opt('t', '0,0.1,0.2,0.24,0.3,0.4,0.42,0.5,0.6,0.62,0.7,0.8,0.9,0.91,1').split(',').map(Number);
const vps = opt('vp', '1440x900,1920x1080,390x844').split(',').map((s) => s.split('x').map(Number) as [number, number]);
const out = opt('out', 'shots/latest');
const extra = opt('q', '');
const clock = opt('clock', '2');

const { url, close } = await serve();
const browser = await chromium.launch();
const errors: string[] = [];
try {
  for (const [w, h] of vps) {
    const dir = join(out, `${w}x${h}`);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => errors.push(`${w}x${h}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`${w}x${h}: ${m.text()}`); });
    for (const t of ts) {
      await page.goto(`${url}/?t=${t}&debug&clock=${clock}${extra ? '&' + extra : ''}`);
      await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 30000 });
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => window.__step?.(0.6));
      await page.waitForTimeout(1500); // let landing text motion finish
      await page.screenshot({ path: join(dir, `t${t.toFixed(2)}.png`) });
    }
    await page.close();
    // contact sheet
    const cols = 5, tw = w > h ? 384 : 156;
    try {
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-pattern_type', 'glob', '-i', join(dir, 't*.png'),
        '-vf', `scale=${tw}:-1,tile=${cols}x${Math.ceil(ts.length / cols)}:padding=4:color=white`, '-frames:v', '1', '-update', '1', join(out, `sheet-${w}x${h}.png`)]);
    } catch (e) { console.warn('contact sheet failed', (e as Error).message); }
    console.log(`${w}x${h}: ${ts.length} shots → ${dir}`);
  }
} finally {
  await browser.close();
  await close();
}
if (errors.length) { console.error('page errors:\n' + [...new Set(errors)].join('\n')); process.exit(2); }
