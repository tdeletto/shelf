// Endpoint wrappers. Every path and parameter here is in the Personal-tier OpenAPI spec.
import { request } from './api.js';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const csv = (a) => a.join(',');

// Users / library
export const me = () => request('/me', { ttl: 60 * MIN });
export const savedAlbums = (offset = 0) => request('/me/albums', { query: { limit: 50, offset } });
export const savedTracks = (offset = 0) => request('/me/tracks', { query: { limit: 50, offset } });
export const followedArtists = (after) => request('/me/following', { query: { type: 'artist', limit: 50, after } });
export const myPlaylists = (offset = 0) => request('/me/playlists', { query: { limit: 50, offset } });

/** Save/remove any URIs (tracks, albums, artists, playlists). Max 40 per request. */
async function libraryWrite(method, uris) {
  for (let i = 0; i < uris.length; i += 40) {
    await request('/me/library', { method, query: { uris: csv(uris.slice(i, i + 40)) } });
  }
}
export const saveToLibrary = (uris) => libraryWrite('PUT', uris);
export const removeFromLibrary = (uris) => libraryWrite('DELETE', uris);

// Catalog (cached on-device for a few days: only what's needed to show pages again quickly)
export const album = (id) => request(`/albums/${id}`, { ttl: 3 * DAY, persist: true });
export const albumTracks = (id, offset = 0) => request(`/albums/${id}/tracks`, { query: { limit: 50, offset }, ttl: 3 * DAY, persist: true });
export const artist = (id) => request(`/artists/${id}`, { ttl: 3 * DAY, persist: true });
export const track = (id) => request(`/tracks/${id}`, { ttl: 3 * DAY, persist: true });
export const artistAlbums = (id, offset = 0, groups = 'album,single,compilation') =>
  request(`/artists/${id}/albums`, { query: { include_groups: groups, limit: 10, offset }, ttl: DAY, persist: true });
export const playlist = (id) => request(`/playlists/${id}`, { ttl: 10 * MIN });
export const playlistItems = (id, offset = 0, limit = 50) => request(`/playlists/${id}/items`, { query: { limit, offset }, ttl: 10 * MIN });

/** Search: limit is at most 10 per type in this tier. opts.long: cache for a day on-device (Popular). */
export const search = (q, types, offset = 0, { long = false } = {}) =>
  request('/search', { query: { q, type: csv([].concat(types)), limit: 10, offset }, ttl: long ? DAY : 10 * MIN, persist: long });

/** Pages per "Show more". The tier caps one request at 10, so a page is several requests in parallel. */
export const SEARCH_PAGES = 3;
const SEARCH_MAX = 1000; // Spotify's offset ceiling for search

/**
 * Up to SEARCH_PAGES × 10 items from `offset`, fetched in parallel and merged into one page:
 * { items, fetched, next, total }, where `fetched` is the raw count (for the next offset)
 * and `next` is the offset to ask for next, or null at the end.
 * get(offset) returns a paging object ({ items, next, total }) for 10 items at that offset.
 */
async function parallelPage(get, offset, max = Infinity, total = null) {
  // Never ask past the ceiling, or past a total the previous page already told us (R6-5).
  const end = total != null ? Math.min(max, total) : max;
  const offsets = [];
  for (let i = 0; i < SEARCH_PAGES && offset + i * 10 < end; i++) offsets.push(offset + i * 10);
  if (!offsets.length) return { items: [], fetched: 0, next: null, total: total ?? 0 };
  // A later page failing shouldn't throw away the first one's results.
  const pages = (await Promise.all(offsets.map((o, i) => (i === 0 ? get(o) : get(o).catch(() => null))))).filter(Boolean);
  let items = [], fetched = 0, more = false;
  for (const pg of pages) {
    items = items.concat(pg.items || []);
    fetched += (pg.items || []).length;
    more = !!pg.next;
    if (!pg.next) break; // nothing after this page
  }
  if (pages.length < offsets.length) more = false; // a later page failed: stop at what we have
  const tot = pages[0]?.total ?? total ?? 0;
  const next = more && offset + fetched < Math.min(max, tot || Infinity) ? offset + fetched : null;
  return { items: items.filter(Boolean), fetched, next, total: tot };
}

/** One search type, 30 per page (see parallelPage). */
export const searchPage = (q, type, offset = 0, opts = {}) =>
  parallelPage((o) => search(q, type, o, opts).then((r) => r?.[`${type}s`]), offset, SEARCH_MAX, opts.total ?? null);

/** An artist's releases of one include_groups value, 30 per page, newest first (the API's order). */
export const artistReleasesPage = (id, group, offset = 0, total = null) =>
  parallelPage((o) => artistAlbums(id, o, group), offset, Infinity, total);

// Player
const dev = (deviceId) => (deviceId ? { device_id: deviceId } : undefined);
export const playerState = () => request('/me/player');
export const devices = () => request('/me/player/devices');
export const transfer = (deviceId, play) => request('/me/player', { method: 'PUT', body: { device_ids: [deviceId], play: !!play } });
/** body: { context_uri, offset: { uri } | { position }, position_ms } or { uris } or undefined to resume */
export const play = (body, deviceId) => request('/me/player/play', { method: 'PUT', query: dev(deviceId), body });
export const pause = (deviceId) => request('/me/player/pause', { method: 'PUT', query: dev(deviceId) });
export const next = (deviceId) => request('/me/player/next', { method: 'POST', query: dev(deviceId) });
export const previous = (deviceId) => request('/me/player/previous', { method: 'POST', query: dev(deviceId) });
export const seek = (ms, deviceId) => request('/me/player/seek', { method: 'PUT', query: { position_ms: Math.max(0, Math.round(ms)), ...dev(deviceId) } });
export const repeat = (state, deviceId) => request('/me/player/repeat', { method: 'PUT', query: { state, ...dev(deviceId) } });
export const shuffle = (state, deviceId) => request('/me/player/shuffle', { method: 'PUT', query: { state: !!state, ...dev(deviceId) } });
export const volume = (pct, deviceId) => request('/me/player/volume', { method: 'PUT', query: { volume_percent: Math.max(0, Math.min(100, Math.round(pct))), ...dev(deviceId) } });
export const queue = () => request('/me/player/queue');
export const addToQueue = (uri, deviceId) => request('/me/player/queue', { method: 'POST', query: { uri, ...dev(deviceId) } });
