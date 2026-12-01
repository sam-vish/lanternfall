// wish.ts — beat 6: "Write a wish. Let it go."
//
// Release → the RPC goes off immediately (not awaited) while the moment plays: the paper folds
// around the words in ink, a small flame lights inside, and the lantern lifts into the sky on the
// canvas layer. If the call fails the flame gutters out and a line says so; on success button.done().
// One lantern per 30 s per browser. On load the sky gets the latest 2,000 lanterns; every 15 s new
// ones rise in. The wish text is sent to the RPC and never shown or read back anywhere.
import { gsap } from 'gsap';
import { createStore, type LanternStore } from '../data/supabase.ts';
import type { LanternSky, Lantern } from '../lanterns/sky.ts';
import { odometer } from './overlay.ts';

export const FESTIVAL_LANTERNS = 4800; // the town's own lanterns, released at midnight
const COOLDOWN_MS = 30_000;
const HUES = [38, 28, 48, 350, 12, 330, 200, 160, 270];

const loadScript = (src: string) => new Promise<void>((res, rej) => {
  if (document.querySelector(`script[src="${src}"]`)) return res();
  const s = document.createElement('script'); s.src = src; s.onload = () => res(); s.onerror = () => rej(new Error(src)); document.head.appendChild(s);
});

export interface WishUI { counter: HTMLElement; setCount(n: number, animate?: boolean): void; total(): number }

