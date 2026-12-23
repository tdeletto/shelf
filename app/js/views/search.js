// Search the catalogue: 44px field (autofocus, 300ms debounce, clear), tabs All · Artists ·
// Albums · Songs · Playlists. All shows 3 per type with "Show all"; type tabs fetch 10 per request
// with "Show more" (never infinite scroll). Add toggles with Undo toasts. Recent searches (8).
import { h, icon } from '../ui/dom.js';
import { screen } from '../ui/screen.js';
import { listbox, skeleton } from '../ui/listbox.js';
import { artistDesc, albumDesc, songDesc, playlistDesc, emptyState, errorState, centered } from '../ui/rows.js';
import { errorToast } from '../ui/toast.js';
import { names } from '../ui/format.js';
import { hintOf, onPlayingChange } from './common.js';
import * as library from '../library.js';
import * as sp from '../spotify.js';
import * as player from '../player.js';
import * as router from '../router.js';
import * as bus from '../bus.js';

const TABS = [['all', 'All'], ['artist', 'Artists'], ['album', 'Albums'], ['track', 'Songs'], ['playlist', 'Playlists']];
const SECTION = { artist: 'Artists', album: 'Albums', track: 'Songs', playlist: 'Playlists' };
const RECENT = 'shelf.recentSearches';
const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT) || '[]'); } catch { return []; } };
function remember(q) {
  if (!q || q.length < 2) return;
  localStorage.setItem(RECENT, JSON.stringify([q, ...recent().filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 8)));
}

