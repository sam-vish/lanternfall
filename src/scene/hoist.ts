// hoist.ts — performance: keep animated things out of big filtered groups.
//
// Every wash and ink group carries a turbulence filter. When anything inside a filtered group
// changes, the browser recomputes the filter over the group's whole area — so one swinging flag
// inside the street's wash group re-filters the entire street every frame. This watches which
// elements actually change for a moment, then moves each one (the direct child of the big filtered
// group that contains it) into its own small group with the same filter, right after the original.
// Drawing order within the plane shifts only for those few animated pieces, which already sit on top.

export function hoistAnimated(root: Element, ms = 1600, bare = false): Promise<number> {
  const changed = new Set<Element>();
  const mo = new MutationObserver((list) => { for (const m of list) if (m.target instanceof Element) changed.add(m.target); });
  mo.observe(root, { subtree: true, attributes: true, attributeFilter: ['d', 'transform', 'opacity', 'style', 'cx', 'cy', 'x', 'y', 'width', 'height', 'points', 'fill'] });
  return new Promise((resolve) => setTimeout(() => {
    mo.disconnect();
    let moved = 0;
    const done = new Set<Element>();
    const area = (e: Element) => { try { const b = (e as SVGGraphicsElement).getBBox(); return Math.max(1, b.width * b.height); } catch { return 1; } };
    for (const el of changed) {
      if (!(el instanceof SVGElement) || el instanceof SVGSVGElement) continue;
      // find the nearest filtered <g> ancestor (stop at the layer's <svg>)
      let child: Element = el, fg: Element | null = el.parentElement;
      while (fg && !(fg instanceof SVGSVGElement) && !(fg.tagName === 'g' && fg.hasAttribute('filter'))) { child = fg; fg = fg.parentElement; }
      if (!fg || fg instanceof SVGSVGElement || done.has(child)) continue;
      // only the scenery planes from draw.ts (.wash / .inkl); characters reorder their own children every frame
      if (!fg.classList.contains('wash') && !fg.classList.contains('inkl')) continue;
      if (fg.closest('svg.layer-chars')) continue;
      if (child === fg) continue;
      const big = area(fg), small = area(child);
      if (big < small * 6) continue; // already small: nothing to gain
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      if (!bare) g.setAttribute('filter', fg.getAttribute('filter')!);
      if (fg.getAttribute('class')) g.setAttribute('class', fg.getAttribute('class')!);
      for (const a of ['opacity', 'style', 'mask', 'clip-path']) if (fg.hasAttribute(a)) g.setAttribute(a, fg.getAttribute(a)!);
      fg.parentNode!.insertBefore(g, fg.nextSibling);
      g.appendChild(child);
      done.add(child);
      moved++;
    }
    resolve(moved);
  }, ms));
}

/**
 * Page mode: anything that animates every frame shouldn't carry a filter (each change re-runs it).
 * Watches for a moment, then (1) strips filters from filtered groups inside a changing element,
 * (2) strips the filter from a small filtered group that holds one, and (3) lifts it out of a big one, bare.
 * Characters keep their filters (they are small and the hero needs the look).
 */
export function unfilterAnimated(root: Element, ms = 1800): Promise<{ stripped: number; lifted: number }> {
  const changed = new Set<Element>();
  const mo = new MutationObserver((list) => { for (const m of list) if (m.target instanceof Element) changed.add(m.target); });
  mo.observe(root, { subtree: true, attributes: true, attributeFilter: ['d', 'transform', 'opacity', 'cx', 'cy', 'x', 'y', 'points'] });
  return new Promise((resolve) => setTimeout(() => {
    mo.disconnect();
    let stripped = 0, lifted = 0;
    const area = (e: Element) => { try { const b = (e as SVGGraphicsElement).getBBox(); return Math.max(1, b.width * b.height); } catch { return 1; } };
    for (const el of changed) {
      if (!(el instanceof SVGElement) || el instanceof SVGSVGElement || el.closest('svg.layer-chars')) continue;
      el.querySelectorAll('[filter]').forEach((f) => { f.removeAttribute('filter'); stripped++; });
      let child: Element = el, fg: Element | null = el.parentElement;
      while (fg && !(fg instanceof SVGSVGElement) && !(fg.tagName === 'g' && fg.hasAttribute('filter'))) { child = fg; fg = fg.parentElement; }
      if (!fg || fg instanceof SVGSVGElement || child === fg) continue;
      if (area(fg) < area(child) * 6) { fg.removeAttribute('filter'); stripped++; continue; }
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      if (fg.getAttribute('class')) g.setAttribute('class', fg.getAttribute('class')!);
      fg.parentNode!.insertBefore(g, fg.nextSibling);
      g.appendChild(child);
      lifted++;
    }
    resolve({ stripped, lifted });
  }, ms));
}

/** Page mode: townsfolk redraw every limb every frame — at their size the wash bleed isn't visible, the cost is. */
export function unfilterTownsfolk(stage: Element): number {
  let n = 0;
  stage.querySelectorAll('svg.layer-chars .townsfolk [filter], svg.layer-townBack .easter-egg [filter]').forEach((e) => { e.removeAttribute('filter'); n++; });
  return n;
}

/**
 * Page mode, structural: one wobble filter per layer instead of one per plane (≈17 filters instead of ≈200).
 * The wash keeps its look of sitting slightly off the ink through a static offset of the wash under the line,
 * and the paper grain overlay carries the texture. Characters keep their own filters (Ollo needs the full look).
 */
export function oneFilterPerLayer(stage: Element): number {
  let removed = 0;
  stage.querySelectorAll<SVGSVGElement>('svg.layer').forEach((svg) => {
    if (svg.classList.contains('layer-chars')) return;
    const root = svg.querySelector(':scope > g');
    if (!root) return;
    root.querySelectorAll('[filter]').forEach((e) => {
      const f = e.getAttribute('filter') || '';
      if (/wash|ink|refl/.test(f)) { e.removeAttribute('filter'); removed++; }
    });
    // no layer-wide filter either: big filtered layers can't be re-rasterised fast enough while the camera moves,
    // so Chrome shows them blank for a frame or two (content flashing out). Geometry is already hand-wobbled.
  });
  document.documentElement.classList.add('page-lite');
  return removed;
}
