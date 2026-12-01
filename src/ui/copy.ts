// copy.ts — the information surface. The copy is not a card on top of the scene: each block is
// anchored to a point *in the world* at a parallax depth (sky, banner, night sky), so it drifts
// with the drawing as you scroll and settles exactly where the drawing leaves room at its landing.
//
// Visibility is a pure function of distance to the block's landing t: fully shown within ±FULL,
// gone beyond ±FADE. The page snaps onto a landing from anywhere within ±SNAP_R (> FADE), so a
// reader who stops scrolling never sees half-faded text.
import type { Stack } from '../scene/layers.ts';
import { story } from '../story/timeline.ts';

export const FULL = 0.012, FADE = 0.042;

export interface CopyBlock {
  id: string;
  landing: number;
  depth: number;
  /** where it sits on screen (fractions) when the camera is on the landing: landscape / portrait */
  at: [number, number]; atP: [number, number];
  html: string;
  cls?: string;
  /** only on this orientation (the banner holds the L2 headline on landscape; portrait is too narrow) */
  only?: 'portrait' | 'landscape';
  /** visible window override: [fullFrom, fullTo] in t (beat-1 title, footer) */
  span?: [number, number];
}

export const COPY: CopyBlock[] = [
  { id: 'title', landing: 0, depth: 0.05, at: [0.5, 0.17], atP: [0.5, 0.12], span: [0, 0.018], cls: 'copy-title',
    html: `<h1 data-split>LANTERNFALL</h1><p class="lede" data-line>Every pixel on this page is drawn in code.</p><p class="hint" data-line>scroll to begin <span>↓</span></p>` },
  { id: 'l1', landing: 0.24, depth: 0.3, at: [0.74, 0.2], atP: [0.5, 0.11], cls: 'copy-sky',
    html: `<h2 data-split>One night a year, the whole town lets go.</h2><p class="info" data-line>Aug 31 · Lake Mirelle</p>` },
  { id: 'l2head', landing: 0.42, depth: 0.5, at: [0.5, 0.1], atP: [0.5, 0.07], only: 'portrait', cls: 'copy-sky',
    html: `<h2 data-split>Every house writes one wish.</h2>` },
  { id: 'l2info', landing: 0.42, depth: 0.5, at: [0.7, 0.66], atP: [0.5, 0.2], cls: 'copy-sky copy-small',
    html: `<p class="info" data-line>Music on the docks from 7pm.</p><p class="info" data-line>Food stalls all night.</p><p class="info" data-line>Release at midnight.</p>` },
  { id: 'l3', landing: 0.62, depth: 0.14, at: [0.27, 0.2], atP: [0.5, 0.13], cls: 'copy-sky copy-dusk',
    html: `<h2 data-split>Ollo carries them across.</h2>` },
  { id: 'l4', landing: 0.8, depth: 0.08, at: [0.5, 0.2], atP: [0.5, 0.16], cls: 'copy-sky copy-night',
    html: `<h2 data-split>And at midnight, the sky fills up.</h2>` },
  { id: 'wish', landing: 0.91, depth: 0.06, at: [0.5, 0.2], atP: [0.5, 0.17], span: [0.895, 0.93], cls: 'copy-sky copy-night copy-wish', html: '' },
  { id: 'footer', landing: 1, depth: 0.5, at: [0.5, 0.2], atP: [0.5, 0.16], span: [0.985, 1], cls: 'copy-sky copy-night copy-footer',
    html: `<p class="made" data-line>Made entirely in code. No images, no models, no video.</p><p class="info" data-line>Aug 31 · Lake Mirelle</p>` },
];

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const sm = (e0: number, e1: number, x: number) => { const u = clamp((x - e0) / (e1 - e0)); return u * u * (3 - 2 * u); };

/** 0…1 how shown a block is at t. */
export function shownAt(b: CopyBlock, t: number): number {
  if (b.span) {
    const [a, z] = b.span;
    if (t >= a && t <= z) return 1;
    const d = t < a ? a - t : t - z;
    return 1 - sm(0, FADE - FULL, d);
  }
  return 1 - sm(FULL, FADE, Math.abs(t - b.landing));
}

export interface CopyLayer {
  els: Map<string, HTMLElement>;
  draw(t: number): void;
  /** for the motion layer (prompt 05): called with each block's shown amount when it changes */
  onShow?: (id: string, el: HTMLElement, shown: number) => void;
}

export function createCopy(root: HTMLElement, stack: Stack): CopyLayer {
  const els = new Map<string, HTMLElement>();
  const anchors = new Map<string, [number, number]>();
  for (const b of COPY) {
    const el = document.createElement('div');
    el.className = `copy ${b.cls ?? ''}`;
    el.dataset.copy = b.id;
    el.innerHTML = b.html;
    root.appendChild(el);
    els.set(b.id, el);
  }
  const computeAnchors = () => {
    const portrait = stack.size.aspect < 1;
    for (const b of COPY) {
      const cam = story(b.landing, stack.size.aspect).cam;
      const v = stack.viewAt(b.depth, cam);
      const [fx, fy] = portrait ? b.atP : b.at;
      anchors.set(b.id, [v.x + fx * v.w, v.y + fy * v.h]);
    }
  };
  computeAnchors();
  addEventListener('resize', computeAnchors);
  const last = new Map<string, number>();
  const layer: CopyLayer = {
    els,
    draw(t) {
      const S = story(t, stack.size.aspect);
      const portrait = stack.size.aspect < 1;
      for (const b of COPY) {
        const el = els.get(b.id)!;
        const off = b.only && (b.only === 'portrait') !== portrait;
        const shown = off ? 0 : shownAt(b, t);
        if (shown <= 0.001) { if (last.get(b.id) !== 0) { el.style.visibility = 'hidden'; el.style.opacity = '0'; last.set(b.id, 0); layer.onShow?.(b.id, el, 0); } continue; }
        const v = stack.viewAt(b.depth, S.cam);
        const [ax, ay] = anchors.get(b.id)!;
        const x = ((ax - v.x) / v.w) * stack.size.w, y = ((ay - v.y) / v.h) * stack.size.h;
        el.style.visibility = 'visible';
        el.classList.toggle('live', shown > 0.98);
        el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, 0)`;
        if (!layer.onShow) el.style.opacity = shown.toFixed(3);
        if (Math.abs((last.get(b.id) ?? -1) - shown) > 1e-3) { last.set(b.id, shown); layer.onShow?.(b.id, el, shown); }
      }
    },
  };
  return layer;
}
