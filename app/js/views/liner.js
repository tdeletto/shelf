// Liner-page building blocks: header (stacked on phone, cover-left on desktop), track list
// (role=listbox of .trk rows), footer, and the top-bar title fade.
import { h, icon, bars } from '../ui/dom.js';
import { screen } from '../ui/screen.js';
import { time } from '../ui/format.js';
import { trackMenu, trackInfo, trackLib, toggleWithToast, isPlayingTrack } from '../ui/rows.js';
import * as router from '../router.js';
import { shortcutsOn } from '../config.js';

let seq = 0;

/** Screen for a liner page. Returns { scroll, body, head, setTitle } */
export function linerScreen(ctx, { title = '', cls = '' } = {}) {
  // Top-bar ⋯ (phone and tablet): opens the same menu as the action row's ⋯ once it is set.
  let menuFn = null;
  const moreBtn = h('button.iconbtn', { type: 'button', 'aria-label': 'More', hidden: true, on: { click: () => menuFn?.() } }, icon('more'));
  const s = screen(ctx, { title, fadeTitle: true, right: [moreBtn] });
  s.setMenu = (fn) => { menuFn = fn; moreBtn.hidden = !fn; };
  s.scroll.classList.add('liner');
  const body = h('div', { class: `${ctx.desktop && ctx.slot === 'pane' ? 'd-liner' : 'liner-in'} ${cls}` });
  s.scroll.append(body);
  return { ...s, body };
}

/** Fade the top-bar title in once the page title scrolls under the bar (140ms). */
export function fadeTitleOn(scroll, titleEl, h1) {
  if (!titleEl || !h1) return () => {};
  const io = new IntersectionObserver(([e]) => titleEl.classList.toggle('on', !e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0) + 4), { root: scroll, threshold: 0 });
  io.observe(h1);
  return () => io.disconnect();
}

/** Liner header. desktop pane: grid cover 240 | text, bottom-aligned. */
export function linerHead(ctx, { cover, kicker, title, artistLine, desc, meta, actions }) {
  const h1 = h('h1.l-title', { tabindex: '-1', title }, title);
  const text = [kicker ? h('p.l-kicker', kicker) : null, h1, artistLine, desc, meta ? h('p.l-meta', meta) : null, actions];
  if (ctx.desktop && ctx.slot === 'pane') return { el: h('div.d-head', cover, h('div.d-head-t', text)), h1 };
  return { el: h('div.l-headwrap', cover, text), h1 };
}
export const coverEl = (src, label) => h('div.cover', src ? h('img', { src, alt: `Artwork: ${label}`, decoding: 'async', referrerpolicy: 'no-referrer', draggable: 'false' }) : null);

export function playButtons({ play, shuffle }) {
  return [
    h('button.btn.solid', { type: 'button', on: { click: play } }, icon('play'), 'Play'),
    shuffle ? h('button.btn.outline', { type: 'button', on: { click: shuffle } }, icon('shuffle'), 'Shuffle') : null,
  ];
}

/** Spoken duration for option labels: "3 minutes 55". */
const spoken = (ms) => {
  const s = Math.round(ms / 1000); const m = Math.floor(s / 60); const r = s % 60;
  return `${m} ${m === 1 ? 'minute' : 'minutes'}${r ? ` ${r}` : ''}`;
};

/**
 * Track list. rows: [{ t (track), number, title, guest, sub }]. onPlay(index).
 * Keyboard: arrows, Home/End, Enter plays, letters jump, Shift+L toggles library, context menu.
 */
