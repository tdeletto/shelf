// Shared pieces: artwork, Spotify attribution, library toggles, row descriptors for lists,
// ⋯ menus, and the empty / error states with the copy from the design spec (§10).
import { h, icon, bars } from './dom.js';
import { names, plural } from './format.js';
import { actionSheet, openSheet } from './sheet.js';
import { toast, errorToast } from './toast.js';
import { rowEl } from './listbox.js';
import * as library from '../library.js';
import * as player from '../player.js';
import * as auth from '../auth.js';
import * as router from '../router.js';
import { PLAYLIST_SCOPE } from '../config.js';

export const DASHBOARD = 'https://developer.spotify.com/dashboard';

/** Unaltered Spotify artwork (object-fit: contain, radius ≤ 4) or a neutral tile. */
export function art(src, { cls = 'art', label = '' } = {}) {
  if (src) return h('img', { class: cls, src, alt: label, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', draggable: 'false' });
  return h('span', { class: `${cls} ph`, 'aria-hidden': 'true' }, icon('song'));
}

/** Official Spotify full logo (green), 24px tall, self-hosted. */
export const spotifyLogo = () => h('img.sp-logo', { src: 'img/spotify-logo.svg', alt: 'Spotify', width: 88, height: 24 });

/** Attribution row: logo + "Open in Spotify ↗" (or centred "Content from Spotify"). */
export function attribution(uri, { center = false, text } = {}) {
  if (center || !uri) return h('div.attrib', { class: center ? 'center' : '' }, spotifyLogo(), h('span', text || 'Content from Spotify'));
  return h('div.attrib', spotifyLogo(), openInSpotify(uri));
}
export const openInSpotify = (uri, label = 'Open in Spotify') =>
  h('a.open-sp', { href: library.openUrl(uri), target: '_blank', rel: 'noopener' }, label, icon('external'));

/** Normalise a library track record or an API TrackObject for display. */
export function trackInfo(t) {
  if (!t) return null;
  if (t.raw && t.dur !== undefined) return { ...trackInfo(t.raw), albumId: t.albumId || t.raw.album?.id || '' };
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
const trackForLibrary = (i) => i.raw || library.getTrack(i.id) || i;

// ---------- library toggles ----------
/** Add/remove with the "Added to your library" toast and Undo. */
export async function toggleWithToast(isOn, set, after) {
  const was = isOn();
  try {
    await set(!was);
    after?.();
    toast(was ? 'Removed from your library' : 'Added to your library', {
      action: { label: 'Undo', fn: () => set(was).then(() => after?.()).catch(errorToast) },
    });
  } catch (e) { errorToast(e); after?.(); }
}
/** Icon toggle: add-circle (ink-2) ↔ in-library (accent-text). variant: 'add' (rows) | 'lib'. */
export function libToggle({ isOn, set, toggle, variant = 'lib', name = '', label = '' }) {
  const btn = h('button.iconbtn', { type: 'button', class: variant, tabindex: variant === 'add' ? '-1' : null });
  const paint = () => {
    const on = isOn();
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-pressed', String(on));
    // Constant name; the state is carried by aria-pressed only (announced once).
    btn.setAttribute('aria-label', label || `Add ${name || 'this'} to library`);
    btn.replaceChildren(icon(on ? 'in-library' : 'add-circle'));
  };
  btn.addEventListener('click', (e) => { e.stopPropagation(); if (toggle) toggle(paint); else toggleWithToast(isOn, set, paint); });
  btn.addEventListener('pointerdown', (e) => e.stopPropagation());
  paint();
  btn.paint = paint;
  return btn;
}
export const albumLib = (id) => ({ isOn: () => library.isAlbumSaved(id), set: (on) => library.setAlbumSaved(id, on) });
export const trackLib = (i) => ({ isOn: () => library.isLiked(i.id), set: (on) => library.setTrackLiked(trackForLibrary(i), on) });
export const artistLib = (a) => ({ isOn: () => library.isFollowed(a.id), set: (on) => library.setArtistFollowed(a.raw || a, on) });
/** Playlists: ask for the extra permission on first use, and confirm before deleting your own. */
export const playlistLib = (p) => {
  const rec = library.getPlaylist(p.id) || p; // keeps its place in the list for Undo
  const l = { isOn: () => library.isPlaylistSaved(p.id), set: (on) => library.setPlaylistSaved(rec, on) };
  l.toggle = (after) => {
    if (!library.hasData()) { toast('Your library is still loading. Try again in a moment.'); return; }
    if (auth.missingScopes().includes(PLAYLIST_SCOPE)) {
      confirmSheet({
        title: 'Allow playlist changes?', action: 'Continue to Spotify', cls: 'btn-playlist-scope',
        body: 'Shelf needs one more Spotify permission to add or remove playlists. Spotify will ask you to agree. Its wording covers managing your public playlists; Shelf only adds and removes them.',
        fn: () => auth.signIn(),
      });
      return;
    }
    const go = () => toggleWithToast(l.isOn, l.set, after);
    if (!l.isOn() || !library.ownsPlaylist(rec)) { go(); return; }
    confirmSheet({
      title: `Delete “${rec.name}”?`, action: 'Delete playlist', cls: 'btn-delete-playlist', fn: go,
      body: 'You made this playlist, so removing it deletes it from your Spotify account, not only from Shelf.',
    });
  };
  return l;
};
function confirmSheet({ title, body, action, cls, fn }) {
  const s = openSheet({ title, className: 'confirm', content: [
    h('p.note', body),
    h('div.btn-row',
      h('button.btn.solid', { type: 'button', class: cls, on: { click: () => { s.close(); fn(); } } }, action),
      h('button.btn.outline', { type: 'button', on: { click: () => s.close() } }, 'Cancel')),
  ] });
}
/** The add/remove line for a playlist's ⋯ menu. */
export function playlistLibAction(p, after) {
  if (!library.hasData()) return null; // first sync still running: saved or not is unknown
  const l = playlistLib(p);
  const on = l.isOn();
  const label = !on ? 'Add to library' : library.ownsPlaylist(p) ? 'Delete playlist' : 'Remove from library';
  return { label, icon: on ? 'remove-circle' : 'add-circle', fn: () => l.toggle(after) };
}
const libKey = (l) => ({ toggle: () => toggleWithToast(l.isOn, l.set) });

// ---------- playing state ----------
export const isPlayingTrack = (id) => !!id && player.state()?.item?.id === id;
export const isPlayingContext = (uri) => !!uri && player.state()?.contextUri === uri;

// ---------- ⋯ menus ----------
export function trackMenu(i) {
  const liked = library.isLiked(i.id);
  const artist = i.artists.find((a) => a.id);
  actionSheet(i.name, [
    i.id && { label: 'Song details', icon: 'song', href: `#/track/${i.id}` },
    i.albumId && { label: 'Go to album', icon: 'album', href: `#/album/${i.albumId}` },
    artist && { label: 'Go to artist', icon: 'artist', href: `#/artist/${artist.id}` },
    { label: 'Add to queue', icon: 'queue', fn: () => player.addToQueue(i.uri).then(() => toast('Added to queue')).catch(errorToast) },
    { label: liked ? 'Remove from library' : 'Add to library', icon: liked ? 'remove-circle' : 'add-circle', fn: () => toggleWithToast(() => library.isLiked(i.id), (on) => library.setTrackLiked(trackForLibrary(i), on)) },
    { label: 'Open in Spotify', icon: 'external', href: library.openUrl(i.uri), external: true },
  ]);
}

// ---------- text links (§9.20): always underlined, 44px tall hit area ----------
/** Each artist its own link, separated by ", " and " & " before the last. */
export function artistLinks(artists = []) {
  const list = artists.filter((a) => a?.name);
  // No null separators: callers spread this into replaceChildren(), which would print "null".
  return list.flatMap((a, i) => [
    ...(i === 0 ? [] : [i === list.length - 1 ? ' & ' : ', ']),
    a.id ? h('a.tlink', { href: `#/artist/${a.id}` }, a.name) : a.name,
  ]);
}
export const albumLink = (id, label) => (id ? h('a.alink', { href: `#/album/${id}` }, label) : label);

// ---------- row descriptors (for listbox) ----------
export function songDesc(t, { play, sub, lib = false } = {}) {
  const i = trackInfo(t);
  const playing = isPlayingTrack(i.id);
  const l = trackLib(i);
  return {
    play: () => play(i),
    pane: i.albumId ? `#/album/${i.albumId}?track=${i.id}` : null,
    menu: () => trackMenu(i),
    lib: libKey(l),
    render: () => rowEl({ title: i.name, sub: sub ?? [names(i.artists), i.albumName].filter(Boolean).join(' · '), chevron: false, playing, extra: lib ? libToggle({ ...l, variant: 'add', name: i.name }) : null }),
  };
}
/** Ranked song row (§9.21): rank, title, "Album · year", Add toggle. Name: "1, Title, from Album, 1979". */
export function rankedDesc(t, rank, { play } = {}) {
  const i = trackInfo(t);
  const playing = isPlayingTrack(i.id);
  const l = trackLib(i);
  const year = (t.album?.release_date || '').slice(0, 4);
  return {
    play: () => play(i),
    pane: i.albumId ? `#/album/${i.albumId}?track=${i.id}` : null,
    menu: () => trackMenu(i),
    lib: libKey(l),
    render: () => h('div.row.ranked', { class: playing ? 'playing' : '' },
      h('span.rank', { 'aria-hidden': 'true' }, String(rank)),
      h('div.txt',
        h('div.t', h('span.vh', `${rank}, `), i.name),
        h('div.s', i.albumName ? [h('span.vh', ', from '), i.albumName] : null, year ? [h('span', { 'aria-hidden': 'true' }, ' · '), h('span.vh', ', '), year] : null),
        playing ? h('span.vh', ', now playing') : null),
      playing ? bars() : null,
      libToggle({ ...l, variant: 'add', name: i.name })),
  };
}
export function albumDesc(a, { sub, lib = false } = {}) {
  const imgs = a.imgS !== undefined || a.img ? a : library.pickImages(a.images);
  const uri = a.uri || `spotify:album:${a.id}`;
  const playing = isPlayingContext(uri);
  const l = albumLib(a.id);
  return {
    href: `#/album/${a.id}`,
    lib: libKey(l),
    menu: () => albumMenu({ id: a.id, uri, name: a.name, artists: a.artists || [] }),
    render: () => rowEl({ art: art(imgs.imgS), title: a.name, sub: sub ?? names(a.artists), playing, chevron: !lib, extra: lib ? libToggle({ ...l, variant: 'add', name: a.name }) : null }),
  };
}
export function artistDesc(a, { sub, lib = false, withArt = false } = {}) {
  const imgs = a.imgS !== undefined ? a : library.pickImages(a.images);
  const playing = isPlayingContext(`spotify:artist:${a.id}`);
  const l = artistLib(a);
  const count = a.albumCount !== undefined && !lib ? (a.albumCount ? plural(a.albumCount, 'album') : a.songCount ? plural(a.songCount, 'song') : '') : '';
  return {
    href: `#/artist/${a.id}`,
    lib: libKey(l),
    render: () => rowEl({ art: withArt || lib ? art(imgs.imgS) : null, title: a.name, sub: sub ?? '', count, playing, chevron: !lib, extra: lib ? libToggle({ ...l, variant: 'add', name: a.name }) : null }),
  };
}
export function playlistDesc(p) {
  const uri = p.uri || `spotify:playlist:${p.id}`;
  return {
    href: `#/playlist/${p.id}`,
    lib: { toggle: () => playlistLib(p).toggle() },
    menu: () => actionSheet(p.name, [
      playlistLibAction(p),
      { label: 'Open in Spotify', icon: 'external', href: library.openUrl(uri), external: true },
      { label: 'Copy link', icon: 'copy', fn: () => copyText(library.openUrl(uri), 'Link copied') },
    ]),
    render: () => rowEl({ art: art(p.imgS), title: p.name, sub: [p.ownerName ? `by ${p.ownerName}` : '', p.total != null ? plural(p.total, 'song') : ''].filter(Boolean).join(' · '), playing: isPlayingContext(uri) }),
  };
}
export const menuDesc = (href, title, { count = '', sub = '', playing = false, action, chevron = true } = {}) => ({
  href, action,
  render: () => rowEl({ title, count, sub, playing, chevron }),
});

export function albumMenu(a, tracks) {
  const artist = a.artists?.find((x) => x.id);
  actionSheet(a.name, [
    { label: 'Add to queue', icon: 'queue', fn: () => queueAll(a, tracks) },
    artist && { label: 'Go to artist', icon: 'artist', href: `#/artist/${artist.id}` },
    { label: 'Open in Spotify', icon: 'external', href: library.openUrl(a.uri), external: true },
    { label: 'Copy link', icon: 'copy', fn: () => copyText(library.openUrl(a.uri), 'Link copied') },
  ]);
}
// The queue endpoint takes one song per request, so cap the burst to protect the shared quota.
const QUEUE_CAP = 20;
export async function queueAll(a, tracks) {
  try {
    let list = tracks;
    if (!list && a?.id) list = library.albumTracks(a.id);
    if (!list?.length && a?.id) { const sp = await import('../spotify.js'); list = (await sp.album(a.id)).tracks?.items || []; }
    if (!list?.length) return;
    const some = list.slice(0, QUEUE_CAP);
    for (const t of some) await player.addToQueue(t.uri);
    toast(list.length > QUEUE_CAP ? `Added the first ${QUEUE_CAP} songs to the queue` : 'Added to queue');
  } catch (e) { errorToast(e); }
}
export async function copyText(text, done = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(done); return true; }
  catch { toast('Couldn’t copy. Select the text and copy it.'); return false; }
}

// ---------- states ----------
/** Empty state: { icon, title, body, action: { label, href | fn, solid } } */
export function emptyState({ icon: ic = 'song', title, body, action, role = 'status', wide = false, extra = null }) {
  return h('div.empty', { role, class: wide ? 'wide' : '' },
    icon(ic),
    h('h2', title),
    body ? h('p', body) : null,
    extra,
    action ? (action.href
      ? h('a.btn', { class: action.solid ? 'solid' : 'outline', href: action.href }, action.label)
      : h('button.btn', { type: 'button', class: action.solid ? 'solid' : 'outline', on: { click: action.fn } }, action.label)) : null);
}

/** Error state for a failed screen load, by error code (no red, one clear next step). */
export function errorState(e, retry) {
  const code = e?.code;
  const status = e?.status;
  const tryAgain = retry ? { label: 'Try again', fn: retry } : null;
  const codeLine = status ? h('p.code', `Error ${status}`) : null;
  if (code === 'QUOTA') {
    const q = emptyState({ icon: 'clock', title: 'Spotify’s request limit is reached', body: 'This app has used its share of requests for now. Your saved library still works. Try again later; Shelf won’t retry on its own.', action: { label: 'Back to library', fn: () => router.navigate('#/') } });
    q.classList.add('quota-state');
    return q;
  }
  if (code === 'PREMIUM' || code === 'PLAYER_FORBIDDEN') {
    return emptyState({ icon: 'alert', role: 'alert', title: 'Playback needs Premium', body: 'Controlling playback requires Spotify Premium on the account you signed in with. Browsing still works.', extra: codeLine });
  }
  if (code === 'PLAYLIST_FORBIDDEN') {
    return emptyState({ icon: 'playlist', title: 'Spotify doesn’t list these songs', body: 'Spotify only shares the songs of some playlists with apps like Shelf. You can still play it, or open it in Spotify.', extra: codeLine });
  }
  if (status === 403 || code === 'NOT_ALLOWLISTED' || code === 'SCOPE' || code === 'FORBIDDEN') {
    return h('div.empty.wide', { role: 'alert' },
      icon('alert'),
      h('h2', 'Spotify turned this request away'),
      h('p', 'This usually means one of these:'),
      h('ul.causes',
        h('li', 'Your Spotify account isn’t on this app’s User Management list.'),
        h('li', 'The account that owns the app doesn’t have Premium.'),
        h('li', 'Shelf is missing a permission. Reconnecting fixes this.')),
      h('div.btn-row',
        h('button.btn.solid', { type: 'button', on: { click: () => auth.signIn(location.hash || '#/') } }, 'Reconnect'),
        h('a.btn.outline', { href: DASHBOARD, target: '_blank', rel: 'noopener' }, 'Open dashboard', icon('external', 'trail'))),
      h('p.code', 'Error 403'));
  }
  if (code === 'SERVER') {
    return emptyState({ icon: 'alert', role: 'alert', wide: true, title: 'Spotify didn’t respond', body: `Something went wrong on Spotify’s side (error ${status}). Try again in a moment.`, action: tryAgain });
  }
  if (code === 'RATE') {
    return emptyState({ icon: 'clock', title: 'Spotify is still busy', body: 'Spotify is still busy. Try again in a minute.', action: tryAgain });
  }
  if (code === 'OFFLINE') {
    return emptyState({ icon: 'offline', title: 'You’re offline', body: 'This needs a connection. Your saved library is still here.', action: tryAgain });
  }
  if (code === 'NOT_FOUND') {
    return emptyState({ icon: 'alert', title: 'Not available', body: 'Spotify couldn’t find this. It may have been removed or isn’t available in your country.', extra: codeLine });
  }
  return emptyState({ icon: 'alert', role: 'alert', title: 'Something went wrong', body: e?.message || String(e), action: tryAgain, extra: codeLine });
}
/** Redirect URI text that wraps after "//" and before each "/" (never truncated). */
export function uriText(uri) {
  const m = uri.match(/^([a-z]+:\/\/)(.*)$/i);
  const parts = [];
  if (m) { parts.push(m[1], h('wbr')); }
  const rest = m ? m[2] : uri;
  rest.split('/').forEach((seg, i) => { if (i) parts.push(h('wbr'), '/'); parts.push(seg); });
  return h('span.uri-v', parts);
}
/** Centre a state in a scroll container. */
export function centered(scroll, node) { scroll.classList.add('center'); scroll.replaceChildren(node); }
