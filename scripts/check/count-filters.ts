import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', headless: false });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
for (const q of ['t=0.24&nohoist', 't=0.24']) {
  await p.goto(`http://localhost:4173/?${q}`); await p.waitForTimeout(4000);
  console.log(q, await p.evaluate(() => {
    const out: Record<string, number> = {};
    document.querySelectorAll('svg.layer').forEach((s) => { const n = s.querySelectorAll('[filter]').length + [...s.querySelectorAll<HTMLElement>('*')].filter((e) => getComputedStyle(e).mask !== 'none' && getComputedStyle(e).mask !== '').length; if (n) out[s.getAttribute('class')!.split(' ')[1]] = n; });
    out.total = Object.values(out).reduce((a, b) => a + b, 0);
    out.paths = document.querySelectorAll('svg.layer path').length;
    return out;
  }));
}
await b.close();
