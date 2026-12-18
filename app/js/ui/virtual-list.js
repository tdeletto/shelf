// Windowed list against the page scroll: only visible rows (+overscan) exist in the DOM.
// Fixed row height from the CSS custom property --row-h on .vlist. Keyboard: arrows, Home/End,
// PageUp/PageDown, type-to-jump. Optional A–Z rail.
import { h } from './dom.js';

const OVERSCAN = 8;
const cssNum = (el, name, fallback) => parseFloat(getComputedStyle(el).getPropertyValue(name)) || fallback;

export function virtualList({ items = [], renderRow, textOf = (x) => x.name || '', letterOf, label = 'List', className = '' }) {
  const el = h('div.vlist', { class: className, role: 'list', 'aria-label': label });
  const inner = h('div.vlist-inner');
  el.append(inner);
  let rowH = 56;
  let rendered = new Map(); // index -> row element
  let active = 0;
  let raf = 0;
  let typed = '';
  let typedAt = 0;
  let destroyed = false;

  const headerH = () => cssNum(document.documentElement, '--header-h', 0);
  const listTop = () => el.getBoundingClientRect().top + scrollY;

  function measure() {
    rowH = cssNum(el, '--row-h', 56);
    inner.style.height = `${items.length * rowH}px`;
  }

  function makeRow(i) {
    const row = h('div.vrow', { role: 'listitem', 'aria-setsize': items.length, 'aria-posinset': i + 1, dataset: { index: i } }, renderRow(items[i], i));
    row.style.transform = `translateY(${i * rowH}px)`;
    const f = focusTarget(row);
    if (f) f.tabIndex = i === active ? 0 : -1;
    return row;
  }
  const focusTarget = (row) => row.querySelector('a, button, [tabindex]');

  function update() {
    raf = 0;
    if (destroyed || !el.isConnected) return;
    const top = listTop();
    const viewTop = scrollY - top;
    const start = Math.max(0, Math.floor(viewTop / rowH) - OVERSCAN);
    const end = Math.min(items.length, Math.ceil((viewTop + innerHeight) / rowH) + OVERSCAN);
    for (const [i, row] of rendered) {
      if (i < start || i >= end) { if (!row.contains(document.activeElement)) { row.remove(); rendered.delete(i); } }
    }
    const frag = document.createDocumentFragment();
    for (let i = start; i < end; i++) {
      if (!rendered.has(i)) { const row = makeRow(i); rendered.set(i, row); frag.append(row); }
    }
    inner.append(frag);
  }
  const schedule = () => { if (!raf) raf = requestAnimationFrame(update); };
  const onResize = () => { measure(); rerender(); };

  function rerender() {
    for (const row of rendered.values()) row.remove();
    rendered = new Map();
    update();
  }

  function scrollToIndex(i, { center = false } = {}) {
    const y = listTop() + i * rowH - headerH();
    window.scrollTo(0, center ? y - innerHeight / 3 : y);
    update();
  }

  function focusIndex(i) {
    if (!items.length) return;
    i = Math.max(0, Math.min(items.length - 1, i));
    const prev = rendered.get(active);
    if (prev) { const f = focusTarget(prev); if (f) f.tabIndex = -1; }
    active = i;
    const rowTop = listTop() + i * rowH - scrollY;
    const bottomBar = cssNum(document.documentElement, '--footer-h', 0);
    if (rowTop < headerH()) window.scrollTo(0, scrollY + rowTop - headerH());
    else if (rowTop + rowH > innerHeight - bottomBar) window.scrollTo(0, scrollY + rowTop + rowH - innerHeight + bottomBar);
    update();
    const row = rendered.get(i);
    const f = row && focusTarget(row);
    if (f) { f.tabIndex = 0; f.focus({ preventScroll: true }); }
  }

  el.addEventListener('focusin', (e) => {
    const row = e.target.closest('.vrow');
    if (row) {
      const i = Number(row.dataset.index);
      if (i !== active) {
        const prev = rendered.get(active);
        if (prev) { const f = focusTarget(prev); if (f && f !== e.target) f.tabIndex = -1; }
        active = i;
      }
    }
  });

  el.addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return;
    const page = Math.max(1, Math.floor(innerHeight / rowH) - 2);
    const map = { ArrowDown: active + 1, ArrowUp: active - 1, Home: 0, End: items.length - 1, PageDown: active + page, PageUp: active - page };
    if (e.key in map) { e.preventDefault(); focusIndex(map[e.key]); return; }
    if (e.key.length === 1 && /\S/.test(e.key) && e.key !== '/') {
      const now = Date.now();
      typed = (now - typedAt > 800 ? '' : typed) + e.key.toLowerCase();
      typedAt = now;
      const strip = (s) => s.replace(/^the\s+/i, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const idx = items.findIndex((it) => strip(textOf(it)).startsWith(typed));
      if (idx >= 0) { e.preventDefault(); e.stopPropagation(); focusIndex(idx); }
    }
  });

  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', onResize);

  let rail = null;
  function buildRail() {
    if (!letterOf) return null;
    const first = new Map();
    items.forEach((it, i) => { const l = letterOf(it); if (!first.has(l)) first.set(l, i); });
    const letters = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
    const nav = h('nav.az-rail', { 'aria-label': 'Jump to letter' },
      letters.map((l) => h('button.az-letter', {
        type: 'button', disabled: !first.has(l), 'aria-label': `Jump to ${l === '#' ? 'numbers and symbols' : l}`,
        on: { click: () => { scrollToIndex(first.get(l)); focusIndex(first.get(l)); } },
      }, l)));
    return nav;
  }

  const api = {
    el,
    get items() { return items; },
    get rail() { if (!rail) rail = buildRail(); return rail; },
    setItems(next) {
      items = next;
      active = Math.min(active, Math.max(0, items.length - 1));
      measure();
      rerender();
      if (rail) { const r = buildRail(); rail.replaceWith(r); rail = r; }
    },
    refresh() { measure(); rerender(); },
    scrollToIndex,
    focusIndex,
    focusActive: () => focusIndex(active),
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      removeEventListener('scroll', schedule);
      removeEventListener('resize', onResize);
    },
  };
  // Render once attached.
  requestAnimationFrame(() => { measure(); update(); });
  queueMicrotask(() => { if (el.isConnected) { measure(); update(); } });
  measure();
  return api;
}
