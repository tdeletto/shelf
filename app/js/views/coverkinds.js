// What the covers carousel shows for each list: items, artwork, text, songs on the back, and playing.
import { artistLinks, albumLink, albumMenu, trackMenu, trackInfo, playlistDesc, artistLib, toggleWithToast, copyText } from '../ui/rows.js';
import { actionSheet } from '../ui/sheet.js';
import { plural, names } from '../ui/format.js';
import { hintOf, shuffled, spread } from './common.js';
import { getSort, sectionOf } from './albums.js';
import * as library from '../library.js';
import * as filter from '../genrefilter.js';
import * as ag from '../artistgenres.js';
import * as genres from '../genres.js';
import * as player from '../player.js';
import * as sp from '../spotify.js';

// Artists and genres play as plain song lists, which Spotify reports without a source: remember which.
let started = { key: '', uris: new Set() };
export function playList(key, tracks) {
  const list = tracks.slice(0, 100);
  if (!list.length) return Promise.reject(new Error('There are no songs to play here.'));
  started = { key, uris: new Set(list.map((t) => t.uri)) };
  return player.playUris(list.map((t) => t.uri), 0, { item: hintOf(list[0]) });
}
const isStarted = (key) => started.key === key && !player.state()?.contextUri && started.uris.has(player.state()?.item?.uri);
const isContext = (uri) => player.state()?.contextUri === uri;
const letter = (x) => library.letterOf(x.name);
const playing = () => library.getTrack(player.state()?.item?.id);

const artistArt = new WeakMap();
function imagesOfArtist(a) { // followed artists have a photo; for the rest, one of their covers in the library
  if (a.imgS || a.img) return a;
  if (!artistArt.has(a)) {
    const { albums, songs } = library.artistLibrary(a.id);
    artistArt.set(a, albums.find((x) => x.imgS) || library.getAlbum(songs[0]?.albumId) || {});
  }
  return artistArt.get(a);
}
let genreItems = { key: '', list: [] };
const genreSongs = (g) => (ag.ready() ? filter.apply('songs', library.songs(true), g) : []);

