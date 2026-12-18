// Shared row renderers, artwork, save toggles, track actions and Spotify attribution.
import { h } from './dom.js';
import { time, names, plural } from './format.js';
import { actionSheet } from './sheet.js';
import { toast, errorToast } from './toast.js';
import * as library from '../library.js';
import * as player from '../player.js';

/** Unaltered Spotify artwork, or a placeholder with an initial. */
export function art(src, label = '', size = 's') {
  if (src) return h('img.art', { class: `art-${size}`, src, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
  return h('span.art.art-empty', { class: `art-${size}`, 'aria-hidden': 'true' }, (label || '?').replace(/^the\s+/i, '').charAt(0).toUpperCase());
}

/** Spotify logo slot (the design places the official logo here) + attribution link. */
export function attribution(uri) {
  return h('a.spotify-attribution', { href: uri ? library.openUrl(uri) : 'https://open.spotify.com/', target: '_blank', rel: 'noopener' },
    h('span.spotify-logo', { 'data-slot': 'spotify-logo', 'aria-hidden': 'true' }),
    h('span.spotify-attribution-text', uri ? 'Open in Spotify' : 'Content from Spotify'));
}
export const openInSpotify = (uri, label = 'Open in Spotify') =>
  h('a.open-in-spotify', { href: library.openUrl(uri), target: '_blank', rel: 'noopener' }, h('span.spotify-logo', { 'data-slot': 'spotify-logo', 'aria-hidden': 'true' }), label);

/** Normalize a library track record or an API TrackObject for display. */
export function trackInfo(t) {
  if (t.raw && t.dur !== undefined) return trackInfo(t.raw);
  if (t.dur !== undefined) {
    const al = library.getAlbum(t.albumId);
    return { ...t, albumName: al?.name || '', imgS: al?.imgS, img: al?.img, album: al };
  }
  const imgs = library.pickImages(t.album?.images);
  return {
    id: t.id, uri: t.uri, name: t.name, dur: t.duration_ms || 0, no: t.track_number, disc: t.disc_number,
    explicit: !!t.explicit, artists: (t.artists || []).map((a) => ({ id: a.id, name: a.name })),
    albumId: t.album?.id || '', albumName: t.album?.name || '', imgS: imgs.imgS, img: imgs.img, raw: t,
  };
}

export function trackRow(t, { onPlay, number, showArt = true, showAlbum = true, hideArtistId } = {}) {
  const i = trackInfo(t);
  const liked = library.isLiked(i.id);
  const artists = hideArtistId && i.artists.length === 1 && i.artists[0].id === hideArtistId ? '' : names(i.artists);
  const sub = [artists, showAlbum ? i.albumName : ''].filter(Boolean).join(' · ');
  return h('div.row.track-row', { class: liked ? 'is-liked' : '' },
    h('button.row-main', { type: 'button', on: { click: () => onPlay?.(i) }, 'aria-label': `Play ${i.name}${artists ? ` by ${artists}` : ''}` },
      number != null ? h('span.row-num', String(number)) : showArt ? art(i.imgS, i.name) : null,
      h('span.row-text',
        h('span.row-title', i.name, i.explicit ? h('span.badge-explicit', { title: 'Explicit' }, 'E') : null),
        sub && h('span.row-sub', sub)),
      liked ? h('span.liked-mark', { 'aria-label': 'In Liked Songs' }, '♥') : null,
      h('span.row-meta', time(i.dur))),
    h('button.row-more', { type: 'button', 'aria-label': `More actions for ${i.name}`, on: { click: () => trackMenu(i) } }, '⋯'));
}

export function trackMenu(i) {
  const liked = library.isLiked(i.id);
  actionSheet(i.name, [
    { label: 'Play next', fn: () => player.addToQueue(i.uri).then(() => toast('Added to queue')).catch(errorToast) },
    i.albumId && { label: `Go to album${i.albumName ? `: ${i.albumName}` : ''}`, href: `#/album/${i.albumId}` },
    ...i.artists.map((a) => ({ label: `Go to artist: ${a.name}`, href: `#/artist/${a.id}` })),
    {
      label: liked ? 'Remove from Liked Songs' : 'Add to Liked Songs',
      fn: () => library.setTrackLiked(i.raw || library.getTrack(i.id) || i, !liked)
        .then(() => toast(liked ? 'Removed from Liked Songs' : 'Added to Liked Songs')).catch(errorToast),
    },
    { label: 'Open in Spotify', href: library.openUrl(i.uri), external: true },
  ]);
}

export function albumRow(a, { showArtist = true } = {}) {
  const imgs = a.imgS !== undefined || a.img ? a : library.pickImages(a.images);
  const sub = [showArtist ? names(a.artists) : '', a.year || (a.release_date || '').slice(0, 4)].filter(Boolean).join(' · ');
  return h('div.row.album-row',
    h('a.row-main', { href: `#/album/${a.id}` },
      art(imgs.imgS, a.name),
      h('span.row-text', h('span.row-title', a.name), sub && h('span.row-sub', sub)),
      library.isAlbumSaved(a.id) ? h('span.saved-mark', { 'aria-label': 'In your library' }, '✓') : null));
}

export function artistRow(a) {
  const imgs = a.imgS !== undefined ? a : library.pickImages(a.images);
  const counts = a.albumCount !== undefined
    ? [a.albumCount ? plural(a.albumCount, 'album') : '', a.songCount ? plural(a.songCount, 'song') : ''].filter(Boolean).join(', ') || (a.followed ? 'Following' : '')
    : '';
  return h('div.row.artist-row',
    h('a.row-main', { href: `#/artist/${a.id}` },
      art(imgs.imgS, a.name, 's round'),
      h('span.row-text', h('span.row-title', a.name), counts && h('span.row-sub', counts)),
      library.isFollowed(a.id) ? h('span.saved-mark', { 'aria-label': 'Following' }, '✓') : null));
}

export function playlistRow(p) {
  return h('div.row.playlist-row',
    h('a.row-main', { href: `#/playlist/${p.id}` },
      art(p.imgS, p.name),
      h('span.row-text', h('span.row-title', p.name), h('span.row-sub', [p.ownerName && `By ${p.ownerName}`, plural(p.total || 0, 'song')].filter(Boolean).join(' · ')))));
}

export const menuRow = (href, label, sub) =>
  h('div.row.menu-row', h('a.row-main', { href }, h('span.row-text', h('span.row-title', label), sub && h('span.row-sub', sub)), h('span.chevron', { 'aria-hidden': 'true' }, '›')));

/** A toggle button for saving/following that reflects and updates the library. */
export function saveButton({ isSaved, save, labels = ['Save to library', 'Saved'] }) {
  const btn = h('button.btn.btn-save', { type: 'button' });
  const paint = () => {
    const on = isSaved();
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', String(on));
    btn.textContent = on ? labels[1] : labels[0];
  };
  btn.addEventListener('click', async () => {
    const on = isSaved();
    btn.disabled = true;
    try { await save(!on); } catch (e) { errorToast(e); }
    btn.disabled = false;
    paint();
  });
  paint();
  return btn;
}

export const loading = (text = 'Loading…') => h('p.state.state-loading', { role: 'status' }, text);
export const empty = (text) => h('p.state.state-empty', text);
export function errorBox(e, retry) {
  return h('div.state.state-error', { role: 'alert' }, h('p', e?.message || String(e)),
    retry && h('button.btn', { type: 'button', on: { click: retry } }, 'Try again'));
}
