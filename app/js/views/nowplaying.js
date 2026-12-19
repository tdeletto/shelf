// Now Playing. Phone/tablet: full screen layer (chevron-down closes, swipe down dismisses).
// Desktop: right pane with art 360 and the same text stack; transport lives in the bar.
import { h, icon, setIcon } from '../ui/dom.js';
import { art, libToggle, trackLib, attribution, emptyState, openInSpotify, spotifyLogo, artistLinks, albumLink } from '../ui/rows.js';
import { errorToast } from '../ui/toast.js';
import { time } from '../ui/format.js';
import { outputPill } from '../ui/pill.js';
import { scrubber, volumeSlider, transportButtons } from '../ui/controls.js';
import * as router from '../router.js';
import * as player from '../player.js';
import * as library from '../library.js';
import * as bus from '../bus.js';

export function contextLabel(s) {
  const uri = s?.contextUri || '';
  const type = uri.split(':')[1];
  const id = uri.split(':')[2];
  if (type === 'album') return { caps: 'Playing from album', name: library.getAlbum(id)?.name || s?.item?.album?.name || '' };
  if (type === 'playlist') return { caps: 'Playing from playlist', name: library.getPlaylist(id)?.name || '' };
  if (type === 'artist') return { caps: 'Playing from artist', name: library.getArtist(id)?.name || s?.item?.artists?.[0]?.name || '' };
  if (type === 'collection' || uri.includes(':collection')) return { caps: 'Playing from library', name: 'Liked songs' };
  return { caps: 'Playing from library', name: s?.item ? 'Your songs' : '' };
}

export default function nowPlaying(ctx) {
  const inPane = ctx.desktop && ctx.slot === 'pane';
  router.setTitle('Now Playing');
  const fromCaps = h('span.caps');
  const fromName = h('span.from');
  const from = h('div.np-from', fromCaps, fromName);
  if (!inPane) {
    ctx.el.append(h('header.topbar',
      h('div.tb-l', h('button.iconbtn', { type: 'button', 'aria-label': 'Close Now Playing', on: { click: () => router.back() } }, icon('chevron-down'))),
      h('div.tb-t', from),
      h('div.tb-r', h('a.iconbtn', { href: '#/queue', 'aria-label': 'Up next' }, icon('queue')))));
  }
  const body = h('div.np', { class: inPane ? 'np-pane' : '' });
  // The region's heading, for screen readers; the track title below is a subheading.
  body.append(h('h1.vh', { tabindex: '-1' }, 'Now Playing'));
  if (inPane) body.append(from);
  ctx.el.append(body);

  const artEl = h('div.np-art');
  const title = h('h2.np-title', { tabindex: '-1' });
  const artistEl = h('p.np-artist');
  const albumEl = h('p.np-album');
  const libSlot = h('span');
  const scrub = scrubber();
  const transport = transportButtons();
  // Desktop pane: transport lives in the bar, but the pane keeps its own play/pause so Shift+N
  // can land focus on it inside the region.
  const paneIcon = icon('play');
  const panePlay = inPane ? h('button.playbtn.sm.np-play', { type: 'button', 'aria-label': 'Play', on: { click: () => player.toggle().catch(errorToast) } }, paneIcon) : null;
  const vol = volumeSlider();
  const pill = outputPill();
  const openSp = h('div.open-wrap');
  const foot = h('div.np-foot', inPane ? null : pill.el, openSp);
  const main = h('div.np-main',
    artEl,
    h('div.np-head', h('div.txt', title, artistEl, albumEl), libSlot, panePlay),
    inPane ? null : scrub.el,
    inPane ? null : transport.el,
    inPane ? null : vol.el);
  const idle = h('div.np-idle', emptyState({ icon: 'song', title: 'Nothing playing', body: 'Pick something from your library.', action: { label: 'Browse library', href: '#/' } }));
  body.append(idle, main, foot);
  main.style.display = 'contents';

  let lastId = null;
  function paint(s = player.state()) {
    const it = s?.item;
    idle.hidden = !!it;
    main.hidden = !it;
    from.hidden = !it;
    if (panePlay) {
      setIcon(paneIcon, s?.isPlaying ? 'pause' : 'play');
      panePlay.setAttribute('aria-label', s?.isPlaying ? 'Pause' : 'Play');
    }
    if (!it) { openSp.replaceChildren(); lastId = null; return; }
    const c = contextLabel(s);
    fromCaps.textContent = c.caps;
    fromName.textContent = c.name;
    if (it.id !== lastId) {
      lastId = it.id;
      artEl.replaceChildren(it.album?.imgL || it.album?.img ? art(it.album.imgL || it.album.img, { cls: 'np-img', label: `Artwork: ${it.album?.name || it.name}` }) : '');
      // The title is a button to the Song page (§2.4.1).
      title.replaceChildren(it.id ? h('button.np-title-btn', { type: 'button', on: { click: () => router.navigate(`#/track/${it.id}`) } }, it.name) : it.name);
      title.title = it.name;
      artistEl.replaceChildren(...artistLinks(it.artists));
      const al = it.album?.id ? library.getAlbum(it.album.id) : null;
      albumEl.replaceChildren(it.album?.id ? albumLink(it.album.id, it.album.name) : it.album?.name || '', al?.year ? ` · ${al.year}` : '');
      libSlot.replaceChildren(it.id ? libToggle({ ...trackLib(trackForLibrary(it)), name: it.name }) : '');
      openSp.replaceChildren(spotifyLogo(), openInSpotify(it.uri));
    }
  }
  paint();
  const offs = [bus.on('player:state', paint), bus.on('library:changed', () => { lastId = null; paint(); })];
  if (!player.state()) player.refresh();
  return () => { offs.forEach((o) => o()); scrub.destroy(); transport.destroy(); vol.destroy(); pill.destroy(); };
}

/** A library-shaped track from the player item (so "like" can index it with art). */
export function trackForLibrary(it) {
  const al = it.album;
  return {
    id: it.id, uri: it.uri, name: it.name, duration_ms: it.dur, artists: it.artists,
    album: al ? { id: al.id, uri: `spotify:album:${al.id}`, name: al.name, artists: it.artists,
      images: [{ url: al.imgL, width: 640 }, { url: al.img, width: 300 }, { url: al.imgS, width: 64 }].filter((x) => x.url) } : undefined,
  };
}
export { time };
