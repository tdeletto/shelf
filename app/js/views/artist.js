// Artist page (liner style): image, name, "N albums · N songs in your library", Play / Shuffle /
// follow, "In your library" album card, then "All songs" and "More on Spotify".
import { h } from '../ui/dom.js';
import { plural } from '../ui/format.js';
import { errorToast } from '../ui/toast.js';
import { listbox } from '../ui/listbox.js';
import { libToggle, artistLib, albumDesc, menuDesc, attribution, copyText } from '../ui/rows.js';
import { actionSheet } from '../ui/sheet.js';
import { linerScreen, linerHead, playButtons, fadeTitleOn } from './liner.js';
import { hintOf, shuffled, onPlayingChange } from './common.js';
import * as library from '../library.js';
import * as sp from '../spotify.js';
import * as player from '../player.js';
import * as bus from '../bus.js';

export default function artist(ctx) {
  const { id } = ctx.params;
  let info = library.getArtist(id) || { id, name: '' };
  const s = linerScreen(ctx, { title: info.name, cls: 'artist' });
  let lists = [];
  let cleanupFade = () => {};

  function paint() {
    lists.forEach((l) => l.destroy());
    lists = [];
    const { albums, songs } = library.artistLibrary(id);
    const metaParts = [albums.length ? plural(albums.length, 'album') : '', songs.length ? plural(songs.length, 'song') : ''].filter(Boolean);
    const meta = metaParts.length ? `${metaParts.join(' · ')} in your library` : 'Nothing in your library yet';
    const playSongs = (list) => player.playUris(list.slice(0, 100).map((t) => t.uri), 0, { item: hintOf(list[0]) }).catch(errorToast);
    const src = info.imgL || info.img;
    const img = src
      ? h('img.artist-img', { src, alt: `Photo: ${info.name}`, decoding: 'async', referrerpolicy: 'no-referrer', draggable: 'false' })
      : h('div.artist-img.ph', { 'aria-hidden': 'true' });
    const uri = `spotify:artist:${id}`;
    s.setMenu(() => actionSheet(info.name || 'Artist', [
      { label: 'Open in Spotify', icon: 'external', href: library.openUrl(uri), external: true },
      { label: 'Copy link', icon: 'copy', fn: () => copyText(library.openUrl(uri), 'Link copied') },
    ]));
    const head = linerHead(ctx, {
      cover: img,
      title: info.name || 'Artist',
      meta,
      actions: h('div.l-actions',
        playButtons({
          play: () => (songs.length ? playSongs(songs) : player.playContext(`spotify:artist:${id}`).catch(errorToast)),
          shuffle: () => (songs.length ? playSongs(shuffled(songs)) : player.setShuffle(true).then(() => player.playContext(`spotify:artist:${id}`)).catch(errorToast)),
        }),
        h('span.grow'),
        libToggle({ ...artistLib(info.raw || { id, name: info.name, uri: `spotify:artist:${id}`, imgS: info.imgS, img: info.img, imgL: info.imgL }), name: info.name })),
    });
    const parts = [head.el];
    if (albums.length) {
      const lb = listbox({ ctx, scroller: s.scroll, label: 'In your library', items: albums, row: (a) => albumDesc(a, { sub: a.year ? String(a.year) : '' }) });
      lists.push(lb);
      parts.push(h('h2.sect', 'In your library'), lb.el);
    }
    const more = listbox({
      ctx, scroller: s.scroll, label: `More by ${info.name}`, textOf: (x) => x[1],
      items: [
        ...(songs.length ? [[`#/artist/${id}/songs`, 'All songs', songs.length.toLocaleString(), '']] : []),
        [`#/artist/${id}/more`, 'More on Spotify', '', 'Albums and singles not in your library'],
      ],
      row: ([href, title, count, sub]) => menuDesc(href, title, { count, sub }),
    });
    lists.push(more);
    more.el.classList.add('artist-more');
    parts.push(more.el, attribution(`spotify:artist:${id}`));
    if (albums.length) more.el.style.marginTop = '16px'; else more.el.style.marginTop = '24px';
    s.body.replaceChildren(...parts);
    s.setTitle(info.name);
    cleanupFade();
    cleanupFade = fadeTitleOn(s.scroll, s.titleEl, head.h1);
  }
  paint();
  let alive = true;
  sp.artist(id).then((a) => {
    if (!alive) return;
    library.noteArtistImages(a);
    info = { ...info, id, name: a.name, ...library.pickImages(a.images), raw: a };
    paint();
  }).catch((e) => { if (alive && !info.name) errorToast(e); });
  const offs = [bus.on('library:changed', paint), onPlayingChange(() => lists.forEach((l) => l.refresh()))];
  return () => { alive = false; offs.forEach((o) => o()); lists.forEach((l) => l.destroy()); cleanupFade(); };
}
