// Song page (DESIGN §2.4.1): one track in liner style. Cover 200, SONG kicker, title, artist
// links, album link + year, track/duration meta, Play (album from this track) / Add to queue /
// library toggle / ⋯, "On this record" rows, attribution. Data: GET /tracks/{id} (cached).
import { h, icon } from '../ui/dom.js';
import { time } from '../ui/format.js';
import { errorToast, toast } from '../ui/toast.js';
import { listbox } from '../ui/listbox.js';
import {
  libToggle, trackLib, trackInfo, albumDesc, artistDesc, artistLinks, albumLink, attribution, copyText,
  errorState, emptyState, centered,
} from '../ui/rows.js';
import { actionSheet } from '../ui/sheet.js';
import { linerScreen, linerHead, fadeTitleOn } from './liner.js';
import { hintOf, onPlayingChange } from './common.js';
import * as library from '../library.js';
import * as sp from '../spotify.js';
import * as player from '../player.js';

const unavailable = (albumId) => emptyState({
  icon: 'song', title: 'This song isn’t available', body: 'Spotify can’t play it in your country, or it was removed.',
  action: albumId ? { label: 'Go to album', href: `#/album/${albumId}` } : null,
});

export default function song(ctx) {
  const { id } = ctx.params;
  const local = library.getTrack(id);
  const s = linerScreen(ctx, { title: local?.name || '', cls: 'song' });
  let list = null;
  let cleanupFade = () => {};
  let alive = true;
  const artistImgs = new Map();

  function render(t) {
    const i = trackInfo(t);
    const al = t.album || {};
    const year = (al.release_date || '').slice(0, 4);
    const single = al.album_type === 'single';
    const imgs = library.pickImages(al.images);
    const artists = (t.artists || []).filter((a) => a?.name);
    const firstArtist = artists.find((a) => a.id);
    const playable = t.is_playable !== false;
    s.setTitle(t.name);

    const albumLine = al.id || al.name
      ? h('p.song-album', single
        ? [albumLink(al.id, 'Single'), year ? ` · ${year}` : '']
        : ['From ', albumLink(al.id, al.name), year ? ` · ${year}` : ''])
      : null;
    const multiDisc = (t.disc_number || 1) > 1 || library.albumTracks(al.id).some((x) => x.disc > 1);
    const meta = [
      t.track_number ? `Track ${t.track_number}${al.total_tracks ? ` of ${al.total_tracks}` : ''}` : '',
      time(t.duration_ms || 0),
      multiDisc ? `Disc ${t.disc_number || 1}` : '',
      t.explicit ? 'Explicit' : '',
    ].filter(Boolean).join(' · ');
    const openMenu = () => actionSheet(t.name, [
      al.id && { label: 'Go to album', icon: 'album', href: `#/album/${al.id}` },
      firstArtist && { label: 'Go to artist', icon: 'artist', href: `#/artist/${firstArtist.id}` },
      { label: 'Open in Spotify', icon: 'external', href: library.openUrl(t.uri), external: true },
      { label: 'Copy link', icon: 'copy', fn: () => copyText(library.openUrl(t.uri), 'Link copied') },
    ]);
    s.setMenu(openMenu);
    const play = () => (al.uri || al.id
      ? player.playContext(al.uri || `spotify:album:${al.id}`, { offsetUri: t.uri, item: hintOf(t) })
      : player.playUris([t.uri], 0, { item: hintOf(t) })).catch(errorToast);
    const head = linerHead(ctx, {
      cover: h('div.cover.song-cover', imgs.imgL || imgs.img ? h('img', { src: imgs.imgL || imgs.img, alt: `Artwork: ${al.name || t.name}`, decoding: 'async', referrerpolicy: 'no-referrer', draggable: 'false' }) : null),
      kicker: 'Song',
      title: t.name,
      artistLine: artists.length ? h('p.l-artist', artistLinks(artists)) : null,
      desc: albumLine,
      meta,
      actions: h('div.l-actions',
        h('button.btn.solid', { type: 'button', disabled: !playable, on: { click: play } }, icon('play'), 'Play'),
        h('button.btn.outline', { type: 'button', disabled: !playable, on: { click: () => player.addToQueue(t.uri).then(() => toast('Added to queue')).catch(errorToast) } }, icon('queue'), 'Add to queue'),
        h('span.grow'),
        libToggle({ ...trackLib(i), name: t.name }),
        h('button.iconbtn', { type: 'button', 'aria-label': 'More', on: { click: openMenu } }, icon('more'))),
    });
    const note = playable ? null : h('p.song-note', { role: 'status' }, 'This song isn’t available. Spotify can’t play it in your country, or it was removed.');

    // "On this record": the album, then each artist (large targets for the links above).
    const rows = [
      ...(al.id ? [{ kind: 'album', a: al }] : []),
      ...artists.filter((a) => a.id).map((a) => ({ kind: 'artist', a })),
    ];
    list?.destroy();
    list = rows.length ? listbox({
      ctx, scroller: s.scroll, label: 'On this record', items: rows,
      textOf: (x) => x.a.name,
      row: (x) => (x.kind === 'album'
        ? albumDesc(x.a, { sub: [single ? 'Single' : al.album_type === 'compilation' ? 'Compilation' : 'Album', year].filter(Boolean).join(' · ') })
        : artistDesc({ ...x.a, ...(artistImgs.get(x.a.id) || library.getArtist(x.a.id) || {}), id: x.a.id, name: x.a.name }, { sub: 'Artist', withArt: true })),
    }) : null;
    s.body.replaceChildren(head.el, note || '', list ? h('h2.sect', 'On this record') : '', list ? list.el : '', h('footer.l-foot', attribution(t.uri)));
    cleanupFade();
    cleanupFade = fadeTitleOn(s.scroll, s.titleEl, head.h1);
    return artists;
  }

  // Artist photos for the rows: library copies first, else GET /artists/{id} (cached), at most 3.
  function fillArtistImages(t, artists) {
    const need = artists.filter((a) => a.id && !library.getArtist(a.id)?.imgS).slice(0, 3);
    if (!need.length) return;
    Promise.all(need.map((a) => sp.artist(a.id).then((x) => artistImgs.set(a.id, library.pickImages(x.images))).catch(() => {})))
      .then(() => { if (alive && artistImgs.size) render(t); });
  }

  // Instant render from the library copy, then the full track.
  if (local) {
    const a = library.getAlbum(local.albumId);
    render({
      id: local.id, uri: local.uri, name: local.name, duration_ms: local.dur, track_number: local.no, disc_number: local.disc,
      explicit: local.explicit, artists: local.artists,
      album: a
        ? { id: a.id, uri: a.uri, name: a.name, album_type: a.type, release_date: a.year ? String(a.year) : '', total_tracks: a.total, images: [{ url: a.imgL, width: 640 }, { url: a.img, width: 300 }, { url: a.imgS, width: 64 }].filter((x) => x.url) }
        : { id: local.albumId },
    });
  }
  const load = () => sp.track(id).then((t) => {
    if (!alive) return;
    if (!t?.id) throw Object.assign(new Error('Not found'), { code: 'NOT_FOUND', status: 404 });
    s.scroll.classList.remove('center');
    if (!s.body.isConnected) s.scroll.replaceChildren(s.body);
    fillArtistImages(t, render(t));
  }).catch((e) => {
    if (!alive) return;
    if (e?.status === 404 || e?.code === 'NOT_FOUND') { centered(s.scroll, unavailable(local?.albumId)); return; }
    if (local) { errorToast(e); return; } // keep the library version
    centered(s.scroll, errorState(e, () => { s.scroll.classList.remove('center'); s.scroll.replaceChildren(s.body); load(); }));
  });
  load();
  const off = onPlayingChange(() => list?.refresh());
  return () => { alive = false; off(); list?.destroy(); cleanupFade(); };
}
