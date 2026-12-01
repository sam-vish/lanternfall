import { chromium } from 'playwright';
const b = await chromium.launch({ channel: 'chrome', headless: false });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
for (const t of ['0.05', '0.24', '0.62', '0.8', '1']) {
  await p.goto(`http://localhost:4173/?t=${t}&prof`); await p.waitForTimeout(4500);
  console.log(t, JSON.stringify(await p.evaluate(() => (window as any).__prof())));
}
await b.close();
