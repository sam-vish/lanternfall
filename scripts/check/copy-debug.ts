import { chromium } from 'playwright';
import { serve } from '../serve.ts';
const { url, close } = await serve();
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errs: string[] = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto(`${url}/?t=0.24`); await p.waitForTimeout(3000);
console.log(await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-copy]')].map((e) => ({ id: e.dataset.copy, vis: e.style.visibility, op: e.style.opacity, tr: e.style.transform.slice(0, 50), mi: e.querySelectorAll('.mi').length, miT: (e.querySelector('.mi') as HTMLElement)?.style.transform }))));
console.log(errs);
await b.close(); await close();