export default function search(ctx) {
  let q = ctx.memo.q ?? ctx.query.q ?? '';
  let tab = ctx.memo.tab ?? (SECTION[ctx.query.type] ? ctx.query.type : 'all');
  const s = screen(ctx, { title: 'Search', search: false });
  const input = h('input.q#search-input', { type: 'search', value: q, placeholder: 'Artists, albums, songs, playlists', 'aria-label': 'Search Spotify', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search', 'data-autofocus': '' });
  const clearBtn = h('button.clear', { type: 'button', 'aria-label': 'Clear search', hidden: !q, on: { click: () => { input.value = ''; clearBtn.hidden = true; run(); input.focus(); } } }, icon('close'));
  const bar = h('div.searchbar', h('form.field.search', { role: 'search', on: { submit: (e) => { e.preventDefault(); clearTimeout(timer); run(); remember(input.value.trim()); input.blur(); } } }, icon('search'), input, clearBtn));
  const tabs = h('div.tabs', { role: 'tablist', 'aria-label': 'Result type' });
  ctx.el.insertBefore(bar, s.scroll);
  ctx.el.insertBefore(tabs, s.scroll);
  const results = h('div.results', { id: 'search-results' });
  s.scroll.append(results);
  s.scroll.addEventListener('click', () => remember(q), true);
  let lists = [];
  let timer = 0;
  let seq = 0;
  let alive = true;
  ctx.onSave(() => router.setMemo(ctx.hash, { q, tab }));

  function paintTabs() {
    const hadFocus = tabs.contains(document.activeElement);
    tabs.replaceChildren(...TABS.map(([k, l]) => h('button', {
      type: 'button', role: 'tab', id: `search-tab-${k}`, 'aria-selected': String(k === tab), 'aria-controls': 'search-results', tabindex: k === tab ? '0' : '-1',
      on: { click: () => { tab = k; paintTabs(); run(); } },
    }, l)));
    results.setAttribute('role', 'tabpanel');
    results.setAttribute('aria-labelledby', `search-tab-${tab}`);
    if (hadFocus) tabs.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
  }
  // Tablist keys (R7-3): ←/→ wrap, Home/End; the selected tab keeps focus (roving tabindex).
  tabs.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
    const i = TABS.findIndex(([k]) => k === tab);
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? TABS.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length;
    e.preventDefault(); e.stopPropagation();
    tab = TABS[j][0]; paintTabs(); run();
  });
  paintTabs();
  input.addEventListener('input', () => { clearBtn.hidden = !input.value; clearTimeout(timer); timer = setTimeout(run, 300); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { const first = results.querySelector('[role="list"] [data-primary][tabindex="0"], [role="listbox"]'); if (first) { e.preventDefault(); first.focus(); } }
    if (e.key === 'Escape' && input.value) { e.stopPropagation(); input.value = ''; clearBtn.hidden = true; run(); }
  });

  const descFor = (type, items) => (it, i) => {
    if (type === 'artist') return artistDesc(it, { lib: true, sub: library.isFollowed(it.id) ? 'In your library' : 'Artist' });
    if (type === 'album') return albumDesc(it, { lib: true, sub: [names(it.artists), (it.release_date || '').slice(0, 4)].filter(Boolean).join(' · ') });
    if (type === 'track') {
      return songDesc(it, {
        lib: true,
        sub: [names(it.artists), it.album?.name].filter(Boolean).join(' · '),
        play: () => player.playUris(items.slice(i, i + 100).map((x) => x.uri), 0, { item: hintOf(it) }).catch(errorToast),
      });
    }
    return playlistDesc({ id: it.id, uri: it.uri, name: it.name, ownerId: it.owner?.id || '', ownerName: it.owner?.display_name || it.owner?.id, total: (it.items || it.tracks)?.total, ...library.pickImages(it.images) });
  };

  function clearLists() { lists.forEach((l) => l.destroy()); lists = []; }
  function makeList(type, items) {
    const l = listbox({ ctx, scroller: s.scroll, label: SECTION[type], items, virtual: false, actions: true, row: descFor(type, items) });
    lists.push(l);
    return l;
  }

  function startState() {
    const rs = recent();
    const parts = [];
    if (rs.length) {
      const l = listbox({ ctx, scroller: s.scroll, label: 'Recent searches', items: rs, textOf: (x) => x, row: (text) => ({ action: () => { input.value = text; clearBtn.hidden = false; run(); }, render: () => rowElSimple(text) }) });
      lists.push(l);
      parts.push(h('h2.sect', 'Recent searches', h('button.sect-more', { type: 'button', on: { click: () => { localStorage.removeItem(RECENT); run(); } } }, 'Clear all')), l.el);
    }
    return { parts, empty: emptyState({ icon: 'search', title: 'Search all of Spotify', body: 'Find artists, albums, songs and playlists. Add anything to your library in one tap.' }) };
  }

  async function run() {
    clearTimeout(timer);
    q = input.value.trim().slice(0, 250);
    history.replaceState(history.state, '', `#/search${q ? `?q=${encodeURIComponent(q)}${tab !== 'all' ? `&type=${tab}` : ''}` : ''}`);
    const mine = ++seq;
    clearLists();
    s.scroll.classList.remove('center');
    if (q.length < 1) {
      const st = startState();
      if (st.parts.length) results.replaceChildren(h('div.state-box', st.empty), ...st.parts);
      else { results.replaceChildren(st.empty); s.scroll.classList.add('center'); }
      if (results.parentNode !== s.scroll) s.scroll.replaceChildren(results);
      return;
    }
    if (results.parentNode !== s.scroll) s.scroll.replaceChildren(results);
    results.replaceChildren(skeleton({ rows: 3, groups: tab === 'all' ? 3 : 1, letter: tab === 'all' }));
    const types = tab === 'all' ? ['artist', 'album', 'track', 'playlist'] : [tab];
    try {
      const res = tab === 'all' ? await sp.search(q, types, 0) : null;
      const one = tab === 'all' ? null : await sp.searchPage(q, tab, 0);
      if (mine !== seq || !alive) return;
      const pages = one ? { [tab]: one } : Object.fromEntries(types.map((t) => [t, res?.[`${t}s`] || { items: [], next: null }]));
      const anyHits = types.some((t) => pages[t].items.filter(Boolean).length);
      if (!anyHits) { centered(s.scroll, emptyState({ icon: 'search', title: `Nothing found for “${q}”`, body: 'Check the spelling, or try fewer words.' })); return; }
      if (tab === 'all') {
        const parts = [];
        for (const t of types) {
          const items = pages[t].items.filter(Boolean);
          if (!items.length) continue;
          parts.push(h('h2.sect', SECTION[t], h('button.sect-more', { type: 'button', on: { click: () => { tab = t; paintTabs(); run(); } } }, 'Show all')), makeList(t, items.slice(0, 3)).el);
        }
        results.replaceChildren(...parts);
      } else {
        const items = pages[tab].items.filter(Boolean);
        const list = makeList(tab, items);
        let next = one.next;
        let total = one.total;
        const more = h('button.more-btn', { type: 'button', hidden: next == null, on: { click: async () => {
          more.disabled = true;
          try {
            const p = await sp.searchPage(q, tab, next, { total });
            if (mine !== seq) return;
            items.push(...p.items);
            next = p.next;
            total = p.total;
            list.setItems([...items]);
            more.hidden = next == null;
          } catch (e) { errorToast(e); }
          more.disabled = false;
        } } }, 'Show more');
        results.replaceChildren(h('div.sect.first', SECTION[tab]), list.el, more);
      }
    } catch (e) {
      if (mine === seq && alive) centered(s.scroll, errorState(e, run));
    }
  }
  run();
  if (!ctx.desktop || ctx.slot === 'menu') requestAnimationFrame(() => { if (!q) input.focus(); });
  const offs = [onPlayingChange(() => lists.forEach((l) => l.refresh())), bus.on('library:changed', () => lists.forEach((l) => l.refresh()))];
  return () => { alive = false; clearTimeout(timer); clearLists(); offs.forEach((o) => o()); };
}

function rowElSimple(text) {
  return h('div.row', { title: text }, icon('clock', 'lead'), h('div.txt', h('div.t', text)));
}
