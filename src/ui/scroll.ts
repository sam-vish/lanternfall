// scroll.ts — the page plays the film with the scroll. Lenis smooths the wheel, GSAP ScrollTrigger
// scrubs story t (scrolling down plays forward, up rewinds), and a reader who stops near a landing
// is eased onto it (never left between: copy is only ever fully shown or hidden when at rest).
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SNAPS } from '../story/beats.ts';

gsap.registerPlugin(ScrollTrigger);

export const SNAP_R = 0.045;

export interface ScrollT { readonly t: number; lenis: Lenis; goTo(t: number, duration?: number): void }

export function createScroll(scroller: HTMLElement, opts: { reduced: boolean }): ScrollT {
  scroller.style.height = '2600vh';
  const lenis = new Lenis({ lerp: opts.reduced ? 1 : 0.07, wheelMultiplier: 0.6, touchMultiplier: 0.8, smoothWheel: !opts.reduced });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);

  const proxy = { t: 0 };
  gsap.to(proxy, { t: 1, ease: 'none', scrollTrigger: { trigger: scroller, start: 'top top', end: 'bottom bottom', scrub: opts.reduced ? true : 0.35 } });

  const maxY = () => document.documentElement.scrollHeight - innerHeight;
  const goTo = (t: number, duration = 1.1) => lenis.scrollTo(t * maxY(), { duration, easing: (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2), lock: false });

  // snap: after the reader rests for a moment, ease forward onto a landing just ahead (never pull back)
  let idle: number | undefined, snapping = false, lastP = 0, dir = 1;
  const settle = () => {
    const p = lenis.progress || 0;
    if (p < 0.004) return;
    let best = -1, bd = 1;
    for (const s of SNAPS) {
      if (s === 0) continue;
      // nearest landing either way (so text is never left half-faded), but never the very top
      const d = Math.abs(s - p) - (Math.sign(s - p) === dir ? 0.004 : 0); // slight preference for the way you were going
      if (d < bd) { bd = Math.abs(s - p); best = s; }
    }
    if (best >= 0 && bd > 0.0008 && bd < SNAP_R) { snapping = true; goTo(best, 0.7 + bd * 16); setTimeout(() => (snapping = false), 1500); }
  };
  lenis.on('scroll', () => {
    const p = lenis.progress || 0;
    if (Math.abs(p - lastP) > 1e-5 && !snapping) dir = p > lastP ? 1 : -1;
    lastP = p;
    clearTimeout(idle);
    if (!snapping) idle = window.setTimeout(settle, 220);
  });

  // keyboard: arrows / page keys jump landing to landing
  addEventListener('keydown', (e) => {
    const k = e.key;
    if (!['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', ' '].includes(k)) return;
    if ((e.target as HTMLElement)?.closest?.('input,textarea,[contenteditable]')) return;
    e.preventDefault();
    const p = lenis.progress || 0, down = k === 'ArrowDown' || k === 'PageDown' || (k === ' ' && !e.shiftKey);
    const next = down ? SNAPS.find((s) => s > p + 0.004) : [...SNAPS].reverse().find((s) => s < p - 0.004);
    if (next !== undefined) goTo(next, 1.6);
  });

  return { get t() { return proxy.t; }, lenis, goTo };
}
