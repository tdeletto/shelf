// Album liner page: cover, title, artist line, meta, Play / Shuffle / library / ⋯, track list
// with disc headers and guest artists, release date, © ℗ lines and attribution.
import { h, icon } from '../ui/dom.js';
import { names, plural, longTime } from '../ui/format.js';
import { errorToast } from '../ui/toast.js';
import { libToggle, albumLib, albumMenu, attribution, errorState, centered } from '../ui/rows.js';
import { linerScreen, linerHead, coverEl, playButtons, trackList, skeletonTracks, fadeTitleOn, releasedLine, copyrightLines } from './liner.js';
import { hintOf, shuffled, onPlayingChange } from './common.js';
import * as library from '../library.js';
import * as sp from '../spotify.js';
import * as player from '../player.js';

async function fetchAlbum(id) {
  const a = await sp.album(id);
  const items = [...(a.tracks?.items || [])];
  for (let off = items.length; off < (a.tracks?.total || 0); off += 50) {
    const page = await sp.albumTracks(id, off);
    items.push(...page.items);
    if (!page.next) break;
  }
  const meta = { id: a.id, uri: a.uri, name: a.name, images: a.images, artists: a.artists, release_date: a.release_date, album_type: a.album_type, total_tracks: a.total_tracks };
  return { raw: a, tracks: items.filter((t) => t?.id).map((t) => ({ ...library.normTrack(t, id), raw: { ...t, album: meta } })) };
}

export default function album(ctx) {
  const { id } = ctx.params;
  const local = library.getAlbum(id);
  const s = linerScreen(ctx, { title: local?.name || '' });
  let cleanupFade = () => {};
  let tl = null;
  let full = null;

  function render(a, tracks, raw) {
    s.setTitle(a.name);
    const albumArtistIds = new Set(a.artists.map((x) => x.id));
    const dur = tracks.reduce((sum, t) => sum + t.dur, 0);
    const label = raw?.label || '';
    const meta = [a.year || '', label, tracks.length ? `${plural(tracks.length, 'song')}, ${longTime(dur)}` : ''].filter(Boolean).join(' · ');
    const play = (i) => {
      const t = tracks[i];
      if (!t) return;
      player.playContext(a.uri, { offsetUri: t.uri, item: hintOf({ ...t, albumId: id }) }).catch(errorToast);
    };
    const lib = libToggle({ ...albumLib(id), name: a.name });
    const openMenu = () => albumMenu({ id, uri: a.uri, name: a.name, artists: a.artists }, tracks);
    s.setMenu(openMenu);
    const head = linerHead(ctx, {
      cover: coverEl(a.imgL || a.img, a.name),
      title: a.name,
      artistLine: h('p.l-artist', a.artists.flatMap((ar, i) => [i ? ', ' : '', ar.id ? h('a', { href: `#/artist/${ar.id}` }, ar.name) : ar.name])),
      meta,
      actions: h('div.l-actions',
        playButtons({
          play: () => play(0),
          shuffle: () => { const sh = shuffled(tracks); if (sh.length) player.playUris(sh.slice(0, 100).map((t) => t.uri), 0, { item: hintOf({ ...sh[0], albumId: id }) }).catch(errorToast); },
        }),
        h('span.grow'),
        lib,
        h('button.iconbtn', { type: 'button', 'aria-label': 'More', on: { click: openMenu } }, icon('more'))),
    });
    const multiDisc = tracks.some((t) => t.disc > 1);
    if (!tl) tl = trackList({ ctx, scroller: s.scroll, label: `Tracks of ${a.name}`, onPlay: play, selectId: ctx.query.track || null });
    tl.set(tracks.map((t, i) => {
      const guests = t.artists.filter((x) => !albumArtistIds.has(x.id));
      return { t, number: t.no || i + 1, guest: guests.length ? names(guests) : '', disc: multiDisc && (i === 0 || tracks[i - 1].disc !== t.disc) ? t.disc : null };
    }));
    const foot = h('footer.l-foot',
      raw ? h('p', releasedLine(raw.release_date, raw.release_date_precision)) : (a.year ? h('p', `Released ${a.year}`) : null),
      raw?.copyrights?.length ? h('p', copyrightLines(raw.copyrights).flatMap((l, i) => [i ? h('br') : null, l])) : null,
      attribution(a.uri));
    s.body.replaceChildren(head.el, raw || tracks.length ? tl.el : skeletonTracks(8), foot);
    cleanupFade();
    cleanupFade = fadeTitleOn(s.scroll, s.titleEl, head.h1);
  }

  // Instant render from the library, then the full album (label, © ℗, all tracks).
  if (local) render(local, library.albumTracks(id).length >= local.total ? library.albumTracks(id) : [], null);
  else s.body.replaceChildren(skeletonTracks(8));
  let alive = true;
  const load = () => fetchAlbum(id).then(({ raw, tracks }) => {
    if (!alive) return;
    full = { a: library.normAlbum(raw, library.getAlbum(id)), tracks, raw };
    s.scroll.classList.remove('center');
    if (!s.body.isConnected) s.scroll.replaceChildren(s.body);
    render(full.a, full.tracks, full.raw);
  }).catch((e) => {
    if (!alive) return;
    if (local && library.albumTracks(id).length) return; // keep the library version
    centered(s.scroll, errorState(e, () => { s.scroll.classList.remove('center'); s.scroll.replaceChildren(s.body); load(); }));
  });
  load();
  const off = onPlayingChange(() => tl?.refresh());
  return () => { alive = false; off(); cleanupFade(); };
}