export function trackList({ ctx, scroller, label, onPlay, twoLine = false, selectId = null }) {
  const id = `tl${++seq}`;
  const el = h('div.tracks', { role: 'listbox', tabindex: '0', 'aria-label': label });
  const rows = [];
  let sel = -1;
  let typed = ''; let typedAt = 0;

  function rowNode(r, i) {
    const info = trackInfo(r.t);
    const playing = isPlayingTrack(info.id);
    const node = h('div.trk', {
      id: `${id}-${i}`, role: 'option', 'aria-selected': String(i === sel), 'aria-posinset': i + 1, 'aria-setsize': rows.length, dataset: { i },
      class: `${playing ? 'playing ' : ''}${twoLine ? 'two ' : ''}${i === sel ? 'sel' : ''}`,
    },
    // Accessible name comes from the content (no aria-label, so it always matches what is shown).
    h('span.n', playing ? [bars(), h('span.vh', `${r.number ?? i + 1}`)] : String(r.number ?? i + 1)),
    twoLine
      ? h('div.txt', h('div.tt', info.name), h('div.ts', r.sub ? [h('span.vh', ', '), r.sub] : ''))
      : h('span.tt', info.name, r.guest ? h('span.g', ` · ${r.guest}`) : null),
    h('span.d', h('span', { 'aria-hidden': 'true' }, time(info.dur)), h('span.vh', `, ${spoken(info.dur)}`), playing ? h('span.vh', ', now playing') : null));
    return node;
  }
  function paintAll() {
    const frag = [];
    rows.forEach((r, i) => {
      if (r.disc) frag.push(h('h3.disc', { role: 'presentation' }, `Disc ${r.disc}`));
      r.node = rowNode(r, i);
      frag.push(r.node);
    });
    el.replaceChildren(...frag);
    if (sel >= 0) el.setAttribute('aria-activedescendant', `${id}-${sel}`);
  }
  function setSel(i, { scroll = true } = {}) {
    if (!rows.length) return;
    const prev = rows[sel]?.node;
    if (prev) { prev.classList.remove('sel'); prev.setAttribute('aria-selected', 'false'); }
    sel = Math.max(0, Math.min(rows.length - 1, i));
    const n = rows[sel].node;
    n.classList.add('sel'); n.setAttribute('aria-selected', 'true');
    el.setAttribute('aria-activedescendant', n.id);
    if (scroll) {
      const top = n.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      const pad = 60;
      if (top < pad) scroller.scrollTop += top - pad;
      else if (top + n.offsetHeight > scroller.clientHeight - 8) scroller.scrollTop += top + n.offsetHeight - scroller.clientHeight + 8;
    }
  }
  const idx = (t) => { const n = t.closest?.('.trk'); return n ? Number(n.dataset.i) : -1; };
  el.addEventListener('click', (e) => { const i = idx(e.target); if (i >= 0) { setSel(i, { scroll: false }); onPlay(i); } });
  el.addEventListener('contextmenu', (e) => { const i = idx(e.target); if (i < 0) return; e.preventDefault(); setSel(i, { scroll: false }); trackMenu(trackInfo(rows[i].t)); });
  let press = null;
  el.addEventListener('pointerdown', (e) => {
    const i = idx(e.target);
    if (i < 0 || e.pointerType !== 'touch') return;
    press = { x: e.clientX, y: e.clientY, timer: setTimeout(() => { press = null; navigator.vibrate?.(4); trackMenu(trackInfo(rows[i].t)); el.addEventListener('click', (ev) => { ev.stopPropagation(); ev.preventDefault(); }, { capture: true, once: true }); }, 500) };
  });
  const cancel = () => { if (press) { clearTimeout(press.timer); press = null; } };
  el.addEventListener('pointermove', (e) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancel(); });
  el.addEventListener('pointerup', cancel);
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('focus', (e) => { if (sel < 0 && rows.length && el.matches(':focus-visible') && e.relatedTarget) setSel(0); });
  el.addEventListener('keydown', (e) => {
    if (e.target !== el || !rows.length || e.metaKey || e.ctrlKey) return;
    const page = Math.max(1, Math.floor(scroller.clientHeight / 52) - 1);
    const m = { ArrowDown: sel + 1, ArrowUp: Math.max(0, sel - 1), PageDown: sel + page, PageUp: Math.max(0, sel - page), Home: 0, End: rows.length - 1 };
    if (e.key in m && !e.altKey && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); setSel(m[e.key]); return; }
    if (e.shiftKey && shortcutsOn() && !e.altKey && (e.key === 'L' || e.key === 'l') && sel >= 0) {
      e.preventDefault(); e.stopPropagation();
      const l = trackLib(trackInfo(rows[sel].t)); toggleWithToast(l.isOn, l.set);
      return;
    }
    if (e.altKey || e.shiftKey) return;
    if ((e.key === 'Enter' || e.key === 'ArrowRight') && sel >= 0) { e.preventDefault(); e.stopPropagation(); onPlay(sel); return; }
    if (e.key === 'ContextMenu' && sel >= 0) { e.preventDefault(); trackMenu(trackInfo(rows[sel].t)); return; }
    if (e.key.length === 1 && /[\p{L}\p{N}]/u.test(e.key)) {
      const now = Date.now();
      typed = (now - typedAt > 700 ? '' : typed) + e.key.toLowerCase(); typedAt = now;
      const j = rows.findIndex((r) => trackInfo(r.t).name.toLowerCase().startsWith(typed));
      if (j >= 0) { e.preventDefault(); e.stopPropagation(); setSel(j); }
    }
  });
  // restore / desktop "song → its album, shown selected without focus"
  const pending = { id: selectId, restore: ctx?.memo?.trkSel };
  ctx?.onSave?.(() => router.setMemo(ctx.hash, { trkSel: sel }));

  return {
    el,
    get rows() { return rows; },
    set(list) {
      rows.length = 0; rows.push(...list); paintAll();
      if (pending.id) { const j = rows.findIndex((r) => trackInfo(r.t).id === pending.id); if (j >= 0) { setSel(j, { scroll: false }); requestAnimationFrame(() => rows[j]?.node?.scrollIntoView({ block: 'center' })); } pending.id = null; }
      else if (pending.restore != null && pending.restore < rows.length) { setSel(pending.restore, { scroll: false }); pending.restore = null; }
    },
    append(list) {
      const start = rows.length;
      rows.push(...list);
      list.forEach((r, k) => { r.node = rowNode(r, start + k); });
      el.append(...list.map((r) => r.node));
      rows.forEach((r) => r.node?.setAttribute('aria-setsize', rows.length));
    },
    refresh() { const s = sel; paintAll(); if (s >= 0) setSel(s, { scroll: false }); },
    setSel,
  };
}

