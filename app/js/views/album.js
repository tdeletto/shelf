import { h, add, fill } from '../ui/dom.js';
import { art, trackRow, saveButton, openInSpotify, attribution, loading, errorBox } from '../ui/rows.js';
import { errorToast } from '../ui/toast.js';
import { plural, longTime } from '../ui/format.js';
import { header, hintOf, shuffled } from './common.js';
import * as library from '../library.js';
import * as sp from '../spotify.js';
import * as player from '../player.js';
import * as bus from '../bus.js';

async function loadAlbum(id) {
  const local = library.getAlbum(id);
  const localTracks = library.albumTracks(id);
  if (local?.saved && localTracks.length >= local.total) return { album: local, tracks: localTracks };
  const a = await sp.album(id);
  const items = [...(a.tracks?.items || [])];
  for (let off = items.length; off < (a.tracks?.total || 0); off += 50) {
    const page = await sp.albumTracks(id, off);
    items.push(...page.items);
    if (!page.next) break;
  }
  const album = library.normAlbum(a, local);
  const meta = { id: a.id, uri: a.uri, name: a.name, images: a.images, artists: a.artists, release_date: a.release_date, album_type: a.album_type, total_tracks: a.total_tracks };
  // Keep the API object (with its album) so liking a song indexes it with art.
  return { album, tracks: items.filter((t) => t?.id).map((t) => ({ ...library.normTrack(t, id), raw: { ...t, album: meta } })) };
}

export default async function album(el, { id }) {
  const title = header(el, library.getAlbum(id)?.name || 'Album');
  const body = h('div.album-body', loading());
  add(el, body);
  let data;
  try { data = await loadAlbum(id); } catch (e) { fill(body, errorBox(e, () => album(fill(el) || el, { id }))); return; }
  const { album: a, tracks } = data;
  title.textContent = a.name;
  document.title = `${a.name} · Shelf`;
  const appTitle = document.getElementById('app-title'); if (appTitle) appTitle.textContent = a.name;
  const dur = tracks.reduce((s, t) => s + t.dur, 0);
  const albumArtist = a.artists[0]?.id;
  const play = (t) => player.playContext(a.uri, { offsetUri: t.uri, item: hintOf({ ...t, albumId: id }) }).catch(errorToast);
  const multiDisc = tracks.some((t) => t.disc > 1);
  const list = h('div.static-list.track-list', { 'data-nav': '' });
  const paintTracks = () => fill(list, ...tracks.map((t, i) => [
    multiDisc && (i === 0 || tracks[i - 1].disc !== t.disc) ? h('h3.disc-title', `Disc ${t.disc}`) : null,
    trackRow(t, { number: t.no, showAlbum: false, hideArtistId: albumArtist, onPlay: play }),
  ]));
  paintTracks();
  fill(body, 
    h('div.hero.album-hero',
      art(a.imgL || a.img, a.name, 'l'),
      h('div.hero-text',
        h('p.hero-kind', a.type === 'single' ? 'Single' : a.type === 'compilation' ? 'Compilation' : 'Album'),
        h('p.hero-artists', a.artists.flatMap((ar, i) => [i ? ', ' : '', h('a', { href: `#/artist/${ar.id}` }, ar.name)])),
        h('p.hero-meta', [a.year, plural(tracks.length, 'song'), longTime(dur)].filter(Boolean).join(' · ')))),
    h('div.actions',
      h('button.btn.btn-play', { type: 'button', on: { click: () => tracks[0] && player.playContext(a.uri, { position: 0, item: hintOf({ ...tracks[0], albumId: id }) }).catch(errorToast) } }, 'Play'),
      h('button.btn.btn-shuffle', { type: 'button', on: { click: () => { const s = shuffled(tracks); if (s.length) player.playUris(s.map((t) => t.uri), 0, { item: hintOf({ ...s[0], albumId: id }) }).catch(errorToast); } } }, 'Shuffle'),
      saveButton({ isSaved: () => library.isAlbumSaved(id), save: (on) => library.setAlbumSaved(id, on) }),
      openInSpotify(a.uri)),
    list,
    attribution(a.uri));
  return bus.on('library:changed', paintTracks);
}
