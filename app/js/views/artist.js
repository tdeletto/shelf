import { h, add, fill } from '../ui/dom.js';
import { art, albumRow, trackRow, saveButton, openInSpotify, attribution, loading, errorBox, empty } from '../ui/rows.js';
import { virtualList } from '../ui/virtual-list.js';
import { errorToast } from '../ui/toast.js';
import { plural } from '../ui/format.js';
import { header, hintOf, shuffled } from './common.js';
import * as library from '../library.js';
import * as sp from '../spotify.js';
import * as player from '../player.js';
import * as bus from '../bus.js';

export default async function artist(el, { id }) {
  let info = library.getArtist(id);
  const title = header(el, info?.name || 'Artist');
  const hero = h('div.hero.artist-hero');
  const actions = h('div.actions');
  const libSection = h('section.section.artist-library');
  const catalog = h('section.section.artist-catalog');
  add(el, hero, actions, libSection, catalog);
  let list = null;

  const paintHero = () => {
    fill(hero, art(info?.imgL || info?.img, info?.name, 'l round'), h('div.hero-text', h('p.hero-kind', 'Artist')));
    title.textContent = info?.name || 'Artist';
    document.title = `${info?.name || 'Artist'} · Shelf`;
    const t = document.getElementById('app-title'); if (t) t.textContent = info?.name || 'Artist';
  };

  const playSongs = (songs, i, t) => player.playUris(songs.map((s) => s.uri), i, { item: hintOf(t) }).catch(errorToast);

  const paintLibrary = () => {
    const { albums, songs } = library.artistLibrary(id);
    fill(actions, 
      h('button.btn.btn-play', { type: 'button', on: { click: () => (songs.length ? playSongs(songs, 0, songs[0]) : player.playContext(`spotify:artist:${id}`).catch(errorToast)) } }, 'Play'),
      songs.length > 1 && h('button.btn.btn-shuffle', { type: 'button', on: { click: () => { const s = shuffled(songs); playSongs(s, 0, s[0]); } } }, 'Shuffle'),
      saveButton({
        isSaved: () => library.isFollowed(id),
        save: (on) => library.setArtistFollowed(info?.raw || { id, name: info?.name, uri: `spotify:artist:${id}`, imgS: info?.imgS, img: info?.img, imgL: info?.imgL }, on),
        labels: ['Follow', 'Following'],
      }),
      openInSpotify(`spotify:artist:${id}`));
    list?.destroy();
    list = null;
    const kids = [];
    if (albums.length) kids.push(h('h2.section-title', `Albums in your library (${albums.length})`), h('div.static-list', { 'data-nav': '' }, albums.map((a) => albumRow(a, { showArtist: false }))));
    if (songs.length) {
      list = virtualList({ items: songs, label: 'All songs', className: 'vlist-songs', renderRow: (t, i) => trackRow(t, { hideArtistId: id, onPlay: () => playSongs(songs, i, t) }) });
      kids.push(h('h2.section-title', `All songs (${plural(songs.length, 'song')})`), list.el);
    }
    if (!kids.length) kids.push(empty('Nothing by this artist in your library yet.'));
    fill(libSection, ...kids);
  };

  // Catalog: "More by this artist on Spotify", 10 per page.
  let offset = 0;
  const grid = h('div.static-list', { 'data-nav': '' });
  const more = h('button.btn.btn-more', { type: 'button', on: { click: () => loadMore() } }, 'Load more');
  add(catalog, h('h2.section-title', 'More by this artist on Spotify'), grid, more, attribution(`spotify:artist:${id}`));
  async function loadMore() {
    more.disabled = true;
    const spinner = loading();
    grid.after(spinner);
    try {
      const page = await sp.artistAlbums(id, offset);
      for (const a of page.items) add(grid, albumRow(a, { showArtist: false }));
      offset += page.items.length;
      more.hidden = !page.next;
      if (!page.items.length && !offset) add(grid, empty('No albums found.'));
    } catch (e) {
      grid.after(errorBox(e, () => { e.box?.remove(); loadMore(); }));
      more.hidden = true;
    } finally { spinner.remove(); more.disabled = false; }
  }

  paintHero();
  paintLibrary();
  const off = bus.on('library:changed', paintLibrary);
  loadMore();
  // Full artist object (image, name) — cached on-device, one request per artist.
  sp.artist(id).then((a) => {
    library.noteArtistImages(a);
    info = { ...(info || {}), id, name: a.name, ...library.pickImages(a.images), raw: a };
    paintHero();
  }).catch((e) => { if (!info) fill(libSection, errorBox(e)); });

  return () => { off(); list?.destroy(); };
}
