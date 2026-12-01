// overlay.ts — on-screen type.
// Film mode (SPEC): only the LANTERNFALL title at the start and "Aug 31 · Lake Mirelle" at the end.
// (Page-mode copy placed in the scene, with landing motion, is added in prompts 04–05.)

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const sm = (e0: number, e1: number, x: number) => { const u = clamp((x - e0) / (e1 - e0)); return u * u * (3 - 2 * u); };

export interface FilmOverlay { draw(t: number, clock: number): void }

export function createFilmOverlay(root: HTMLElement): FilmOverlay {
  root.insertAdjacentHTML('beforeend', `
    <div class="film-title" aria-hidden="true">
      <h1>${[...'LANTERNFALL'].map((c, i) => `<span style="--i:${i}">${c}</span>`).join('')}</h1>
    </div>
    <div class="film-end" aria-hidden="true"><p>Aug 31 <span>·</span> Lake Mirelle</p></div>`);
  const title = root.querySelector<HTMLElement>('.film-title')!;
  const letters = [...title.querySelectorAll<HTMLElement>('span')];
  const end = root.querySelector<HTMLElement>('.film-end')!;
  return {
    draw(t, clock) {
      // title: letters settle in one by one during the opening hold, then lift away as the colour comes in
      const out = sm(0.035, 0.075, t);
      title.style.opacity = String(1 - out);
      title.style.transform = `translateY(${(-out * 24).toFixed(1)}px)`;
      letters.forEach((l, i) => {
        const u = sm(0.1 + i * 0.06, 0.55 + i * 0.06, clock);
        l.style.opacity = u.toFixed(3);
        l.style.transform = `translateY(${((1 - u) * 14).toFixed(1)}px)`;
      });
      const e = sm(0.965, 0.99, t);
      end.style.opacity = String(e);
      end.style.transform = `translateY(${((1 - e) * 10).toFixed(1)}px)`;
    },
  };
}

// ------------------------------------------------------------------ page motion (prompt 05, motion/specs.md)
import { gsap } from 'gsap';
import type { CopyLayer } from './copy.ts';

const EASE_RISE = 'cubic-bezier(0.165, 0.84, 0.44, 1)';
const EASE_LINE = 'cubic-bezier(0.25, 1, 0.5, 1)';
const EASE_ROLL = 'cubic-bezier(0.76, 0, 0.24, 1)';
const EASE_DROP = 'cubic-bezier(0.55, 0, 0.68, 0.53)';
const cb = (s: string) => { const m = s.match(/[\d.]+/g)!.map(Number); return (t: number) => bezier(m[0], m[1], m[2], m[3], t); };
function bezier(x1: number, y1: number, x2: number, y2: number, x: number): number {
  // solve x(t) = x by Newton, return y(t)
  let t = x;
  for (let i = 0; i < 8; i++) { const cx = 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3 - x; const d = 3 * x1 * (1 - t) ** 2 + 6 * (x2 - x1) * t * (1 - t) + 3 * (1 - x2) * t * t; if (Math.abs(d) < 1e-6) break; t -= cx / d; t = Math.max(0, Math.min(1, t)); }
  return 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
}
const E = { rise: cb(EASE_RISE), line: cb(EASE_LINE), roll: cb(EASE_ROLL), drop: cb(EASE_DROP) };

/** M1: split into masked units (letters for the title, words otherwise). */
function split(el: HTMLElement, letters: boolean) {
  if (el.dataset.splitDone) return;
  el.dataset.splitDone = '1';
  const text = el.textContent ?? '';
  const units = letters ? [...text] : text.split(/(\s+)/);
  el.innerHTML = units.map((u) => (/^\s+$/.test(u) ? u : `<span class="mw"><span class="mi">${u.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span></span>`)).join('');
}

export interface Motion { playIn(id: string): void; playOut(id: string): void; replay(): void }

