// og.ts — render the Open Graph image from beat 5 (t = 0.8, the full lantern sky) at build time.
// Runs after `vite build`: serves dist/ with vite preview, screenshots 1200×630, writes dist/og.png.
// This is the only raster file in dist/, made by the page's own code; the page itself never loads it.
import { chromium } from 'playwright';
import { preview } from 'vite';
try {
const server = await preview({ preview: { port: 4321, strictPort: false }, logLevel: 'warn' });
const url = (server.resolvedUrls?.local[0] ?? 'http://localhost:4321/').replace(/\/$/, '');
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await p.goto(`${url}/?t=0.8&debug&clock=6`);
await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 60000 });
await p.evaluate(() => document.fonts.ready);
await p.evaluate(() => (window as any).__step?.(0.5));
await p.waitForTimeout(1800);
await p.screenshot({ path: 'dist/og.png' });
await b.close();
await new Promise<void>((r) => server.httpServer.close(() => r()));
console.log('og: dist/og.png');
} catch (e) {
  // e.g. no Chromium on the build machine: the site still builds; og:image is then missing, not broken
  console.warn('og: skipped —', (e as Error).message.split('\n')[0]);
}
