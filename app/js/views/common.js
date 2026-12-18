// Helpers shared by views.
import { h } from '../ui/dom.js';
import { screen, pullToRefresh } from '../ui/screen.js';
import { listbox, skeleton } from '../ui/listbox.js';
import { azIndex } from '../ui/az.js';
import { emptyState, centered, trackInfo } from '../ui/rows.js';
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
export function libraryScreen(ctx, { title, items, desc, letter, empty, label, textOf, className = '', right = [], azEnabled }) {
  const { scroll } = screen(ctx, { title, right });
  const wrap = h('div');
  scroll.append(wrap);
  pullToRefresh(scroll);
  let list = null;
  let az = null;

  function paint() {
    const data = items();
    if (!data.length) {
      list?.destroy(); list = null;
      az?.destroy(); az?.sync?.();
      if (!library.hasData() || library.syncing()) {
        scroll.classList.remove('center');
        wrap.replaceChildren(h('p.sync-line', { role: 'status' }, library.progressText()), skeleton({ rows: 4, art: className.includes('art'), letter: !!letter, groups: 3 }));
        if (wrap.parentNode !== scroll) scroll.replaceChildren(wrap);
        return;
      }
      centered(scroll, emptyState({ ...empty, action: empty.action || { label: 'Search Spotify', href: '#/search' } }));
      return;
    }
    if (wrap.parentNode !== scroll) { scroll.classList.remove('center'); scroll.replaceChildren(wrap); }
    if (list) { list.setItems(data); az?.sync(); return; }
    list = listbox({ ctx, scroller: scroll, label: label || title, items: data, row: (it, i) => desc(it, i, list), letterOf: letter, textOf, className });
    wrap.replaceChildren(list.el);
    if (letter) az = azIndex(ctx.el, scroll, list, azEnabled ? { enabled: azEnabled } : {});
  }
  paint();
  const offs = [
    bus.on('library:changed', paint),
    bus.on('library:sync-end', paint),
    bus.on('library:progress', () => { const l = wrap.querySelector('.sync-line'); if (l) l.textContent = library.progressText(); }),
    onPlayingChange(() => list?.refresh()),
  ];
  return {
    get list() { return list; },
    rebuild() { list?.destroy(); az?.destroy(); az?.sync && (az = null); list = null; ctx.el.querySelectorAll('.az, .az-bubble').forEach((n) => n.remove()); scroll.classList.remove('has-az'); scroll.scrollTop = 0; paint(); },
    cleanup: () => { offs.forEach((o) => o()); list?.destroy(); az?.destroy(); },
  };
}
