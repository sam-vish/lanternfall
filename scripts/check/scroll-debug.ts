import { chromium } from 'playwright';
const url = process.argv[2] ?? 'http://localhost:5173';
const b = await chromium.launch({ channel: 'chrome', headless: false });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errs: string[] = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.text()); });
await p.goto(url + '/'); await p.waitForTimeout(5000);
for (let i = 0; i < 4; i++) {
  await p.mouse.wheel(0, 1500); await p.waitForTimeout(900);
  console.log(await p.evaluate(() => { const lf = (window as any).__lf; return { y: scrollY, h: document.documentElement.scrollHeight, lenis: lf.scroll?.lenis?.progress, t: lf.scroll?.t, lastT: lf.t }; }));
}
console.log(errs);
await b.close();
