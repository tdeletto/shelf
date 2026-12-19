// List of rows as a role="listbox" with aria-activedescendant, one selection bar, keyboard map
// (arrows, PgUp/PgDn, Home/End, Enter/→, type-ahead, Shift+L, context menu), long-press / right-click
// menus, optional A–Z sections with sticky headers, and windowing for long lists.
import { h, bars } from './dom.js';
import * as router from '../router.js';
import { sortKey } from '../library.js';
import { shortcutsOn } from '../config.js';

let uidSeq = 0;
// Decade headers ("2020s") keep their lower-case "s": no caps transform.
const decade = (t) => (/^\d{4}s$/.test(t || '') ? 'nocaps' : '');
let viaTab = false;
addEventListener('keydown', (e) => { viaTab = e.key === 'Tab'; }, true);
addEventListener('pointerdown', () => { viaTab = false; }, true);
const VIRTUAL_MIN = 80;
const OVERSCAN = 10;
const SECT_FIRST = 32;
const SECT = 44;
const STICKY_H = 40;

/**
 * listbox({ ctx, scroller, label, items, row, letterOf, sections, textOf, virtual, className })
 *  row(item, i) -> { href, pane, play, action, menu, lib, playing, render() -> .row element }
 *  letterOf(item) -> A–Z section headers (items already sorted).
 */
