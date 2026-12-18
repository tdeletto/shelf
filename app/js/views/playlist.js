import { h, add, fill } from '../ui/dom.js';
import { art, trackRow, openInSpotify, attribution, loading, errorBox } from '../ui/rows.js';
import { virtualList } from '../ui/virtual-list.js';
import { errorToast } from '../ui/toast.js';
import { plural } from '../ui/format.js';
import { header, hintOf } from './common.js';
import * as library from '../library.js';
import * as sp from '../spotify.js';
import * as player from '../player.js';

export default async function playlist(el, { id }) {
  let meta = library.getPlaylist(id);
  const title = header(el, meta?.name || 'Playlist');
  const hero = h('div.hero.playlist-hero');
  const status = h('div.list-status');
  const tracks = [];
  const play = (t) => player.playContext(`spotify:playlist:${id}`, { offsetUri: t.uri, item: hintOf(t) }).catch(errorToast);
  const list = virtualList({ items: tracks, label: 'Playlist songs', className: 'vlist-songs', renderRow: (t) => trackRow(t, { onPlay: play }) });
  const paintHero = () => {
    title.textContent = meta?.name || 'Playlist';
    fill(hero, art(meta?.imgL || meta?.img, meta?.name, 'l'),
      h('div.hero-text', h('p.hero-kind', 'Playlist'), meta?.ownerName && h('p.hero-meta', `By ${meta.ownerName} · ${plural(meta.total || 0, 'song')}`)));
  };
  paintHero();
  add(el, hero,
    h('div.actions',
      h('button.btn.btn-play', { type: 'button', on: { click: () => player.playContext(`spotify:playlist:${id}`, { position: 0 }).catch(errorToast) } }, 'Play'),
      openInSpotify(`spotify:playlist:${id}`)),
    list.el, status, attribution(`spotify:playlist:${id}`));

  if (!meta) {
    sp.playlist(id).then((p) => {
      meta = { id, name: p.name, ownerName: p.owner?.display_name || p.owner?.id, total: (p.items || p.tracks)?.total ?? 0, ...library.pickImages(p.images) };
      paintHero();
    }).catch(() => {});
  }

  // Load pages of 100 as the user scrolls near the end (saves quota on huge playlists).
  let next = 0;
  let busy = false;
  let alive = true;
  async function loadMore() {
    if (busy || next == null || !alive) return;
    busy = true;
    fill(status, loading());
    try {
      const page = await sp.playlistItems(id, next);
      if (!alive) return;
      for (const it of page.items) {
        const t = it.item || it.track;
        if (t && t.type !== 'episode' && t.id && !it.is_local) tracks.push(t);
      }
      next = page.next ? next + page.items.length : null;
      list.setItems(tracks);
      fill(status, next == null && !tracks.length ? h('p.state.state-empty', 'This playlist is empty.') : '');
    } catch (e) {
      fill(status, errorBox(e, e.code === 'PLAYLIST_FORBIDDEN' ? null : () => loadMore()));
      if (e.code === 'PLAYLIST_FORBIDDEN') next = null;
    } finally { busy = false; }
    nearEnd();
  }
  const nearEnd = () => { if (alive && next != null && scrollY + innerHeight * 2.5 > document.documentElement.scrollHeight) loadMore(); };
  addEventListener('scroll', nearEnd, { passive: true });
  loadMore();
  return () => { alive = false; removeEventListener('scroll', nearEnd); list.destroy(); };
}
