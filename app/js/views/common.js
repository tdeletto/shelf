// Helpers shared by views.
import { h, icon } from '../ui/dom.js';
import { screen, pullToRefresh } from '../ui/screen.js';
import { listbox, skeleton } from '../ui/listbox.js';
import { azIndex } from '../ui/az.js';
import { emptyState, centered, trackInfo } from '../ui/rows.js';
import { genreChip } from '../ui/genrepicker.js';
import { setPref } from '../config.js';
import * as filter from '../genrefilter.js';
import * as library from '../library.js';
import * as player from '../player.js';
import * as bus from '../bus.js';

/** Player hint built from a track so Now Playing updates instantly (optimistic UI). */
export function hintOf(t) {
  const i = trackInfo(t);
  const al = i.album || library.getAlbum(i.albumId);
  return { id: i.id, uri: i.uri, name: i.name, dur: i.dur, artists: i.artists, album: al ? { id: al.id, name: al.name, imgS: al.imgS, img: al.img, imgL: al.imgL } : i.imgS ? { id: i.albumId, name: i.albumName, imgS: i.imgS, img: i.img, imgL: i.img } : null };
}

export function shuffled(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Songs "Shuffle my library" draws from: liked songs and every song on saved albums, once each. */
export function libraryPool() {
  const seen = new Set();
  return library.songs(true).filter((t) => {
    const k = `${t.name}|${t.artists[0]?.id || ''}`.toLowerCase(); // the same song liked and on an album
    return !seen.has(k) && seen.add(k);
  });
}
/** Reorders so the same artist isn't heard twice in a row where that can be avoided. */
export function spread(tracks) {
  const rest = tracks.slice(0, 100);
  const list = [];
  while (rest.length) {
    const last = list[list.length - 1]?.artists[0]?.id;
    const i = rest.findIndex((t) => t.artists[0]?.id !== last);
    list.push(...rest.splice(Math.max(0, i), 1));
  }
  return list;
}
/** Play 100 random library songs (the most one request takes), from one genre or all of them. */
export function shuffleLibrary(genre = '') {
  const list = spread(shuffled(filter.apply('songs', libraryPool(), genre)));
  if (!list.length) return Promise.resolve();
  return player.playUris(list.map((t) => t.uri), 0, { item: hintOf(list[0]) });
}

/** Opens a list's covers carousel and remembers the choice for next time. */
export const coversButton = (hash, one) => h('a.iconbtn.covers-view', { href: hash, 'aria-label': 'Browse covers', on: { click: () => setPref(`${one}View`, 'covers') } }, icon('covers'));

/** Calls fn when the playing track or context changes (for "playing" row marks). */
export function onPlayingChange(fn) {
  let key = '';
  const handler = (s) => {
    const k = `${s?.item?.id || ''}|${s?.contextUri || ''}`;
    if (k !== key) { key = k; fn(s); }
  };
  handler(player.state());
  return bus.on('player:state', handler);
}

/** Library-backed A–Z list screen with skeleton, empty state, A–Z index and pull-to-refresh. */
export function libraryScreen(ctx, { title, items, desc, letter, empty, label, textOf, className = '', right = [], azEnabled, filterKind = '' }) {
  const { scroll } = screen(ctx, { title, right });
  const wrap = h('div');
  const chip = filterKind ? genreChip(filterKind) : null;
  const show = () => { if (wrap.parentNode !== scroll) { scroll.classList.remove('center'); scroll.replaceChildren(...[chip?.el, wrap].filter(Boolean)); } };
  show();
  pullToRefresh(scroll);
  let list = null;
  let az = null;

  function paint() {
    const data = filterKind ? filter.apply(filterKind, items()) : items();
    if (!data.length) {
      list?.destroy(); list = null;
      az?.destroy(); az?.sync?.();
      if (!library.hasData() || library.syncing()) {
        scroll.classList.remove('center');
        wrap.replaceChildren(h('p.sync-line', { role: 'status' }, library.progressText()), skeleton({ rows: 4, art: className.includes('art'), letter: !!letter, groups: 3 }));
        show();
        return;
      }
      const g = filterKind && filter.get(filterKind);
      if (g) {
        show();
        wrap.replaceChildren(emptyState({ icon: 'genre', title: `No ${g} ${title.toLowerCase()}`, body: 'Nothing in this list matches that genre.', action: { label: 'Show all genres', fn: () => filter.set(filterKind, '') } }));
        return;
      }
      centered(scroll, emptyState({ ...empty, action: empty.action || { label: 'Search Spotify', href: '#/search' } }));
      return;
    }
    show();
    if (list) { list.setItems(data); az?.sync(); return; }
    list = listbox({ ctx, scroller: scroll, label: label || title, items: data, row: (it, i) => desc(it, i, list), letterOf: letter, textOf, className });
    wrap.replaceChildren(list.el);
    if (letter) az = azIndex(ctx.el, scroll, list, azEnabled ? { enabled: azEnabled } : {});
  }
  const rebuild = () => { list?.destroy(); az?.destroy(); az = null; list = null; ctx.el.querySelectorAll('.az, .az-bubble').forEach((n) => n.remove()); scroll.classList.remove('has-az'); scroll.scrollTop = 0; paint(); };
  paint();
  const offs = [
    bus.on('genre:filter', (k) => { if (k === filterKind) rebuild(); }),
    bus.on('library:changed', paint),
    bus.on('library:sync-end', paint),
    bus.on('library:progress', () => { const l = wrap.querySelector('.sync-line'); if (l) l.textContent = library.progressText(); }),
    onPlayingChange(() => list?.refresh()),
  ];
  return {
    get list() { return list; },
rebuild,
    cleanup: () => { chip?.destroy(); offs.forEach((o) => o()); list?.destroy(); az?.destroy(); },
  };
}
