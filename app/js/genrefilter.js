// Filter the library by genre: which albums, songs, artists and playlists belong to a genre, which
// genres are worth offering, and the filter each list has on (kept until the app is closed).
import * as library from './library.js';
import * as genres from './genres.js';
import * as ag from './artistgenres.js';
import * as sp from './spotify.js';
import * as db from './db.js';
import * as bus from './bus.js';

/** A playlist belongs to a genre when at least this share of its songs does. */
const PLAYLIST_SHARE = 0.25;
const active = new Map(); // list name → genre
export const get = (kind) => active.get(kind) || '';
export function set(kind, genre) {
  if (genre) active.set(kind, genre); else active.delete(kind);
  bus.emit('genre:filter', kind);
}

let memo = new Map();
bus.on('library:changed', () => { memo = new Map(); });
bus.on('genres:ready', () => { memo = new Map(); });
const once = (key, fn) => { if (!memo.has(key)) memo.set(key, fn()); return memo.get(key); };

const fromArtists = (artists) => [...new Set((artists || []).flatMap((a) => ag.genresOf(a.id)))];
/** The main artist decides; the others count only when nothing is known about the main one. */
function tagsOf(artists) {
  const main = artists?.[0] ? ag.genresOf(artists[0].id) : [];
  return main.length ? main : fromArtists(artists?.slice(1));
}
const songTags = (t) => tagsOf(t.artists);
const albumTags = (a) => { const t = tagsOf(a.artists); return t.length ? t : fromArtists(library.albumTracks(a.id).flatMap((x) => x.artists)); };
// Artists share their tag arrays, so each array is compared with a genre once.
const seenTags = new WeakMap();
function has(tags, genre) {
  let m = seenTags.get(tags);
  if (!m) seenTags.set(tags, m = new Map());
  if (!m.has(genre)) m.set(genre, tags.some((t) => ag.covers(genre, t)));
  return m.get(genre);
}
const TAGS = { songs: songTags, albums: albumTags, artists: (a) => ag.genresOf(a.id) };

function belongs(kind, item, genre) {
  if (kind !== 'playlists') return has(TAGS[kind](item), genre);
  const list = plArtists.get(item.id)?.artists;
  if (!list?.length) return false;
  let known = 0; let hits = 0;
  for (const ids of list) {
    const tags = tagsOf(ids.map((id) => ({ id })));
    if (tags.length) { known++; if (has(tags, genre)) hits++; }
  }
  return hits > 0 && hits / known >= PLAYLIST_SHARE;
}

/** items narrowed to a genre (the same array back when there is no filter). */
export function apply(kind, items, genre = get(kind)) {
  if (!genre) return items;
  const key = `${kind}|${genre}`;
  const hit = memo.get(key);
  if (hit?.from === items) return hit.out;
  const out = items.filter((x) => belongs(kind, x, genre));
  memo.set(key, { from: items, out });
  return out;
}
const all = { songs: () => library.songs(false), albums: () => library.albums(), artists: () => library.artists(), playlists: () => library.playlists() };

/** Genres to offer for a list, with counts: { kept: the user's own list, more: other styles found }, known share. */
export function options(kind, items = all[kind]()) {
  return once(`options|${kind}|${genres.list().join()}|${items.length}`, () => {
    const names = genres.list();
    const kept = names.map((name) => [name, apply(kind, items, name).length]).filter(([, n]) => n);
    if (kind === 'playlists') return { kept, more: [], known: 0 };
    const seen = new Map(); let known = 0;
    for (const x of items) {
      const tags = TAGS[kind](x);
      if (tags.length) known++;
      for (const t of tags) seen.set(t, (seen.get(t) || 0) + 1);
    }
    const mine = new Set(names.map((x) => x.toLowerCase()));
    const more = [...seen].filter(([t, n]) => n > 1 && !mine.has(t.toLowerCase())).sort((a, b) => b[1] - a[1]).slice(0, 40)
      .map(([t]) => [t.charAt(0).toUpperCase() + t.slice(1), apply(kind, items, t).length]).sort((a, b) => a[0].localeCompare(b[0]));
    return { kept, more, known: items.length ? known / items.length : 0 };
  });
}

// ---------- playlists: whose songs are in them ----------
// Spotify's playlist list has no songs, so they are read the first time playlists are filtered.
// Kept per playlist version: only artist ids, one list per song.
const plArtists = new Map(); // id → { snapshot, artists: [[id]], hidden }
let last = null; let plLoaded = false; let plRun = null; let plTell = null; // plTell: the open sheet, which may have been reopened
const fresh = (p) => { const e = plArtists.get(p.id); return !!e && e.snapshot === (p.snapshot || `n${p.total}`); };
export const playlistsReady = () => library.playlists().every(fresh);
export const playlistsHidden = () => library.playlists().filter((p) => plArtists.get(p.id)?.hidden).length;
export function loadPlaylists(onProgress) {
  plTell = onProgress;
  if (plRun && last) onProgress?.(...last);
  plRun ||= (async () => {
    if (!plLoaded) {
      for (const [id, e] of (await db.get('kv', 'playlistArtists').catch(() => null)) || []) plArtists.set(id, e);
      plLoaded = true;
    }
    const todo = library.playlists().filter((p) => !fresh(p));
    let done = 0;
    try {
      for (const p of todo) {
        last = [done++, todo.length];
        plTell?.(...last);
        const e = { snapshot: p.snapshot || `n${p.total}`, artists: [], hidden: false };
        try {
          for (let offset = 0; offset != null;) {
            const page = await sp.playlistItems(p.id, offset, 50);
            for (const it of page.items) { const t = it.item || it.track; if (t?.artists) e.artists.push(t.artists.map((a) => a.id).filter(Boolean)); }
            offset = page.next && page.items.length ? offset + page.items.length : null;
          }
        } catch (err) {
          if (err.status !== 403 && err.status !== 404) throw err; // limits, offline: keep what's read, say so
          e.hidden = true;
        }
        plArtists.set(p.id, e);
      }
    } finally {
      plRun = null; last = null;
      memo = new Map();
      const ids = new Set(library.playlists().map((p) => p.id));
      for (const id of plArtists.keys()) if (!ids.has(id)) plArtists.delete(id);
      db.put('kv', [...plArtists], 'playlistArtists').catch(() => {});
    }
  })();
  return plRun;
}