export function attachMotion(copy: CopyLayer, banner?: { text: SVGTextElement }): Motion {
  const state = new Map<string, 'in' | 'out'>();
  const tls = new Map<string, gsap.core.Timeline>();
  copy.els.forEach((el) => {
    el.querySelectorAll<HTMLElement>('[data-split]').forEach((s) => split(s, s.tagName === 'H1'));
    const mi = el.querySelectorAll('.mi'), ln = el.querySelectorAll('[data-line]');
    if (mi.length) gsap.set(mi, { yPercent: 105 });
    if (ln.length) gsap.set(ln, { y: '0.55em', opacity: 0 });
  });
  const playIn = (id: string) => {
    const el = copy.els.get(id); if (!el) return;
    tls.get(id)?.kill();
    el.style.opacity = '1';
    const tl = gsap.timeline();
    const heads = [...el.querySelectorAll<HTMLElement>('[data-split]')];
    let at = 0;
    heads.forEach((h) => {
      const isTitle = h.tagName === 'H1';
      const units = [...h.querySelectorAll('.mi')];
      // group words by rendered line so each line starts 0.28 s after the previous (R1)
      let lastTop = -1, line = -1;
      units.forEach((u, i) => {
        const top = Math.round((u.parentElement as HTMLElement).offsetTop);
        if (top !== lastTop) { line++; lastTop = top; }
        tl.to(u, { yPercent: 0, duration: 0.95, ease: E.rise }, at + line * 0.28 + i * (isTitle ? 0.05 : 0.07) - line * 0.0);
      });
      at += 0.35;
    });
    tl.fromTo(el, { scale: 0.97 }, { scale: 1, duration: 1.0, ease: 'expo.out' }, 0);
    const lines = el.querySelectorAll('[data-line]');
    if (lines.length) tl.to(lines, { y: 0, opacity: 1, duration: 0.72, ease: E.line, stagger: 0.1 }, at + 0.2);
    tls.set(id, tl);
  };
  const playOut = (id: string) => {
    const el = copy.els.get(id); if (!el) return;
    tls.get(id)?.kill();
    const tl = gsap.timeline({ onComplete: () => { el.style.opacity = '0'; } });
    const mi = el.querySelectorAll('.mi'), ln = el.querySelectorAll('[data-line]');
    if (mi.length) tl.to(mi, { yPercent: 105, duration: 0.45, ease: E.drop, stagger: 0.03 }, 0);
    if (ln.length) tl.to(ln, { y: '0.4em', opacity: 0, duration: 0.35, ease: E.drop, stagger: 0.05 }, 0);
    tls.set(id, tl);
  };
  copy.onShow = (id, el, shown) => {
    const s = state.get(id) ?? 'out';
    if (shown > 0.6 && s === 'out') { state.set(id, 'in'); playIn(id); }
    else if (shown < 0.4 && s === 'in') { state.set(id, 'out'); playOut(id); }
    if (shown <= 0.001 && s === 'out') el.style.opacity = '0';
  };
  // M4: the banner headline is painted in, left to right
  let brush = () => {};
  if (banner) {
    let bs: 'in' | 'out' = 'out';
    const t = banner.text;
    brush = () => { const p = { v: 100 }; t.style.clipPath = 'inset(-20% 100% -20% 0)'; gsap.to(p, { v: 0, duration: 1.1, ease: cb('cubic-bezier(0.22, 1, 0.36, 1)'), onUpdate: () => { t.style.clipPath = `inset(-20% ${p.v.toFixed(1)}% -20% 0)`; } }); };
    t.style.clipPath = 'inset(-20% 100% -20% 0)';
    const watch = () => {
      const o = parseFloat(t.style.opacity || '0');
      if (o > 0.6 && bs === 'out') { bs = 'in'; brush(); }
      else if (o < 0.4 && bs === 'in') { bs = 'out'; t.style.clipPath = 'inset(-20% 100% -20% 0)'; }
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  }
  const replay = () => { state.forEach((v, id) => { if (v === 'in') playIn(id); }); if (banner && parseFloat(banner.text.style.opacity || '0') > 0.6) brush(); };
  return { playIn, playOut, replay };
}

/** M3: the counter ticks up digit by digit, each column rolling to its new value (R5's roll). */
export function odometer(el: HTMLElement) {
  let current = '';
  return (n: number) => {
    const s = n.toLocaleString('en-US');
    if (s === current) return;
    // build columns for each char
    if (!el.dataset.odo || s.length !== current.length) {
      el.dataset.odo = '1';
      el.innerHTML = [...s].map((c) => /\d/.test(c) ? `<span class="od"><span class="odc">${'0123456789'.split('').map((d) => `<span>${d}</span>`).join('')}</span></span>` : `<span class="ods">${c}</span>`).join('');
      [...el.querySelectorAll<HTMLElement>('.odc')].forEach((col, i) => { const d = +s.replace(/,/g, '')[i]; gsap.set(col, { yPercent: -d * 10 }); });
      current = s;
      return;
    }
    const cols = [...el.querySelectorAll<HTMLElement>('.odc')];
    const digits = s.replace(/,/g, '');
    const old = current.replace(/,/g, '');
    cols.forEach((col, i) => {
      if (digits[i] === old[i]) return;
      const place = cols.length - 1 - i;
      gsap.to(col, { yPercent: -(+digits[i]) * 10, duration: 0.42, ease: E.roll, delay: place * 0.05 });
    });
    current = s;
  };
}
export { EASE_ROLL };
