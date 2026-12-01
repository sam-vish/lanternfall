import { chromium } from 'playwright';
const t = process.argv[2] ?? '0.24';
const b = await chromium.launch({ channel: 'chrome', headless: false });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto(`http://localhost:4173/?t=${t}`); await p.waitForTimeout(5000);
console.log(await p.evaluate(() => new Promise((res) => {
  const counts: Record<string, number> = {}; let frames = 0;
  const mo = new MutationObserver((l) => { for (const m of l) { const layer = (m.target as Element).closest?.('svg.layer')?.getAttribute('class')?.split(' ')[1] ?? 'html'; const k = `${layer} ${m.attributeName}${(m.target as Element).closest('[filter]') ? ' (in filter)' : ''}`; counts[k] = (counts[k] ?? 0) + 1; } });
  mo.observe(document.body, { subtree: true, attributes: true });
  const f = () => { frames++; if (frames < 60) requestAnimationFrame(f); else { mo.disconnect(); const out = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${(v / 60).toFixed(1)}/frame  ${k}`); res(out); } };
  requestAnimationFrame(f);
})));
await b.close();