/** Skeleton track rows (shown after 150ms). */
export function skeletonTracks(n = 6, twoLine = false) {
  const wrap = h('div.skel', { 'aria-hidden': 'true' });
  for (let i = 0; i < n; i++) {
    const l1 = h('span.sk.l1'); l1.style.width = `${40 + ((i * 17) % 30)}%`;
    const txt = twoLine ? h('div.txt', l1, (() => { const l2 = h('span.sk.l2'); l2.style.width = `${25 + ((i * 11) % 15)}%`; return l2; })()) : l1;
    wrap.append(h('div.trk.sk-trk', { class: twoLine ? 'two' : '' }, h('span.n', h('span.sk.letter')), txt, h('span.d', h('span.sk.letter'))));
  }
  return wrap;
}

export function releasedLine(date, precision) {
  if (!date) return '';
  const [y, m, d] = date.split('-').map(Number);
  if (precision === 'day' && d) return `Released ${new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}`;
  if (precision === 'month' && m) return `Released ${new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}`;
  return `Released ${y}`;
}
export function copyrightLines(list = []) {
  return list.filter((c) => c?.text).map((c) => {
    const t = c.text.trim();
    if (c.type === 'P') return /^(℗|\(P\))/i.test(t) ? t : `℗ ${t}`;
    return /^(©|\(C\))/i.test(t) ? t : `© ${t}`;
  });
}
