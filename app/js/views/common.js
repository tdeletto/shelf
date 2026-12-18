// Helpers shared by views.
import { h, add, fill } from '../ui/dom.js';
import { setTitle } from '../router.js';
import { virtualList } from '../ui/virtual-list.js';
import { syncStatus } from '../ui/sync-status.js';
import { trackInfo } from '../ui/rows.js';
import * as library from '../library.js';
import * as bus from '../bus.js';

export function header(el, title, ...extra) {
  setTitle(title);
  const h1 = h('h1.view-title', { tabindex: '-1' }, title);
  add(el, h('header.view-header', h1, ...extra));
  return h1;
}

/** Player hint built from a track row so Now Playing updates instantly (optimistic UI). */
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

/** A library-backed, virtualized, A–Z list view. Shows sync progress before the first sync. */
export function libraryList(el, { title, items, renderRow, letter, emptyText, toolbar, label, className }) {
  header(el, title);
  const status = syncStatus();
  if (toolbar) add(el, h('div.toolbar', toolbar));
  add(el, status);
  const list = virtualList({ items: items(), renderRow, letterOf: letter, label: label || title, className });
  const emptyEl = h('p.state.state-empty', emptyText);
  const paintEmpty = () => { emptyEl.hidden = list.items.length > 0 || library.syncing() || !library.hasData(); };
  add(el, emptyEl, h('div.list-wrap', list.el, letter ? list.rail : null));
  paintEmpty();
  const off = bus.on('library:changed', () => { list.setItems(items()); paintEmpty(); });
  const off2 = bus.on('library:sync-end', paintEmpty);
  return {
    list,
    cleanup: () => { off(); off2(); status.destroy(); list.destroy(); },
  };
}