export const KINDS = {
  albums: {
    title: 'Albums', one: 'album', list: '#/albums', hash: '#/covers', icon: 'album', filter: true, sort: true,
    empty: ['No saved albums', 'Albums you save show up here. Find one with Search and tap Add.'],
    items: () => filter.apply('albums', library.albums(getSort())),
    start: () => playing()?.albumId,
    section: (a) => sectionOf(getSort(), a),
    href: (a) => `#/album/${a.id}`,
    line: (a) => names(a.artists), links: (a) => artistLinks(a.artists),
    meta: (a) => [a.year, a.total ? plural(a.total, 'song') : ''],
    images: (a) => a,
    backLabel: (a) => `Songs on ${a.name}`,
    songs: (a) => { const t = library.albumTracks(a.id); return { rows: t.map((x, i) => ({ t: x, number: x.no || i + 1, disc: t[t.length - 1].disc > 1 && (i === 0 || t[i - 1].disc !== x.disc) ? x.disc : null })), note: t.length ? '' : 'Open the album to see its songs.' }; },
    playSong: (a, rows, i) => player.playContext(a.uri, { offsetUri: rows[i].t.uri, item: hintOf({ ...rows[i].t, albumId: a.id }) }),
    isPlaying: (a) => isContext(a.uri),
    play: (a) => { const first = library.albumTracks(a.id)[0]; return player.playContext(a.uri, { offsetUri: first?.uri, item: first ? hintOf({ ...first, albumId: a.id }) : undefined }); },
    menu: (a) => albumMenu({ id: a.id, uri: a.uri, name: a.name, artists: a.artists }),
  },
  artists: {
    title: 'Artists', one: 'artist', list: '#/artists', hash: '#/covers/artists', icon: 'artist', filter: true,
    empty: ['No artists yet', 'Artists you follow on Spotify, or add here, show up in this list.'],
    items: () => filter.apply('artists', library.artists()),
    start: () => playing()?.artists[0]?.id,
    section: letter,
    href: (a) => `#/artist/${a.id}`,
    line: (a) => [a.albumCount ? plural(a.albumCount, 'album') : '', a.songCount ? plural(a.songCount, 'song') : ''].filter(Boolean).join(' · ') || 'Followed',
    meta: (a) => [ag.ready() ? ag.genresOf(a.id).slice(0, 3).join(', ') : ''],
    images: imagesOfArtist,
    backLabel: (a) => `Songs by ${a.name}`,
    songs: (a) => { const s = library.artistLibrary(a.id).songs; return { rows: s.slice(0, 200).map((t) => ({ t, sub: library.getAlbum(t.albumId)?.name || '' })), note: !s.length ? 'None of their songs are in your library. Open the artist to see popular songs.' : s.length > 200 ? 'The first 200 songs. Open the artist for the rest.' : '' }; },
    playSong: (a, rows, i) => playList(`artist:${a.id}`, rows.slice(i).map((r) => r.t)),
    isPlaying: (a) => isStarted(`artist:${a.id}`) || isContext(`spotify:artist:${a.id}`),
    play: (a) => { const s = library.artistLibrary(a.id).songs; return s.length ? playList(`artist:${a.id}`, s) : player.playContext(`spotify:artist:${a.id}`); },
    menu: (a) => { const l = artistLib(a); const url = library.openUrl(`spotify:artist:${a.id}`); actionSheet(a.name, [
      { label: l.isOn() ? 'Unfollow' : 'Follow', icon: l.isOn() ? 'remove-circle' : 'add-circle', fn: () => toggleWithToast(l.isOn, l.set) },
      { label: 'Open in Spotify', icon: 'external', href: url, external: true },
      { label: 'Copy link', icon: 'copy', fn: () => copyText(url, 'Link copied') },
    ]); },
  },
  songs: {
    title: 'Songs', one: 'song', list: '#/songs', hash: '#/covers/songs', icon: 'song', filter: true,
    empty: ['No liked songs yet', 'Songs you like on Spotify, or add here, show up in this list.'],
    items: () => filter.apply('songs', library.songs(false)),
    start: () => player.state()?.item?.id,
    section: letter,
    href: (t) => `#/track/${t.id}`,
    line: (t) => names(t.artists), links: (t) => artistLinks(t.artists),
    meta: (t) => [library.getAlbum(t.albumId)?.name || ''],
    metaLinks: (t) => { const al = library.getAlbum(t.albumId); return al ? [albumLink(al.id, al.name)] : []; },
    images: (t) => library.getAlbum(t.albumId) || {},
    isPlaying: (t) => player.state()?.item?.id === t.id,
    play: (t, i, items) => player.playUris(items.slice(i, i + 100).map((x) => x.uri), 0, { item: hintOf(t) }),
    menu: (t) => trackMenu(trackInfo(t)),
  },
  playlists: {
    title: 'Playlists', one: 'playlist', list: '#/playlists', hash: '#/covers/playlists', icon: 'playlist', filter: true,
    empty: ['No playlists yet', 'Playlists you make or follow on Spotify show up here.'],
    items: () => filter.apply('playlists', library.playlists()),
    start: () => (player.state()?.contextUri || '').split(':')[2],
    section: () => '',
    href: (p) => `#/playlist/${p.id}`,
    line: (p) => (p.ownerName ? `by ${p.ownerName}` : ''),
    meta: (p) => [p.total != null ? plural(p.total, 'song') : ''],
    images: (p) => p,
    backLabel: (p) => `Songs in ${p.name}`,
    songs: async (p) => {
      const page = await sp.playlistItems(p.id, 0, 50);
      const rows = page.items.map((it) => it.item || it.track).filter((t) => t?.id && t.type !== 'episode').map((t) => ({ t, sub: names(t.artists) }));
      return { rows, note: !rows.length ? 'This playlist is empty.' : page.next ? 'The first 50 songs. Open the playlist for the rest.' : '' };
    },
    playSong: (p, rows, i) => player.playContext(p.uri, { offsetUri: rows[i].t.uri, item: hintOf(rows[i].t) }),
    isPlaying: (p) => isContext(p.uri),
    play: (p) => player.playContext(p.uri),
    menu: (p) => playlistDesc(p).menu(),
  },
  genres: {
    title: 'Genres', one: 'genre', list: '#/genres', hash: '#/covers/genres', icon: 'genre', needsGenres: true, tile: true,
    empty: ['No genres', 'Add a genre to browse it across Spotify.'],
    items: () => { const l = genres.list(); const key = l.join('\n'); if (genreItems.key !== key) genreItems = { key, list: l.map((name) => ({ id: name, name })) }; return genreItems.list; },
    start: () => '',
    section: () => '',
    href: (g) => `#/genre/${encodeURIComponent(g.name)}`,
    line: (g) => { const n = genreSongs(g.name).length; return !ag.ready() ? '' : n ? `${plural(n, 'song')} in your library` : 'Nothing in your library yet'; },
    meta: (g) => [genreSongs(g.name).length || !ag.ready() ? '' : 'Plays songs from Spotify'],
    images: () => ({}),
    backLabel: (g) => `${g.name} songs in your library`,
    songs: (g) => { const s = genreSongs(g.name); return { rows: s.slice(0, 200).map((t) => ({ t, sub: names(t.artists) })), note: !s.length ? 'None of your songs match. Open the genre to browse it on Spotify.' : s.length > 200 ? 'The first 200 songs. Play shuffles all of them.' : '' }; },
    playSong: (g, rows, i) => playList(`genre:${g.name}`, rows.slice(i).map((r) => r.t)),
    isPlaying: (g) => isStarted(`genre:${g.name}`),
    play: async (g) => { const s = genreSongs(g.name); return playList(`genre:${g.name}`, s.length ? spread(shuffled(s)) : (await genres.browse(g.name, 'track')).items); },
    playLabel: 'Shuffle',
  },
};
