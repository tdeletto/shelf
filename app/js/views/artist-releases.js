// Discography / All releases (DESIGN §2.3.1): tabs Albums · Singles & EPs · Compilations ·
// Appears on (one include_groups value each), newest first, 30 per "Show more", Add on each row.
import { h } from '../ui/dom.js';
import { screen } from '../ui/screen.js';
import { listbox, skeleton } from '../ui/listbox.js';
import { albumDesc, attribution, errorState, emptyState } from '../ui/rows.js';
import { names } from '../ui/format.js';
import { onPlayingChange } from './common.js';
import { artistInfo } from '../catalog.js';
import * as library from '../library.js';
import * as sp from '../spotify.js';
import * as router from '../router.js';
import * as bus from '../bus.js';

const TABS = [
  ['album', 'Albums', 'album', 'albums'],
  ['single', 'Singles & EPs', 'single or EP', 'singles and EPs'],
  ['compilation', 'Compilations', 'compilation', 'compilations'],
  ['appears_on', 'Appears on', 'appearance', 'appearances'],
];
const EMPTY = { album: 'No albums', single: 'No singles or EPs', compilation: 'No compilations', appears_on: 'No appearances' };

export default function artistReleases(ctx) {
  const { id } = ctx.params;
  const s = screen(ctx, { title: 'Discography', backLabel: true });
  const { scroll } = s;
  const inPane = ctx.desktop && ctx.slot === 'pane';
  if (inPane) scroll.classList.add('d-liner');
  const valid = TABS.map((t) => t[0]);
  let tab = ctx.memo.tab || (valid.includes(ctx.query.tab) ? ctx.query.tab : 'album');
  ctx.onSave(() => router.setMemo(ctx.hash, { tab }));
  const state = Object.fromEntries(valid.map((g) => [g, { items: [], next: 0, total: null, loaded: false, err: null }]));

  const metaEl = h('p.l-meta', library.getArtist(id)?.name || '');
  const tabs = h('div.tabs', { role: 'tablist', 'aria-label': 'Release type' });
  const countEl = h('p.rel-count', { role: 'status' });
  const status = h('div');
  const more = h('button.more-btn', { type: 'button', hidden: true, on: { click: () => load(tab) } }, 'Show more');
  const panel = h('div', { id: 'releases-panel', role: 'tabpanel' });
  let list = null;
  if (inPane) scroll.append(h('div.page-head', h('h1.l-title', { tabindex: '-1' }, 'Discography'), metaEl), tabs);
  else { scroll.append(h('h1.vh', 'Discography')); ctx.el.insertBefore(tabs, scroll); }
  scroll.append(panel, attribution(`spotify:artist:${id}`));
  artistInfo(id).full.then((a) => { metaEl.textContent = a.name; }).catch(() => {});

  const subOf = (a, group) => {
    const year = (a.release_date || '').slice(0, 4);
    if (group === 'appears_on') return [year, names(a.artists || [])].filter(Boolean).join(' · ');
    return [year, library.isAlbumSaved(a.id) ? 'In your library' : ''].filter(Boolean).join(' · ');
  };

  function paintTabs() {
    const hadFocus = tabs.contains(document.activeElement);
    const visible = TABS.filter(([g]) => g === tab || state[g].total !== 0);
    tabs.replaceChildren(...visible.map(([g, label]) => {
      const b = h('button', {
        type: 'button', role: 'tab', id: `rel-tab-${g}`, 'aria-selected': String(g === tab), 'aria-controls': 'releases-panel', tabindex: g === tab ? '0' : '-1',
        on: { click: () => select(g) },
      }, label);
      return b;
    }));
    panel.setAttribute('aria-labelledby', `rel-tab-${tab}`);
    // Repaints replace the buttons: keep focus on the selected tab (R6-2).
    if (hadFocus) tabs.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
    tabs.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }
  // Arrow keys move between tabs (automatic activation).
  tabs.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const bs = [...tabs.querySelectorAll('[role="tab"]')];
    const i = bs.findIndex((b) => b.getAttribute('aria-selected') === 'true');
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? bs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + bs.length) % bs.length;
    e.preventDefault(); e.stopPropagation();
    bs[j]?.click();
    tabs.querySelector('[aria-selected="true"]')?.focus();
  });

  function select(g) {
    if (g === tab) return;
    tab = g;
    history.replaceState(history.state, '', `#/artist/${id}/releases${g === 'album' ? '' : `?tab=${g}`}`);
    paintTabs();
    paintPanel();
    if (!state[g].loaded) load(g);
  }

  function paintPanel() {
    const st = state[tab];
    const [, , one, many] = TABS.find((t) => t[0] === tab);
    list?.destroy();
    list = null;
    countEl.textContent = st.total ? `${st.total.toLocaleString()} ${st.total === 1 ? one : many} · newest first` : '';
    const group = tab;
    if (st.items.length) {
      list = listbox({
        ctx, scroller: scroll, label: TABS.find((t) => t[0] === tab)[1], items: st.items, virtual: false, actions: true,
        row: (a) => albumDesc(a, { lib: true, sub: subOf(a, group) }),
      });
    }
    let stat = '';
    if (st.err) stat = st.items.length ? h('p.inline-err', { role: 'status' }, st.err.message || 'Couldn’t load more.') : errorState(st.err, () => load(group));
    else if (!st.loaded) stat = skeleton({ rows: 5 });
    else if (!st.items.length) stat = emptyState({ icon: 'album', title: EMPTY[tab], body: 'Spotify lists none for this artist.' });
    status.replaceChildren(stat);
    more.hidden = !st.loaded || st.next == null || (!!st.err && !st.items.length);
    panel.replaceChildren(countEl, list ? list.el : '', status, more);
  }

  async function load(g) {
    const st = state[g];
    if (st.busy || st.next == null) return;
    st.busy = true; more.disabled = true;
    try {
      const page = await sp.artistReleasesPage(id, g, st.next, st.total);
      if (!alive) return;
      st.items.push(...page.items);
      st.next = page.next;
      st.total = page.total;
      st.loaded = true; st.err = null;
    } catch (e) {
      if (!alive) return;
      st.err = e; st.loaded = true;
    } finally { st.busy = false; more.disabled = false; }
    if (g === tab) { const y = scroll.scrollTop; paintPanel(); scroll.scrollTop = y; }
    paintTabs();
  }

  // Totals for the other tabs (one request each, cached and reused when the tab opens) so empty
  // tabs can be hidden.
  function peek() {
    for (const g of valid) {
      if (g === tab || state[g].total != null) continue;
      sp.artistAlbums(id, 0, g).then((r) => { if (!alive || state[g].total != null) return; state[g].total = r?.total ?? null; paintTabs(); }).catch(() => {});
    }
  }

  let alive = true;
  paintTabs();
  paintPanel();
  load(tab).then(peek);
  const offs = [onPlayingChange(() => list?.refresh()), bus.on('library:changed', () => list?.refresh())];
  return () => { alive = false; offs.forEach((o) => o()); list?.destroy(); };
}
