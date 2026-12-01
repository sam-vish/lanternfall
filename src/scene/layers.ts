// layers.ts — the parallax layer stack and the camera.
//
// Each layer is its own full-viewport <svg> (or <canvas>) at a depth d. The camera is
// {x, y, zoom} on the main plane; a layer sees centre REF + (cam − REF)·d and zoom
// 1 + (zoom − 1)·d, so far layers drift and zoom less. All colour for a layer comes from
// CSS custom properties (palette.ts → layerVars), set only when the story time changes.
import { NS } from '../lib/ink.ts';
import { layerVars, type Look } from '../style/palette.ts';
import { VIEW_H, MIN_VIEW_W, REF } from './world.ts';

export interface Camera { x: number; y: number; zoom: number }

export interface View { x: number; y: number; w: number; h: number; zoom: number; ppu: number }

export interface SvgLayer {
  kind: 'svg'; name: string; depth: number; haze: number;
  el: SVGSVGElement; root: SVGGElement; view: View; visible: boolean;
}
export interface CanvasLayer {
  kind: 'canvas'; name: string; depth: number;
  el: HTMLCanvasElement; ctx: CanvasRenderingContext2D; dpr: number; view: View; visible: boolean;
}
export type Layer = SvgLayer | CanvasLayer;

export interface Stack {
  stage: HTMLElement;
  layers: Layer[];
  svg(name: string, depth: number, opts?: { haze?: number; className?: string }): SvgLayer;
  canvas(name: string, depth: number, opts?: { dprCap?: number }): CanvasLayer;
  /** View rectangle a depth sees for a camera. */
  viewAt(depth: number, cam: Camera): View;
  update(cam: Camera, L: Look, force?: boolean): void;
  size: { w: number; h: number; aspect: number; mobile: boolean };
}

export function baseViewH(aspect: number): number {
  return aspect >= 1 ? VIEW_H : Math.max(VIEW_H, MIN_VIEW_W / aspect);
}

export function createStack(stage: HTMLElement): Stack {
  const layers: Layer[] = [];
  const size = { w: innerWidth, h: innerHeight, aspect: innerWidth / innerHeight, mobile: innerWidth < 768 };
  let lastLookT = -1;

  const viewAt = (depth: number, cam: Camera): View => {
    const z = 1 + (cam.zoom - 1) * depth;
    const h = baseViewH(size.aspect) / z, w = h * size.aspect;
    const cx = REF.x + (cam.x - REF.x) * depth, cy = REF.y + (cam.y - REF.y) * depth;
    return { x: cx - w / 2, y: cy - h / 2, w, h, zoom: z, ppu: size.h / h };
  };

  const resizeCanvas = (l: CanvasLayer) => {
    l.dpr = Math.min(devicePixelRatio || 1, 2);
    l.el.width = Math.round(size.w * l.dpr); l.el.height = Math.round(size.h * l.dpr);
  };

  addEventListener('resize', () => {
    size.w = innerWidth; size.h = innerHeight; size.aspect = size.w / size.h; size.mobile = size.w < 768;
    layers.forEach((l) => { if (l.kind === 'canvas') resizeCanvas(l); });
    lastLookT = -1;
  });

  const stack: Stack = {
    stage, layers, size, viewAt,
    svg(name, depth, opts = {}) {
      const el = document.createElementNS(NS, 'svg') as SVGSVGElement;
      el.setAttribute('class', `layer layer-${name} ${opts.className ?? ''}`);
      el.setAttribute('preserveAspectRatio', 'xMidYMid slice');
      el.dataset.depth = String(depth);
      const root = document.createElementNS(NS, 'g') as SVGGElement;
      el.appendChild(root);
      stage.appendChild(el);
      const l: SvgLayer = { kind: 'svg', name, depth, haze: opts.haze ?? 0, el, root, view: { x: 0, y: 0, w: 1, h: 1, zoom: 1, ppu: 1 }, visible: true };
      layers.push(l);
      return l;
    },
    canvas(name, depth) {
      const el = document.createElement('canvas');
      el.className = `layer layer-${name}`;
      stage.appendChild(el);
      const ctx = el.getContext('2d')!;
      const l: CanvasLayer = { kind: 'canvas', name, depth, el, ctx, dpr: 1, view: { x: 0, y: 0, w: 1, h: 1, zoom: 1, ppu: 1 }, visible: true };
      resizeCanvas(l);
      layers.push(l);
      return l;
    },
    update(cam, L, force = false) {
      const recolour = force || Math.abs(L.t - lastLookT) > 1e-5;
      for (const l of layers) {
        const v = viewAt(l.depth, cam);
        l.view = v;
        if (l.kind === 'svg') {
          const vb = `${v.x.toFixed(2)} ${v.y.toFixed(2)} ${v.w.toFixed(2)} ${v.h.toFixed(2)}`;
          if (l.el.getAttribute('viewBox') !== vb) l.el.setAttribute('viewBox', vb); // unchanged camera → no repaint
          if (recolour) {
            const vars = layerVars(L, l.depth, l.haze);
            for (const k in vars) l.el.style.setProperty(k, vars[k]);
            l.el.style.color = vars['--ink'];
          }
        }
      }
      if (recolour) lastLookT = L.t;
    },
  };
  return stack;
}

/** Is a world-space box (in a layer's local coords) inside the layer's current view (with margin)? */
export const inView = (v: View, x0: number, x1: number, y0: number, y1: number, m = 40) =>
  x1 > v.x - m && x0 < v.x + v.w + m && y1 > v.y - m && y0 < v.y + v.h + m;
