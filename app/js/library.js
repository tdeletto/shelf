// On-device library index (IndexedDB) + sync + queries + library mutations.
// Stores only minimal raw fields: ids, names, URIs, artist/album ids+names, durations,
// track numbers, release year and image URLs.
import * as db from './db.js';
import * as sp from './spotify.js';
import * as bus from './bus.js';

const STALE_MS = 12 * 3600_000;
const MIN_AUTO_GAP_MS = 15 * 60_000;

const S = {
  tracks: new Map(),   // id -> { id, uri, name, dur, no, disc, artists:[{id,name}], albumId, liked:ms|0, inSaved:albumId|'' , explicit }
  albums: new Map(),   // id -> { id, uri, name, artists, year, total, type, imgS, img, imgL, added:ms|0, saved }
  followed: new Map(), // id -> { id, uri, name, imgS, img, imgL }
  playlists: [],       // [{ id, uri, name, ownerId, ownerName, total, imgS, img, imgL, collaborative, snapshot }]
  meta: null,          // { userId, displayName, lastSync, complete, lastAttempt }
  version: 0,
  syncing: null,
  progress: null,
};
let dirtyT = new Set(), dirtyA = new Set();

// ---------- helpers ----------
const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true, ignorePunctuation: true });
export const sortKey = (name = '') => name.replace(/^(the|a|an)\s+/i, '').trim() || name;
export function letterOf(name) {
  const c = sortKey(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').charAt(0).toUpperCase();
  return c >= 'A' && c <= 'Z' ? c : '#';
}
export const compareNames = (a, b) => collator.compare(sortKey(a), sortKey(b));
const byName = (a, b) => compareNames(a.name, b.name);
export const openUrl = (uri) => { const [, type, id] = (uri || '').split(':'); return `https://open.spotify.com/${type}/${id}`; };

export function pickImages(images) {
  if (!images?.length) return {};
  const s = [...images].sort((a, b) => (b.width || 0) - (a.width || 0));
  const mid = s.find((i) => i.width && i.width <= 320) || s[s.length - 1];
  return { imgL: s[0].url, img: mid.url, imgS: s[s.length - 1].url };
}
const artistsOf = (list) => (list || []).filter((a) => a && a.id).map((a) => ({ id: a.id, name: a.name }));

export function normAlbum(a, prev) {
  return {
    id: a.id, uri: a.uri, name: a.name,
    artists: artistsOf(a.artists),
    year: a.release_date ? parseInt(a.release_date, 10) || 0 : prev?.year || 0,
    total: a.total_tracks ?? prev?.total ?? 0,
    type: a.album_type || prev?.type || 'album',
    ...pickImages(a.images),
    added: prev?.added || 0,
    saved: prev?.saved || false,
  };
}
export function normTrack(t, albumId, prev) {
  return {
    id: t.id, uri: t.uri, name: t.name,
    dur: t.duration_ms || 0, no: t.track_number || 0, disc: t.disc_number || 1,
    artists: artistsOf(t.artists),
    albumId: albumId || t.album?.id || prev?.albumId || '',
    explicit: !!t.explicit,
    liked: prev?.liked || 0,
    inSaved: prev?.inSaved || '',
  };
}
export const normArtist = (a) => ({ id: a.id, uri: a.uri, name: a.name, ...pickImages(a.images) });

function changed() {
  S.version++;
  memo.clear();
  bus.emit('library:changed', { version: S.version });
}
const memo = new Map();
function memoize(key, fn) {
  if (!memo.has(key)) memo.set(key, fn());
  return memo.get(key);
}

function upsertAlbum(rec) { S.albums.set(rec.id, rec); dirtyA.add(rec.id); return rec; }
function upsertTrack(rec) { S.tracks.set(rec.id, rec); dirtyT.add(rec.id); return rec; }

/** Index an album object from the API (SavedAlbumObject.album or AlbumObject). */
function ingestAlbum(a, { saved, added } = {}) {
  const prev = S.albums.get(a.id);
  const rec = normAlbum(a, prev);
  if (saved !== undefined) rec.saved = saved;
  if (added) rec.added = added;
  upsertAlbum(rec);
  for (const t of a.tracks?.items || []) ingestAlbumTrack(t, rec.id, rec.saved);
  return rec;
}
function ingestAlbumTrack(t, albumId, saved) {
  if (!t?.id) return;
  const prev = S.tracks.get(t.id);
  const rec = normTrack(t, albumId, prev);
  if (saved) rec.inSaved = albumId;
  upsertTrack(rec);
}
function ingestLikedTrack(t, addedAt) {
  if (!t?.id) return;
  if (t.album?.id && !S.albums.has(t.album.id)) upsertAlbum(normAlbum(t.album));
  const rec = normTrack(t, t.album?.id, S.tracks.get(t.id));
  rec.liked = addedAt || Date.now();
  upsertTrack(rec);
}
async function fetchRestOfAlbum(a) {
  const have = a.tracks?.items?.length || 0;
  const total = a.tracks?.total ?? have;
  const items = [];
  for (let off = have; off < total; off += 50) {
    const page = await sp.albumTracks(a.id, off);
    items.push(...page.items);
    if (!page.next) break;
  }
  return items;
}
function unsaveAlbumLocal(id) {
  const a = S.albums.get(id);
  if (!a) return;
  upsertAlbum({ ...a, saved: false, added: 0 });
  for (const t of S.tracks.values()) if (t.inSaved === id) upsertTrack({ ...t, inSaved: '' });
}
function unlikeLocal(id) {
  const t = S.tracks.get(id);
  if (t) upsertTrack({ ...t, liked: 0 });
}
/** Drop tracks/albums no longer referenced by the library. */
function gc() {
  const usedAlbums = new Set();
  for (const t of S.tracks.values()) {
    if (!t.liked && !t.inSaved) { S.tracks.delete(t.id); dirtyT.add(t.id); continue; }
    usedAlbums.add(t.albumId);
  }
  for (const a of S.albums.values()) if (!a.saved && !usedAlbums.has(a.id)) { S.albums.delete(a.id); dirtyA.add(a.id); }
}

async function flush() {
  const puts = (dirty, map) => [...dirty].map((id) => map.get(id)).filter(Boolean);
  const dels = (dirty, map) => [...dirty].filter((id) => !map.has(id));
  const dt = dirtyT, da = dirtyA;
  dirtyT = new Set(); dirtyA = new Set();
  await db.bulk('tracks', puts(dt, S.tracks), dels(dt, S.tracks));
  await db.bulk('albums', puts(da, S.albums), dels(da, S.albums));
}
const saveMeta = () => db.put('kv', S.meta, 'meta');

// ---------- load / sync ----------
export async function load() {
  const [tracks, albums, artists, playlists, meta] = await Promise.all([
    db.getAll('tracks'), db.getAll('albums'), db.getAll('artists'), db.getAll('playlists'), db.get('kv', 'meta'),
  ]);
  S.tracks = new Map(tracks.map((t) => [t.id, t]));
  S.albums = new Map(albums.map((a) => [a.id, a]));
  S.followed = new Map(artists.map((a) => [a.id, a]));
  S.playlists = playlists.sort((a, b) => a.pos - b.pos);
  S.meta = meta || null;
  changed();
  return hasData();
}
export const hasData = () => !!S.meta?.lastSync;
export const meta = () => S.meta;
export const syncing = () => !!S.syncing;
export const progress = () => S.progress;
export const isStale = () => !S.meta?.lastSync || !S.meta.complete || Date.now() - S.meta.lastSync > STALE_MS;

/** "Loading your library · 1,240 of 5,930 songs" (first sync) / "Updating library… 1,240 of 5,930 songs". */
export function progressText() {
  const p = S.progress;
  const lead = hasData() ? 'Updating library…' : 'Loading your library';
  if (!p || !p.total) return lead;
  const n = (x) => Number(x).toLocaleString('en-US');
  return `${lead}${hasData() ? ' ' : ' · '}${n(Math.min(p.done, p.total))} of ${n(p.total)} ${p.phase}`;
}
function setProgress(phase, done, total) {
  S.progress = { phase, done, total };
  bus.emit('library:progress', S.progress);
}

/** Sync if stale, at most once per 15 minutes automatically. Never loops. */
export function syncIfStale() {
  if (!isStale() || S.syncing) return null;
  if (S.meta?.lastAttempt && Date.now() - S.meta.lastAttempt < MIN_AUTO_GAP_MS && hasData()) return null;
  return sync();
}

export function sync({ full = false } = {}) {
  if (S.syncing) return S.syncing;
  S.syncing = (async () => {
    bus.emit('library:sync-start');
    const profile = await sp.me();
    if (S.meta?.userId && S.meta.userId !== profile.id) await clear(); // a different account signed in
    const isFull = full || !S.meta?.complete;
    S.meta = { ...(S.meta || {}), userId: profile.id, displayName: profile.display_name || profile.id, avatar: profile.images?.[0]?.url || '', lastAttempt: Date.now(), complete: false };
    await saveMeta();
    await syncAlbums(isFull);
    await syncTracks(isFull);
    await syncFollowed();
    await syncPlaylists();
    gc();
    await flush();
    S.meta = { ...S.meta, lastSync: Date.now(), complete: true };
    await saveMeta();
    changed();
  })()
    .catch(async (e) => {
      await flush().catch(() => {}); // keep partial progress
      changed();
      throw e;
    })
    .finally(() => {
      S.syncing = null;
      S.progress = null;
      bus.emit('library:sync-end');
    });
  return S.syncing;
}

async function syncAlbums(full) {
  const fetched = [];
  let offset = 0, total = 0;
  for (;;) {
    const page = await sp.savedAlbums(offset);
    total = page.total;
    let known = false;
    for (const it of page.items) {
      if (!full && S.albums.get(it.album.id)?.saved) { known = true; break; }
      fetched.push(it);
    }
    setProgress('albums', offset + page.items.length, total);
    if (known || !page.next || !page.items.length) break;
    offset += page.items.length;
  }
  if (!full) {
    const savedNow = [...S.albums.values()].filter((a) => a.saved).length;
    const newOnes = fetched.filter((it) => !S.albums.get(it.album.id)?.saved).length;
    if (savedNow + newOnes !== total) return syncAlbums(true); // something was removed elsewhere
  }
  if (full) {
    const keep = new Set(fetched.map((it) => it.album.id));
    for (const a of S.albums.values()) if (a.saved && !keep.has(a.id)) unsaveAlbumLocal(a.id);
  }
  let i = 0;
  for (const it of fetched) {
    const rec = ingestAlbum(it.album, { saved: true, added: Date.parse(it.added_at) || Date.now() });
    if ((it.album.tracks?.total || 0) > (it.album.tracks?.items?.length || 0)) {
      for (const t of await fetchRestOfAlbum(it.album)) ingestAlbumTrack(t, rec.id, true);
    }
    if (++i % 50 === 0) await flush();
  }
  await flush();
}

async function syncTracks(full) {
  const seen = new Set();
  let offset = 0, total = 0, pending = [];
  const ingest = async () => {
    for (const it of pending) ingestLikedTrack(it.track, Date.parse(it.added_at));
    pending = [];
    await flush();
  };
  for (;;) {
    const page = await sp.savedTracks(offset);
    total = page.total;
    let known = false;
    for (const it of page.items) {
      if (!it.track?.id) continue;
      if (!full && S.tracks.get(it.track.id)?.liked) { known = true; break; }
      seen.add(it.track.id);
      pending.push(it);
    }
    setProgress('songs', offset + page.items.length, total);
    if (pending.length >= 1000) await ingest(); // save progress during long first syncs
    if (known || !page.next || !page.items.length) break;
    offset += page.items.length;
  }
  await ingest();
  if (full) {
    for (const t of S.tracks.values()) if (t.liked && !seen.has(t.id)) unlikeLocal(t.id);
    await flush();
  } else {
    const likedNow = [...S.tracks.values()].filter((t) => t.liked).length;
    if (likedNow !== total) return syncTracks(true); // something was removed elsewhere
  }
}

async function syncFollowed() {
  const list = [];
  let after;
  for (;;) {
    const page = await sp.followedArtists(after);
    const p = page.artists;
    list.push(...p.items.map(normArtist));
    setProgress('artists', list.length, p.total ?? list.length);
    after = p.cursors?.after;
    if (!p.next || !after || !p.items.length) break;
  }
  S.followed = new Map(list.map((a) => [a.id, a]));
  await db.replaceAll('artists', list);
}

// Playlists added or removed lately: id → { rec (null = removed), done (0 while the request runs) }.
// A list fetched around the same time may predate the change, so the change wins over it.
const playlistEdits = new Map();
const EDIT_GRACE_MS = 30_000;
function withRecentEdits(list, fetchedFrom) {
  for (const [id, e] of playlistEdits) {
    if (e.done && e.done < fetchedFrom - EDIT_GRACE_MS) { playlistEdits.delete(id); continue; }
    const at = list.findIndex((p) => p.id === id);
    if (!e.rec && at >= 0) list.splice(at, 1);
    else if (e.rec && at < 0) list.push(e.rec);
  }
  return list.sort((a, b) => a.pos - b.pos);
}

async function syncPlaylists() {
  const from = Date.now();
  const list = [];
  let offset = 0;
  for (;;) {
    const page = await sp.myPlaylists(offset);
    for (const p of page.items) {
      if (!p) continue;
      list.push({
        id: p.id, uri: p.uri, name: p.name, pos: list.length,
        ownerId: p.owner?.id || '', ownerName: p.owner?.display_name || p.owner?.id || '',
        total: (p.items || p.tracks)?.total ?? 0, collaborative: !!p.collaborative, snapshot: p.snapshot_id || '',
        ...pickImages(p.images),
      });
    }
    setProgress('playlists', list.length, page.total);
    if (!page.next || !page.items.length) break;
    offset += page.items.length;
  }
  S.playlists = withRecentEdits(list, from);
  await db.replaceAll('playlists', S.playlists);
}

export async function clear() {
  S.tracks = new Map(); S.albums = new Map(); S.followed = new Map(); S.playlists = []; S.meta = null;
  playlistEdits.clear();
  dirtyT = new Set(); dirtyA = new Set();
  await db.clearAll();
  changed();
}

// ---------- queries ----------
const savedAlbumsArr = () => memoize('savedAlbums', () => [...S.albums.values()].filter((a) => a.saved));

function artistIndex() {
  return memoize('artistIndex', () => {
    const idx = new Map();
    const entry = (a) => {
      let e = idx.get(a.id);
      if (!e) { e = { id: a.id, name: a.name, uri: `spotify:artist:${a.id}`, albums: new Set(), songs: new Set() }; idx.set(a.id, e); }
      return e;
    };
    for (const a of S.followed.values()) entry(a);
    for (const al of savedAlbumsArr()) for (const ar of al.artists) entry(ar).albums.add(al.id);
    for (const t of S.tracks.values()) {
      if (t.liked) for (const ar of t.artists) entry(ar).songs.add(t.id);
      if (t.inSaved) for (const ar of S.albums.get(t.inSaved)?.artists || []) entry(ar).songs.add(t.id);
    }
    return idx;
  });
}

export function getArtist(id) {
  const f = S.followed.get(id);
  const e = artistIndex().get(id);
  if (!f && !e) return null;
  return { id, uri: `spotify:artist:${id}`, name: f?.name || e?.name, imgS: f?.imgS, img: f?.img, imgL: f?.imgL, followed: !!f };
}

/** Library artists A–Z (leading "The ", "A ", "An " ignored) with album/song counts. */
export function artists() {
  return memoize('artists', () => [...artistIndex().values()]
    .map((e) => ({ ...getArtist(e.id), albumCount: e.albums.size, songCount: e.songs.size }))
    .sort(byName));
}

export function artistLibrary(id) {
  const e = artistIndex().get(id);
  if (!e) return { albums: [], songs: [] };
  const albums = [...e.albums].map((a) => S.albums.get(a)).sort((a, b) => (b.year - a.year) || byName(a, b));
  const songs = [...e.songs].map((t) => S.tracks.get(t)).sort(byName);
  return { albums, songs };
}

export function albums(sort = 'title') {
  return memoize(`albums:${sort}`, () => {
    const list = [...savedAlbumsArr()];
    const artist = (a) => a.artists[0]?.name || '';
    if (sort === 'artist') list.sort((a, b) => compareNames(artist(a), artist(b)) || (a.year - b.year) || byName(a, b));
    else if (sort === 'year') list.sort((a, b) => (b.year - a.year) || byName(a, b));
    else if (sort === 'recent') list.sort((a, b) => b.added - a.added);
    else list.sort(byName);
    return list;
  });
}

export function songs(includeAlbumTracks = false) {
  return memoize(`songs:${includeAlbumTracks}`, () =>
    [...S.tracks.values()].filter((t) => t.liked || (includeAlbumTracks && t.inSaved)).sort(byName));
}

export const getAlbum = (id) => S.albums.get(id) || null;
export const getTrack = (id) => S.tracks.get(id) || null;
export function albumTracks(id) {
  return [...S.tracks.values()].filter((t) => t.albumId === id && (t.inSaved === id || t.liked))
    .sort((a, b) => (a.disc - b.disc) || (a.no - b.no));
}
export const playlists = () => S.playlists;
export const getPlaylist = (id) => S.playlists.find((p) => p.id === id) || null;
export const counts = () => ({ artists: artists().length, albums: savedAlbumsArr().length, songs: songs(false).length, playlists: S.playlists.length });

export const isLiked = (id) => !!S.tracks.get(id)?.liked;
export const isAlbumSaved = (id) => !!S.albums.get(id)?.saved;
export const isFollowed = (id) => S.followed.has(id);

// ---------- mutations (optimistic, reverted on failure) ----------
export async function setTrackLiked(track, liked) {
  // track: API TrackObject (with album) or a library track record
  const id = track.id;
  const prev = S.tracks.get(id);
  if (liked) {
    if (track.album && typeof track.album === 'object') ingestLikedTrack(track, Date.now());
    else {
      const b = prev || track;
      upsertTrack({ id: b.id, uri: b.uri, name: b.name, dur: b.dur || 0, no: b.no || 0, disc: b.disc || 1, artists: b.artists || [], albumId: b.albumId || '', explicit: !!b.explicit, inSaved: b.inSaved || '', liked: Date.now() });
    }
  } else unlikeLocal(id);
  changed();
  try {
    await (liked ? sp.saveToLibrary([track.uri]) : sp.removeFromLibrary([track.uri]));
  } catch (e) {
    if (prev) upsertTrack(prev); else { S.tracks.delete(id); dirtyT.add(id); }
    changed();
    throw e;
  } finally {
    gc();
    await flush().catch(() => {});
  }
}

export async function setAlbumSaved(albumId, saved) {
  const prevAlbum = S.albums.get(albumId);
  if (saved) {
    const full = await sp.album(albumId);
    const rest = await fetchRestOfAlbum(full);
    await sp.saveToLibrary([full.uri]);
    ingestAlbum(full, { saved: true, added: Date.now() });
    for (const t of rest) ingestAlbumTrack(t, albumId, true);
    changed();
  } else {
    const snapshot = albumTracks(albumId).map((t) => ({ ...t }));
    unsaveAlbumLocal(albumId);
    changed();
    try {
      await sp.removeFromLibrary([`spotify:album:${albumId}`]);
    } catch (e) {
      if (prevAlbum) upsertAlbum(prevAlbum);
      for (const t of snapshot) upsertTrack(t);
      changed();
      throw e;
    }
  }
  gc();
  await flush().catch(() => {});
}

export async function setArtistFollowed(artist, follow) {
  const rec = artist.images ? normArtist(artist) : { id: artist.id, uri: artist.uri || `spotify:artist:${artist.id}`, name: artist.name, imgS: artist.imgS, img: artist.img, imgL: artist.imgL };
  const had = S.followed.get(rec.id);
  if (follow) S.followed.set(rec.id, rec); else S.followed.delete(rec.id);
  changed();
  try {
    await (follow ? sp.saveToLibrary([rec.uri]) : sp.removeFromLibrary([rec.uri]));
  } catch (e) {
    if (had) S.followed.set(rec.id, had); else S.followed.delete(rec.id);
    changed();
    throw e;
  }
  await db.replaceAll('artists', [...S.followed.values()]).catch(() => {});
}

export const isPlaylistSaved = (id) => S.playlists.some((p) => p.id === id);
/** Removing your own playlist deletes it from the Spotify account, so callers ask first. */
export const ownsPlaylist = (p) => !!p?.ownerId && p.ownerId === S.meta?.userId;
/** p: a library playlist record, or the same fields for one that isn't saved. */
export async function setPlaylistSaved(p, saved) {
  const had = getPlaylist(p.id);
  const put = (rec) => { S.playlists = [...S.playlists.filter((x) => x.id !== rec.id), rec].sort((a, b) => a.pos - b.pos); };
  const drop = () => { S.playlists = S.playlists.filter((x) => x.id !== p.id); };
  const uri = `spotify:playlist:${p.id}`;
  if (saved) put({ collaborative: false, snapshot: '', total: 0, ...p, uri, pos: p.pos ?? Math.min(0, ...S.playlists.map((x) => x.pos)) - 1 });
  else drop();
  const edit = { rec: saved ? getPlaylist(p.id) : null, done: 0 };
  playlistEdits.set(p.id, edit);
  changed();
  try {
    await (saved ? sp.saveToLibrary([uri]) : sp.removeFromLibrary([uri]));
    edit.done = Date.now();
  } catch (e) {
    if (playlistEdits.get(p.id) === edit) {
      playlistEdits.delete(p.id);
      if (had) put(had); else drop();
      changed();
    }
    throw e;
  } finally {
    await db.replaceAll('playlists', S.playlists).catch(() => {}); // also after a failure: a sync may have stored the list meanwhile
  }
}

/** Remember an artist image fetched for the artist page (followed artists only are persisted). */
export function noteArtistImages(apiArtist) {
  const f = S.followed.get(apiArtist.id);
  if (f && !f.img && apiArtist.images?.length) {
    S.followed.set(f.id, { ...f, ...pickImages(apiArtist.images) });
    db.put('artists', S.followed.get(f.id)).catch(() => {});
  }
}