export function listbox(opts) {
  const { ctx, scroller, label, row, letterOf, textOf = (x) => x.name || '', className = '' } = opts;
  // List mode: rows carry their own controls (Add toggles), so a listbox would nest interactive
  // content. Use role=list: each row's text is a focusable link/button and its toggle is a
  // real, tabbable button next to it. Arrows still move between rows.
  const listMode = !!opts.actions;
  const uid = `lb${++uidSeq}`;
  let items = opts.items || [];
  let sel = -1;
  let virtual = false;
  let sections = [];
  let tops = null;      // virtual: row top offsets
  let rowH = 60;
  let total = 0;
  let rendered = new Map();
  let raf = 0;
  let typed = '';
  let typedAt = 0;
  let restTimer = 0;
  let destroyed = false;

  const el = listMode
    ? h('div', { class: `lb lb-list ${className}`, role: 'list', 'aria-label': label })
    : h('div', { class: `lb ${className}`, role: 'listbox', tabindex: '0', 'aria-label': label });
  const stick = h('div.vl-stick', { 'aria-hidden': 'true' }, h('div.sect'));
  const cardsLayer = h('div.vl-cards');
  const rowsLayer = h('div.vl-rows');

  const desc = (i) => row(items[i], i);

  function buildSections() {
    sections = [];
    if (opts.sections) { sections = opts.sections(items); return; }
    if (!letterOf) { sections = [{ title: null, start: 0, end: items.length }]; return; }
    let cur = null;
    items.forEach((it, i) => {
      const l = letterOf(it);
      if (!cur || cur.title !== l) { cur = { title: l, start: i, end: i + 1 }; sections.push(cur); } else cur.end = i + 1;
    });
  }

  function decorate(rowEl, i, sec) {
    rowEl.id = `${uid}-${i}`;
    if (listMode) {
      rowEl.setAttribute('role', 'listitem');
      rowEl.dataset.i = i;
      rowEl.classList.toggle('sel', i === sel);
      rowEl.classList.toggle('first', !!sec && i === sec.start);
      const d = desc(i);
      const main = rowEl.querySelector('.txt');
      if (main) {
        main.dataset.primary = '';
        main.setAttribute('role', d.href || d.pane ? 'link' : 'button');
      }
      roving(rowEl, i === Math.max(0, sel));
      return rowEl;
    }
    rowEl.setAttribute('role', 'option');
    rowEl.setAttribute('aria-selected', String(i === sel));
    rowEl.setAttribute('aria-posinset', String(i + 1));
    rowEl.setAttribute('aria-setsize', String(items.length));
    rowEl.dataset.i = i;
    rowEl.classList.toggle('sel', i === sel);
    rowEl.classList.toggle('first', !!sec && i === sec.start);
    return rowEl;
  }
  // List mode roving tabindex: only the current row's body and its toggle are Tab stops.
  function roving(rowEl, on) {
    const t = on ? 0 : -1;
    const main = rowEl.querySelector('[data-primary]');
    if (main) main.tabIndex = t;
    rowEl.querySelectorAll('button').forEach((b) => { b.tabIndex = t; });
  }
  function makeRow(i, sec) { return decorate(desc(i).render(), i, sec); }
  const sectionOf = (i) => {
    let lo = 0; let hi = sections.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (sections[mid].start <= i) lo = mid; else hi = mid - 1; }
    return sections[lo];
  };

  // ---------- flow mode (short lists): everything in the DOM ----------
  function renderFlow() {
    el.replaceChildren();
    rendered = new Map();
    for (const sec of sections) {
      const card = h('div.card');
      for (let i = sec.start; i < sec.end; i++) { const r = makeRow(i, sec); rendered.set(i, r); card.append(r); }
      if (sec.title) {
        const hid = `${uid}-s${sec.start}`;
        el.append(h('div.lgroup', { role: 'group', 'aria-labelledby': hid }, h('h2.sect', { id: hid, class: decade(sec.title) }, sec.title), card));
      } else el.append(card);
    }
  }

  // ---------- virtual mode ----------
  function measureRowH() {
    const probeCard = h('div.card');
    const probe = desc(0).render();
    probeCard.append(probe);
    probeCard.style.position = 'absolute';
    probeCard.style.visibility = 'hidden';
    probeCard.style.left = '0';
    probeCard.style.right = '0';
    el.append(probeCard);
    rowH = Math.max(44, Math.round(probe.getBoundingClientRect().height) || 60);
    probeCard.remove();
  }
  function layout() {
    measureRowH();
    tops = new Float64Array(items.length);
    let y = 0;
    cardsLayer.replaceChildren();
    sections.forEach((sec, si) => {
      if (sec.title) {
        const hh = si === 0 ? SECT_FIRST : SECT;
        const hdr = h('h2.sect', { class: `${si === 0 ? 'first ' : ''}${decade(sec.title)}`, 'aria-hidden': 'true' }, sec.title);
        hdr.style.top = `${y}px`;
        cardsLayer.append(hdr);
        sec.headerTop = y;
        y += hh;
      } else if (si > 0) y += 16;
      sec.cardTop = y;
      const card = h('div.card');
      const hgt = 8 + (sec.end - sec.start) * rowH;
      card.style.top = `${y}px`;
      card.style.height = `${hgt}px`;
      cardsLayer.append(card);
      for (let i = sec.start; i < sec.end; i++) tops[i] = y + 4 + (i - sec.start) * rowH;
      y += hgt;
    });
    total = y;
    el.style.height = `${total}px`;
  }
  const rootTop = () => el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
  function indexAt(y) {
    let lo = 0; let hi = items.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (tops[mid] <= y) lo = mid; else hi = mid - 1; }
    return lo;
  }
  function update() {
    raf = 0;
    if (destroyed || !virtual || !el.isConnected || !items.length) return;
    const viewTop = scroller.scrollTop - rootTop();
    const viewH = scroller.clientHeight;
    const first = Math.max(0, indexAt(viewTop) - OVERSCAN);
    const last = Math.min(items.length - 1, indexAt(viewTop + viewH) + OVERSCAN);
    const next = new Map();
    for (let i = first; i <= last; i++) {
      let r = rendered.get(i);
      if (!r) { r = makeRow(i, sectionOf(i)); r.style.top = `${tops[i]}px`; }
      next.set(i, r);
    }
    for (const [i, r] of rendered) if (!next.has(i)) r.remove();
    // keep DOM order = index order so sibling hairline rules work
    let prev = null;
    for (const r of next.values()) {
      if (prev ? prev.nextSibling !== r : rowsLayer.firstChild !== r) {
        if (prev) prev.after(r); else rowsLayer.prepend(r);
      }
      prev = r;
    }
    rendered = next;
    // sticky letter header
    if (letterOf && sections.length && sections[0].title) {
      const sec = [...sections].reverse().find((s) => s.headerTop <= viewTop) || null;
      stick.hidden = !sec || viewTop <= (sections[0].headerTop ?? 0) + 2;
      if (sec) { stick.firstChild.textContent = sec.title; stick.firstChild.className = `sect ${decade(sec.title)}`; }
    }
  }

  function renderAll() {
    buildSections();
    virtual = listMode ? false : (opts.virtual ?? items.length >= VIRTUAL_MIN);
    rendered = new Map();
    if (!items.length) { el.replaceChildren(); el.style.height = ''; return; }
    el.classList.toggle('vl', virtual);
    if (!virtual) { el.style.height = ''; renderFlow(); return; }
    el.replaceChildren(stick, cardsLayer, rowsLayer);
    rowsLayer.replaceChildren();
    stick.hidden = true;
    if (!el.isConnected) { requestAnimationFrame(() => { if (!destroyed) { layout(); update(); } }); return; }
    layout();
    update();
  }

  // ---------- selection ----------
  function paintSel(prev) {
    const a = rendered.get(prev);
    const b = rendered.get(sel);
    if (listMode) {
      a?.classList.remove('sel'); b?.classList.add('sel');
      if (b) { rendered.forEach((r) => roving(r, r === b)); }
      return;
    }
    if (a) { a.classList.remove('sel'); a.setAttribute('aria-selected', 'false'); }
    if (b) { b.classList.add('sel'); b.setAttribute('aria-selected', 'true'); }
    if (sel >= 0) el.setAttribute('aria-activedescendant', `${uid}-${sel}`);
    else el.removeAttribute('aria-activedescendant');
  }
  function setSel(i, { scroll = true } = {}) {
    if (!items.length) return;
    const prev = sel;
    sel = i < 0 ? -1 : Math.max(0, Math.min(items.length - 1, i));
    if (scroll && sel >= 0) ensureVisible(sel);
    paintSel(prev);
  }
  function offsetOf(i) {
    if (virtual) return tops ? rootTop() + tops[i] : 0;
    const r = rendered.get(i);
    return r ? r.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop : 0;
  }
  function ensureVisible(i) {
    if (virtual && !tops) return;
    const top = offsetOf(i);
    const hgt = virtual ? rowH : rendered.get(i)?.offsetHeight || rowH;
    const pad = letterOf ? STICKY_H : 8;
    if (top - pad < scroller.scrollTop) scroller.scrollTop = Math.max(0, top - pad);
    else if (top + hgt + 8 > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = top + hgt + 8 - scroller.clientHeight;
    if (virtual) update();
  }

  function paneTarget(d) { return d.pane || (d.href && router.isPaneHref(d.href) ? d.href : null); }
  function activate(i, how) {
    if (i < 0 || i >= items.length) return;
    const d = desc(i);
    setSel(i, { scroll: how === 'key' });
    if (d.play) {
      d.play();
      const p = paneTarget(d);
      if (ctx?.desktop && ctx.slot === 'menu' && p) router.select(p);
      return;
    }
    if (d.action) { d.action(); return; }
    if (!d.href) return;
    if (ctx?.desktop && ctx.slot === 'menu' && router.isPaneHref(d.href)) router.select(d.href, { focus: how === 'key' });
    else router.navigate(d.href);
  }
  function previewSoon() {
    clearTimeout(restTimer);
    if (!ctx?.desktop || ctx.slot !== 'menu') return;
    restTimer = setTimeout(() => {
      if (sel < 0 || destroyed) return;
      const p = paneTarget(desc(sel));
      if (p && p !== router.current().pane) router.select(p);
    }, 150);
  }

  // ---------- events ----------
  const rowIndex = (t) => { const r = t.closest?.(listMode ? '[role="listitem"]' : '[role="option"]'); return r && el.contains(r) ? Number(r.dataset.i) : -1; };
  let suppressClick = false;
  let press = null;
  el.addEventListener('click', (e) => {
    if (suppressClick) { suppressClick = false; e.preventDefault(); return; }
    if (e.target.closest('button, a, input')) return;
    const i = rowIndex(e.target);
    if (i >= 0) activate(i, 'pointer');
  });
  el.addEventListener('contextmenu', (e) => {
    const i = rowIndex(e.target);
    if (i < 0) return;
    const d = desc(i);
    if (!d.menu) return;
    e.preventDefault();
    setSel(i, { scroll: false });
    d.menu();
  });
  el.addEventListener('pointerdown', (e) => {
    const i = rowIndex(e.target);
    if (i < 0 || e.target.closest('button, a, input')) return;
    if (e.pointerType === 'touch') {
      const prevSel = sel;
      setSel(i, { scroll: false });
      press = { i, x: e.clientX, y: e.clientY, prevSel, timer: setTimeout(() => {
        const d = desc(i);
        if (d.menu) { suppressClick = true; navigator.vibrate?.(4); d.menu(); }
        press = null;
      }, 500) };
    }
  });
  const cancelPress = (restore) => {
    if (!press) return;
    clearTimeout(press.timer);
    if (restore) setSel(-1, { scroll: false });
    press = null;
  };
  el.addEventListener('pointermove', (e) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancelPress(true); });
  el.addEventListener('pointercancel', () => cancelPress(true));
  el.addEventListener('pointerup', () => cancelPress(false));
  if (!listMode) el.addEventListener('focus', () => { if (sel < 0 && viaTab && items.length) setSel(0); });

  const primaryOf = (i) => rendered.get(i)?.querySelector('[data-primary]');
  if (listMode) {
    el.addEventListener('focusin', (e) => { const i = rowIndex(e.target); if (i >= 0 && i !== sel) setSel(i, { scroll: false }); });
    el.addEventListener('keydown', (e) => {
      const i = rowIndex(e.target);
      if (i < 0 || e.metaKey || e.ctrlKey || e.altKey) return;
      const onPrimary = e.target.matches('[data-primary]');
      const moveTo = (j) => { j = Math.max(0, Math.min(items.length - 1, j)); setSel(j); primaryOf(j)?.focus({ preventScroll: true }); previewSoon(); };
      if (!e.shiftKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End')) {
        e.preventDefault(); e.stopPropagation();
        moveTo(e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : items.length - 1);
        return;
      }
      const toggle = rendered.get(i)?.querySelector('button');
      if (onPrimary && e.key === 'ArrowRight' && toggle) { e.preventDefault(); e.stopPropagation(); toggle.focus(); return; }
      if (!onPrimary && e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); primaryOf(i)?.focus(); return; }
      if (onPrimary && !e.shiftKey && (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight')) {
        e.preventDefault(); e.stopPropagation(); activate(i, 'key'); return;
      }
      if ((e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) { const d = desc(i); if (d.menu) { e.preventDefault(); d.menu(); } return; }
      if (e.shiftKey && shortcutsOn() && (e.key === 'L' || e.key === 'l')) { const d = desc(i); if (d.lib) { e.preventDefault(); e.stopPropagation(); d.lib.toggle(); refresh(); primaryOf(i)?.focus({ preventScroll: true }); } }
    });
  }

  el.addEventListener('keydown', (e) => {
    if (listMode || e.target !== el || !items.length) return;
    if (e.metaKey || e.ctrlKey) return;
    const page = Math.max(1, Math.floor(scroller.clientHeight / rowH) - 1);
    const cur = sel < 0 ? -1 : sel;
    const moves = { ArrowDown: cur + 1, ArrowUp: Math.max(0, cur - 1), PageDown: cur + page, PageUp: cur - page, Home: 0, End: items.length - 1 };
    if (e.key in moves && !e.altKey && !e.shiftKey) {
      e.preventDefault(); e.stopPropagation();
      setSel(moves[e.key]);
      previewSoon();
      return;
    }
    if (e.altKey && opts.onAltMove && (e.key === 'ArrowUp' || e.key === 'ArrowDown') && sel >= 0) {
      e.preventDefault(); e.stopPropagation();
      opts.onAltMove(sel, e.key === 'ArrowUp' ? -1 : 1);
      return;
    }
    // Shift+L toggles the selected item in the library; plain letters are only type-ahead.
    if (e.shiftKey && shortcutsOn() && !e.altKey && (e.key === 'L' || e.key === 'l') && sel >= 0) {
      const d = desc(sel);
      if (d.lib) { e.preventDefault(); e.stopPropagation(); d.lib.toggle(); refresh(); }
      return;
    }
    if (e.altKey || e.shiftKey && e.key !== 'F10') return;
    if ((e.key === 'Enter' || e.key === 'ArrowRight') && sel >= 0) {
      e.preventDefault(); e.stopPropagation();
      const d = desc(sel);
      if (e.key === 'ArrowRight' && !d.href && !d.pane) { if (ctx?.desktop) router.focusPane(); return; }
      activate(sel, 'key');
      return;
    }
    if ((e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) && sel >= 0) {
      const d = desc(sel); if (d.menu) { e.preventDefault(); d.menu(); }
      return;
    }
    if (e.key.length === 1 && /[\p{L}\p{N}]/u.test(e.key) && !(e.key === ' ')) {
      const now = Date.now();
      typed = (now - typedAt > 700 ? '' : typed) + e.key.toLowerCase();
      typedAt = now;
      const norm = (s) => sortKey(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const idx = items.findIndex((it) => norm(textOf(it)).startsWith(typed));
      if (idx >= 0) { e.preventDefault(); e.stopPropagation(); setSel(idx); previewSoon(); }
    }
  });

  // Render rows in the scroll event itself (it runs before paint), so a fast fling never shows an empty card.
  const onScroll = () => { if (virtual) { cancelAnimationFrame(raf); raf = 0; update(); } };
  scroller.addEventListener('scroll', onScroll, { passive: true });
  const ro = new ResizeObserver(() => { if (virtual && items.length) { layout(); rendered.forEach((r) => r.remove()); rendered = new Map(); update(); } });
  ro.observe(scroller);

  // initial selection: restored on back, or the item shown in the desktop pane
  function initialSel() {
    if (ctx?.memo?.sel != null && ctx.memo.sel < items.length) return ctx.memo.sel;
    if (ctx?.desktop && ctx.slot === 'menu') {
      const pane = router.current().pane;
      if (pane) for (let i = 0; i < items.length; i++) { const d = desc(i); if (paneTarget(d) === pane) return i; }
    }
    return -1;
  }
  sel = initialSel();
  renderAll();
  paintSel(-1);
  if (sel >= 0) requestAnimationFrame(() => { if (!destroyed && !ctx?.memo?.scroll) ensureVisible(sel); });
  ctx?.onSave?.(() => router.setMemo(ctx.hash, { sel }));

  function refresh() {
    if (virtual) { const keep = [...rendered.keys()]; for (const i of keep) { const r = rendered.get(i); const n = makeRow(i, sectionOf(i)); n.style.top = r.style.top; r.replaceWith(n); rendered.set(i, n); } }
    else {
      const fi = listMode ? rowIndex(document.activeElement) : -1;
      const onToggle = fi >= 0 && !document.activeElement.matches('[data-primary]');
      renderFlow();
      if (fi >= 0) (onToggle ? rendered.get(fi)?.querySelector('button') : primaryOf(fi))?.focus({ preventScroll: true });
    }
    paintSel(-1);
  }

  return {
    el,
    get items() { return items; },
    get sel() { return sel; },
    get sections() { return sections; },
    setItems(next, { keepSel = true } = {}) {
      const key = sel >= 0 ? items[sel] : null;
      items = next;
      if (keepSel && key) { const j = items.indexOf(key); sel = j; } else sel = Math.min(sel, items.length - 1);
      renderAll();
      paintSel(-1);
    },
    refresh,
    setSel,
    focus: () => (listMode ? (primaryOf(Math.max(0, sel)) || el) : el).focus({ preventScroll: true }),
    scrollToSection(title) {
      const sec = sections.find((s) => s.title === title);
      if (!sec) return;
      const base = rootTop();
      if (virtual) scroller.scrollTop = base + (sec.headerTop ?? sec.cardTop);
      else { const g = el.querySelector(`#${uid}-s${sec.start}`); if (g) scroller.scrollTop = g.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 8; }
      update();
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      clearTimeout(restTimer);
      scroller.removeEventListener('scroll', onScroll);
      ro.disconnect();
    },
  };
}

/** Standard row element: [art] text(title, subtitle) [bars] [count] [extra] [chevron]. */
export function rowEl({ art = null, title, sub = '', count = '', chevron = true, playing = false, extra = null, cls = '', label }) {
  // The accessible name comes from the visible text (plus hidden separators), never an aria-label,
  // so speech-input users can say what they see.
  const hasCount = count !== '' && count != null;
  return h('div.row', { class: `${art ? 'has-art ' : ''}${playing ? 'playing ' : ''}${cls}`, title },
    art,
    h('div.txt', h('div.t', title, label ? h('span.vh', `, ${label}`) : null), sub ? h('div.s', sub) : null, playing ? h('span.vh', ', now playing') : null),
    playing ? bars() : null,
    hasCount ? h('span.count', String(count)) : null,
    extra,
    chevron ? chev() : null);
}
function chev() {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('class', 'i chev'); s.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  u.setAttribute('href', 'icons.svg#chevron-right'); s.append(u);
  return s;
}

/** Skeleton rows in real card structure; visible only after 150ms (CSS). */
export function skeleton({ rows = 6, art = true, letter = false, groups = 1 } = {}) {
  const widths = [[62, 38], [48, 30], [70, 26], [55, 40], [44, 32], [66, 28]];
  const out = h('div.skel', { 'aria-hidden': 'true' });
  for (let g = 0; g < groups; g++) {
    if (letter) out.append(h('h2.sect', { class: g === 0 ? 'first' : '' }, h('span.sk.letter')));
    const card = h('div.card');
    for (let i = 0; i < rows; i++) {
      const [a, b] = widths[(i + g) % widths.length];
      const l1 = h('span.sk.l1'); l1.style.width = `${a}%`;
      const l2 = h('span.sk.l2'); l2.style.width = `${b}%`;
      card.append(h('div.row.skel-row', { class: art ? 'has-art' : '' }, art ? h('span.sk.art') : null, h('div.txt', l1, l2)));
    }
    if (letter || g === 0) out.append(card); else { card.style.marginTop = '16px'; out.append(card); }
  }
  return out;
}