export async function mountWish(host: HTMLElement, sky: LanternSky): Promise<WishUI> {
  await Promise.all([loadScript('/sakuga-vfx/input.js'), loadScript('/sakuga-vfx/button.js')]).catch(() => {});
  host.innerHTML = `
    <h2 data-split>Write a wish. Let it go.</h2>
    <form class="wish-form" autocomplete="off">
      <sakuga-input class="wish-input" label="Your wish" placeholder="your wish" name="wish"></sakuga-input>
      <sakuga-button class="wish-release" type="submit">Release</sakuga-button>
    </form>
    <p class="counter" data-line><span class="n">${FESTIVAL_LANTERNS.toLocaleString('en-US')}</span> lanterns in the sky</p>
    <p class="note" role="status" aria-live="polite"></p>`;
  const input = host.querySelector('sakuga-input') as HTMLElement & { value: string; disabled: boolean };
  const button = host.querySelector('sakuga-button') as HTMLElement & { disabled: boolean; done(ms?: number): void };
  const counterN = host.querySelector('.counter .n') as HTMLElement;
  const note = host.querySelector('.note') as HTMLElement;
  // 140 characters max: the field's own input lives in its open shadow root
  const inner = () => (input.shadowRoot?.querySelector('input') as HTMLInputElement | null);
  const setMax = () => { const i = inner(); if (i) i.maxLength = 140; };
  setMax(); setTimeout(setMax, 300);
  input.addEventListener('input', () => { if (input.value.length > 140) input.value = input.value.slice(0, 140); note.textContent = ''; });

  const store: LanternStore = await createStore();
  let dbCount = 0, maxId = 0, shown = FESTIVAL_LANTERNS;
  const odo = odometer(counterN);
  odo(FESTIVAL_LANTERNS);
  // the counter ticks up digit by digit (motion M3); a big jump on load rolls straight to the number
  const setCount = (n: number, _animate = true) => { shown = n; odo(n); };
  const ui: WishUI = { counter: counterN, setCount, total: () => shown };

  // on load: count + the latest 2,000 into the sky
  (async () => {
    try {
      const [n, rows] = await Promise.all([store.count(), store.latest(2000)]);
      dbCount = n;
      maxId = rows.reduce((m, r) => Math.max(m, r.id), 0);
      sky.addRemote(rows.slice().reverse());
      setCount(FESTIVAL_LANTERNS + dbCount, false);
    } catch (e) { console.warn('lanterns: could not load', e); }
  })();
  // every 15 s: new lanterns rise in
  setInterval(async () => {
    try {
      const rows = (await store.since(maxId)).filter((r) => !mine.has(r.id));
      if (!rows.length) return;
      maxId = rows.reduce((m, r) => Math.max(m, r.id), maxId);
      sky.addRemote(rows, { rise: true });
      dbCount += rows.length;
      setCount(FESTIVAL_LANTERNS + dbCount);
    } catch { /* offline: try again next tick */ }
  }, 15_000);

  const mine = new Set<number>();
  const q = new URLSearchParams(location.search);
  const noCooldown = q.has('nocooldown');
  const cooldownLeft = () => noCooldown ? 0 : Math.max(0, COOLDOWN_MS - (Date.now() - +(localStorage.getItem('lanternfall:last') || 0)));
  let sending = false;

  const release = async (e?: Event) => {
    e?.preventDefault();
    if (sending) return;
    const wish = (input.value || '').trim();
    if (!wish) { note.textContent = 'Write something first — even one word.'; return; }
    const wait = cooldownLeft();
    if (wait > 0) { note.textContent = `Your last lantern is still rising. One wish every 30 seconds (${Math.ceil(wait / 1000)}s).`; return; }
    sending = true; button.disabled = true; input.disabled = true; note.textContent = '';
    localStorage.setItem('lanternfall:last', String(Date.now()));
    const hue = HUES[Math.abs([...wish].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % HUES.length];
    // the call goes off now; the moment doesn't wait for it
    const call = store.release(wish.slice(0, 140), hue).then((id) => { mine.add(id); return { ok: true as const, id }; }, (err) => ({ ok: false as const, err }));
    const at = input.getBoundingClientRect();
    const start: [number, number] = [(at.left + at.width / 2) / innerWidth, (at.top + at.height / 2) / innerHeight];
    input.value = '';
    const lantern = await foldMoment(wish, start, call);
    let res = await call;
    if (res.ok && lantern) {
      mine.add(res.id);
      if (res.id > maxId) maxId = Math.max(maxId, res.id);
      dbCount += 1;
      setCount(FESTIVAL_LANTERNS + dbCount);
      button.done();
    } else {
      if (lantern) sky.gutter(lantern);
      note.textContent = 'The wind caught it and the flame went out. Your wish didn’t make it up — try again in a moment.';
      localStorage.removeItem('lanternfall:last');
      res = res as { ok: false; err: unknown };
      console.warn('release failed', res.err);
    }
    setTimeout(() => { sending = false; button.disabled = false; input.disabled = false; }, 600);
  };
  host.querySelector('form')!.addEventListener('submit', release);
  button.addEventListener('click', release);
  input.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') release(e); });

  /** The paper folds around the words in ink, a flame lights; returns the canvas lantern (or null if it guttered first). */
  async function foldMoment(wish: string, start: [number, number], call: Promise<{ ok: boolean }>): Promise<Lantern | null> {
    const x = start[0] * innerWidth, y = start[1] * innerHeight;
    const el = document.createElement('div');
    el.className = 'fold';
    el.style.left = `${x}px`; el.style.top = `${y}px`;
    const safe = wish.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
    el.innerHTML = `
      <div class="fold-paper"><div class="flap l"></div><div class="flap r"></div><p>${safe}</p></div>
      <svg class="fold-lantern" viewBox="-20 -26 40 52" aria-hidden="true">
        <circle class="glow" r="24" fill="url(#g-lantern)"/>
        <path class="body" d="M-6 -15 C-15 -12 -15 12 -6 15 L6 15 C15 12 15 -12 6 -15 Z"/>
        <path class="ribs" d="M0 -15 L0 15 M-5.5 -14.5 Q-9.5 0 -5.5 14.5 M5.5 -14.5 Q9.5 0 5.5 14.5"/>
        <path class="caps" d="M-6.5 -15 h13 v-2.6 h-13Z M-6 15 h12 v2.4 h-12Z"/>
        <path class="flame" d="M0 5 Q-3.4 1.6 0 -5.5 Q3.4 1.6 0 5Z"/>
      </svg>`;
    document.body.appendChild(el);
    const paper = el.querySelector('.fold-paper') as HTMLElement, lsvg = el.querySelector('.fold-lantern') as SVGSVGElement;
    const body = lsvg.querySelector('.body') as SVGPathElement, ribs = lsvg.querySelector('.ribs') as SVGPathElement;
    const flame = lsvg.querySelector('.flame') as SVGPathElement, glow = lsvg.querySelector('.glow') as SVGCircleElement, caps = lsvg.querySelector('.caps') as SVGPathElement;
    const len = body.getTotalLength();
    gsap.set(body, { strokeDasharray: len, strokeDashoffset: len });
    gsap.set([ribs, caps, flame, glow], { opacity: 0 });
    gsap.set(flame, { scale: 0.2, transformOrigin: '50% 100%' });
    let failed = false;
    call.then((r) => { failed = !r.ok; });
    const tl = gsap.timeline();
    tl.fromTo(paper, { scale: 0.6, opacity: 0, rotate: -4 }, { scale: 1, opacity: 1, rotate: -1.5, duration: 0.45, ease: 'back.out(1.6)' })
      .to(paper.querySelector('p'), { opacity: 0.25, duration: 0.5, ease: 'power1.in' }, '+=0.35')
      .to(paper.querySelectorAll('.flap'), { scaleX: 1, duration: 0.55, ease: 'power2.inOut', stagger: 0.08 }, '<')
      .to(paper, { scaleX: 0.42, scaleY: 0.8, borderRadius: '40%', duration: 0.5, ease: 'power2.inOut' }, '-=0.15')
      .to(body, { strokeDashoffset: 0, duration: 0.6, ease: 'power1.inOut' }, '-=0.35')
      .to(paper, { opacity: 0, duration: 0.3 }, '-=0.2')
      .to([ribs, caps], { opacity: 1, duration: 0.3 }, '-=0.25')
      .to(body, { fill: '#FFE3A1', duration: 0.35 })
      .to(flame, { opacity: 1, scale: 1, duration: 0.35, ease: 'back.out(3)' }, '<')
      .to(glow, { opacity: 0.95, duration: 0.5 }, '<');
    await tl.then();
    if (failed) {
      // it never got off the ground: the flame gutters out where it is
      await gsap.timeline()
        .to(flame, { opacity: 0.2, duration: 0.08, repeat: 5, yoyo: true })
        .to([flame, glow], { opacity: 0, duration: 0.4 })
        .to(body, { fill: '#E9DCC2', duration: 0.3 }, '<')
        .to(el, { y: 26, opacity: 0, duration: 0.9, ease: 'power1.in' }).then();
      el.remove();
      return null;
    }
    // hand over to the canvas: the lantern there takes the same spot and rises
    const l = sky.addWish(hue(wish), [start[0], start[1]]);
    await gsap.to(el, { opacity: 0, y: -6, duration: 0.45, ease: 'power1.out' }).then();
    el.remove();
    return l;
  }
  function hue(w: string) { return HUES[Math.abs([...w].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % HUES.length]; }

  return ui;
}
