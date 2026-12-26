// Fetch-level fake of api.spotify.com + accounts.spotify.com, following the Personal-tier spec:
// same paths, parameter limits, response shapes and error bodies. Also simulates playback.
import { generate, colorArt } from './data.js';
import { sha256Base64Url } from '../auth.js';

const API = 'https://api.spotify.com/v1';
const KEY_STATE = 'shelf.mock.state';
const KEY_AUTH = 'shelf.mock.auth';
const KEY_CFG = 'shelf.mock.config';
const KEY_CODES = 'shelf.mock.codes';
const SDK_NAME = 'Shelf (this browser)';

let D = null;     // generated catalog (immutable)
let S = null;     // mutable library + player state (library parts persisted)
export const log = [];
const listeners = new Set(); // SDK state listeners

// ---------------- config / faults ----------------
export function config() {
  try { return { fault: 'none', latency: 40, shortTokens: false, ...JSON.parse(localStorage.getItem(KEY_CFG) || '{}') }; }
  catch { return { fault: 'none', latency: 40, shortTokens: false }; }
}
export function setConfig(patch) {
  const c = { ...config(), ...patch };
  if (patch.fault === '429-retry') c.retryLeft = 2;
  if (patch.fault === '404-nodevice') { c.fault = 'none'; if (S) { S.player.deviceId = null; S.player.playing = false; emitSdk(); } }
  localStorage.setItem(KEY_CFG, JSON.stringify(c));
  return c;
}

// ---------------- state ----------------
function freshState() {
  return {
    saved: D.savedAlbums.map((x) => [...x]),
    liked: D.liked.map((x) => [...x]),
    followed: [...D.followed],
    playlists: D.playlists.map((p) => p.id),
  };
}
function persist() { localStorage.setItem(KEY_STATE, JSON.stringify({ saved: S.saved, liked: S.liked, followed: S.followed, playlists: S.playlists })); }
export function init() {
  if (D) return;
  D = generate();
  let lib = null;
  try { lib = JSON.parse(localStorage.getItem(KEY_STATE) || 'null'); } catch { /* ignore */ }
  S = {
    ...freshState(), ...lib,
    devices: [
      { id: 'mockdev-livingroom-0001', name: 'Living Room speaker', type: 'Speaker', volume_percent: 40, supports_volume: true },
      { id: 'mockdev-wholehouse-0002', name: 'Whole House', type: 'CastAudio', volume_percent: 35, supports_volume: true },
      { id: 'mockdev-kitchen-0003', name: 'Kitchen display', type: 'Speaker', volume_percent: 50, supports_volume: true, sleeping: true },
      { id: 'mockdev-phone-0004', name: 'Pixel phone', type: 'Smartphone', volume_percent: 70, supports_volume: false },
    ],
    player: { deviceId: null, playing: false, list: [], index: 0, base: 0, startedAt: 0, shuffle: false, repeat: 'off', contextUri: null, queue: [], ts: Date.now() },
  };
}
/** Ids for tests: the prolific catalogue artist, a library artist and track, an unknown id. */
export function ids() {
  const libTrack = S.liked[0]?.[0];
  return { proArtist: D.pro, libArtist: D.T.get(libTrack)?.artistIds[0], libTrack, proTrack: D.AL.get(D.A.get(D.pro).albums[2]).trackIds[0], unknown: 'ZZZZZZZZZZZZZZZZZZZZZZ' };
}
export function resetLibrary() { S.saved = D.savedAlbums.map((x) => [...x]); S.liked = D.liked.map((x) => [...x]); S.followed = [...D.followed]; persist(); }

/** Stands in for the bundled genre table; every 12th artist is unknown, as in real life. */
export const artistGenres = (id) => { const a = D.A.get(id); return a && D.artists.indexOf(a) % 12 !== 11 ? a.genres : []; };

/** Simulate changes made in another Spotify app (tests incremental sync). */
export function externalChange() {
  const likedSet = new Set(S.liked.map((x) => x[0]));
  const fresh = D.tracks.filter((t) => !likedSet.has(t.id)).slice(0, 3);
  const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  S.liked.unshift(...fresh.map((t) => [t.id, now]));
  S.saved.splice(5, 1); // an album removed elsewhere (not at the top: needs the total check)
  persist();
  return { added: fresh.map((t) => t.name) };
}

// ---------------- object builders (spec shapes) ----------------
const ext = (type, id) => ({ spotify: `https://open.spotify.com/${type}/${id}` });
const simpleArtist = (id) => { const a = D.A.get(id); return { external_urls: ext('artist', id), href: `${API}/artists/${id}`, id, name: a.name, type: 'artist', uri: `spotify:artist:${id}` }; };
const fullArtist = (id) => ({ ...simpleArtist(id), images: D.A.get(id).images });
function simpleAlbum(id) {
  const al = D.AL.get(id);
  return {
    album_type: al.type, total_tracks: al.trackIds.length, external_urls: ext('album', id), href: `${API}/albums/${id}`, id,
    images: al.images, name: al.name, release_date: al.date, release_date_precision: 'day', type: 'album', uri: `spotify:album:${id}`,
    artists: al.artistIds.map(simpleArtist),
  };
}
function simpleTrack(id) {
  const t = D.T.get(id);
  return {
    artists: t.artistIds.map(simpleArtist), disc_number: t.disc, duration_ms: t.dur, explicit: t.explicit,
    external_urls: ext('track', id), href: `${API}/tracks/${id}`, id, is_playable: true, name: t.name,
    track_number: t.no, type: 'track', uri: `spotify:track:${id}`, is_local: false,
  };
}
const fullTrack = (id) => ({ ...simpleTrack(id), album: simpleAlbum(D.T.get(id).albumId) });
function paging(url, all, offset, limit, map) {
  const items = all.slice(offset, offset + limit).map(map);
  const u = (o) => { const x = new URL(url); x.searchParams.set('offset', o); x.searchParams.set('limit', limit); return x.toString(); };
  return { href: url, items, limit, next: offset + limit < all.length ? u(offset + limit) : null, offset, previous: offset > 0 ? u(Math.max(0, offset - limit)) : null, total: all.length };
}
const LABELS = ['Northlight Records', 'Harbour Sound', 'Low Tide Music', 'Fieldnote', 'Paper Boat Records', ''];
const labelOf = (id) => LABELS[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % LABELS.length];
function fullAlbum(id) {
  const al = D.AL.get(id);
  const label = labelOf(id);
  const owner = label || `${D.A.get(al.artistIds[0]).name}`;
  return {
    ...simpleAlbum(id), label, popularity: 0,
    tracks: paging(`${API}/albums/${id}/tracks`, al.trackIds, 0, 50, simpleTrack),
    copyrights: [{ text: `${al.year} ${owner} Ltd.`, type: 'C' }, { text: `℗ ${al.year} ${owner} Ltd.`, type: 'P' }],
  };
}
function playlistObj(p, full) {
  const base = {
    collaborative: p.collaborative, description: p.description || '', external_urls: ext('playlist', p.id), href: `${API}/playlists/${p.id}`, id: p.id,
    images: p.images, name: p.name, owner: { id: p.owner, display_name: p.ownerName || 'Mock Listener', type: 'user', uri: `spotify:user:${p.owner}`, external_urls: ext('user', p.owner), href: '' },
    public: false, snapshot_id: `snap-${p.trackIds.length}`, type: 'playlist', uri: `spotify:playlist:${p.id}`,
  };
  if (!full) return { ...base, items: { href: `${API}/playlists/${p.id}/items`, total: p.trackIds.length } };
  return p.locked ? base : { ...base, items: paging(`${API}/playlists/${p.id}/items`, p.trackIds, 0, 100, plItem) };
}
const plItem = (id) => ({ added_at: '2026-01-01T00:00:00Z', added_by: { id: 'mockuser', type: 'user' }, is_local: false, item: fullTrack(id), track: fullTrack(id) });

// ---------------- helpers ----------------
const err = (status, message, reason, headers) => ({ status, body: { error: { status, message, ...(reason ? { reason } : {}) } }, headers });
const ok = (body) => ({ status: 200, body });
const noContent = () => ({ status: 204 });
function intParam(q, name, def, max, min = 0) {
  if (!q.has(name)) return def;
  const v = Number(q.get(name));
  if (!Number.isInteger(v) || v < min || v > max) throw err(400, `Invalid ${name}`);
  return v;
}
const isId = (s) => /^[A-Za-z0-9]{22}$/.test(s);
const deviceById = (id) => S.devices.find((d) => d.id === id);

// ---------------- auth ----------------
function authState() { try { return JSON.parse(localStorage.getItem(KEY_AUTH) || '{}'); } catch { return {}; } }
function issue(scope) {
  const n = Math.random().toString(36).slice(2);
  const ttl = config().shortTokens ? 90 : 3600;
  const a = { at: `mock-at-${n}`, atExp: Date.now() + ttl * 1000, rt: `mock-rt-${n}`, scope };
  localStorage.setItem(KEY_AUTH, JSON.stringify(a));
  return { access_token: a.at, token_type: 'Bearer', expires_in: ttl, refresh_token: a.rt, scope };
}
/** Scopes granted to an access token (the SDK checks these, like the real one). */
export function tokenScopes(token) { const a = authState(); return a.at === token ? (a.scope || '').split(/\s+/).filter(Boolean) : []; }
/** Simulate an older grant: drop scopes from the stored token (server side and Shelf's copy). */
export function dropScopes(list, { serverOnly = false } = {}) {
  const a = authState(); a.scope = (a.scope || '').split(/\s+/).filter((x) => x && !list.includes(x)).join(' ');
  localStorage.setItem(KEY_AUTH, JSON.stringify(a));
  if (!serverOnly) try { const t = JSON.parse(localStorage.getItem('shelf.tokens')); t.scope = a.scope; localStorage.setItem('shelf.tokens', JSON.stringify(t)); } catch { /* ignore */ }
}
export function expireAccessToken() { const a = authState(); a.atExp = 0; localStorage.setItem(KEY_AUTH, JSON.stringify(a)); }
export function rememberCode(code, info) {
  const codes = JSON.parse(sessionStorage.getItem(KEY_CODES) || '{}');
  codes[code] = info;
  sessionStorage.setItem(KEY_CODES, JSON.stringify(codes));
}
async function tokenEndpoint(body) {
  const p = new URLSearchParams(body);
  const bad = (error, status = 400) => ({ status, body: { error, error_description: error } });
  if (p.get('grant_type') === 'authorization_code') {
    const codes = JSON.parse(sessionStorage.getItem(KEY_CODES) || '{}');
    const info = codes[p.get('code')];
    delete codes[p.get('code')];
    sessionStorage.setItem(KEY_CODES, JSON.stringify(codes));
    if (!info) return bad('invalid_grant');
    if (info.client_id !== p.get('client_id')) return bad('invalid_client');
    if (info.redirect_uri !== p.get('redirect_uri')) return bad('invalid_grant');
    if (await sha256Base64Url(p.get('code_verifier') || '') !== info.code_challenge) return bad('invalid_grant');
    if (config().fault === 'refresh-fail') setConfig({ fault: 'none' });
    return ok(issue(info.scope));
  }
  if (p.get('grant_type') === 'refresh_token') {
    const a = authState();
    if (config().fault === 'refresh-fail' || !a.rt || p.get('refresh_token') !== a.rt) return bad('invalid_grant');
    if (!p.get('client_id')) return bad('invalid_client');
    return ok(issue(a.scope));
  }
  return bad('unsupported_grant_type');
}

const NEEDS = [
  [/^GET \/me\/(albums|tracks)/, 'user-library-read'],
  [/^GET \/me\/following/, 'user-follow-read'],
  [/^GET \/me\/playlists/, 'playlist-read-private'],
  [/^GET \/playlists\/[^/]+\/items/, 'playlist-read-private'],
  [/^GET \/me\/player/, 'user-read-playback-state'],
  [/^(PUT|POST) \/me\/player/, 'user-modify-playback-state'],
];

// ---------------- player ----------------
const P = () => S.player;
function current() { const p = P(); return p.list[p.index] || null; }
function progress() { const p = P(); return p.playing ? p.base + (Date.now() - p.startedAt) : p.base; }
function advance() {
  // Move past finished tracks (lazily, whenever state is read).
  const p = P();
  let guard = 0;
  while (p.playing && current() && progress() >= D.T.get(current()).dur && guard++ < 50) {
    const over = progress() - D.T.get(current()).dur;
    if (p.repeat !== 'track') {
      if (p.queue.length) p.list.splice(p.index + 1, 0, p.queue.shift());
      p.index++;
      if (p.index >= p.list.length) { if (p.repeat === 'context') p.index = 0; else { p.index = p.list.length - 1; p.playing = false; p.base = 0; break; } }
    }
    p.base = over; p.startedAt = Date.now();
  }
}
function setPlaying(on) { const p = P(); p.base = progress(); p.playing = on; p.startedAt = Date.now(); p.ts = Date.now(); }
function contextTracks(uri) {
  const [, type, id] = uri.split(':');
  if (type === 'album' && D.AL.get(id)) return D.AL.get(id).trackIds;
  if (type === 'playlist') return D.playlists.find((x) => x.id === id)?.trackIds || null;
  if (type === 'artist' && D.A.get(id)) return D.A.get(id).albums.flatMap((a) => D.AL.get(a).trackIds).slice(0, 10);
  return null;
}
function playerObj() {
  advance();
  const p = P();
  const dev = deviceById(p.deviceId);
  if (!dev || !current()) return null;
  const tid = current();
  const [, ctype] = (p.contextUri || '').split(':');
  return {
    device: devObj(dev), repeat_state: p.repeat, shuffle_state: p.shuffle, smart_shuffle: false,
    context: p.contextUri ? { type: ctype, href: '', external_urls: ext(ctype, p.contextUri.split(':')[2]), uri: p.contextUri } : null,
    timestamp: p.ts, progress_ms: Math.min(progress(), D.T.get(tid).dur), is_playing: p.playing, item: fullTrack(tid),
    currently_playing_type: 'track', actions: { disallows: { resuming: p.playing, pausing: !p.playing } },
  };
}
function devObj(d) {
  return { id: d.id, is_active: d.id === P().deviceId, is_private_session: false, is_restricted: !!d.restricted, name: d.name, type: d.type, volume_percent: d.volume_percent, supports_volume: d.supports_volume };
}
function sdkState() {
  const o = playerObj();
  if (!o || !deviceById(P().deviceId)?.sdk) return null;
  const t = o.item;
  return {
    paused: !o.is_playing, position: o.progress_ms, duration: t.duration_ms, shuffle: o.shuffle_state, repeat_mode: { off: 0, context: 1, track: 2 }[o.repeat_state],
    context: { uri: o.context?.uri || null }, disallows: {},
    track_window: { current_track: { id: t.id, uri: t.uri, name: t.name, duration_ms: t.duration_ms, artists: t.artists.map((a) => ({ name: a.name, uri: a.uri })), album: { name: t.album.name, uri: t.album.uri, images: t.album.images } }, previous_tracks: [], next_tracks: [] },
  };
}
let sdkTimer = 0;
let lastSdkActive = false;
function emitSdk() {
  const s = sdkState();
  if (s || lastSdkActive) for (const fn of listeners) fn(s);
  lastSdkActive = !!s;
  clearTimeout(sdkTimer);
  if (s && !s.paused) sdkTimer = setTimeout(emitSdk, Math.max(200, s.duration - s.position + 50));
}
export function registerSdk(name, onState) {
  const id = 'mocksdk-thisbrowser-0005';
  if (!deviceById(id)) S.devices.push({ id, name, type: 'Computer', volume_percent: 80, supports_volume: true, sdk: true });
  listeners.add(onState);
  return { id, off: () => { listeners.delete(onState); S.devices = S.devices.filter((d) => d.id !== id); if (P().deviceId === id) { P().deviceId = null; P().playing = false; } } };
}
export function sdkCommand(cmd, arg) {
  const p = P();
  advance();
  if (cmd === 'toggle') setPlaying(!p.playing);
  if (cmd === 'pause') setPlaying(false);
  if (cmd === 'resume') setPlaying(true);
  if (cmd === 'next') skip(1);
  if (cmd === 'prev') skip(-1);
  if (cmd === 'seek') { p.base = arg; p.startedAt = Date.now(); }
  if (cmd === 'volume') { const d = deviceById(p.deviceId); if (d) d.volume_percent = Math.round(arg * 100); }
  emitSdk();
}
export const sdkStateNow = () => sdkState();
function skip(delta) {
  const p = P();
  if (delta > 0 && p.queue.length) p.list.splice(p.index + 1, 0, p.queue.shift());
  if (delta < 0 && progress() > 3000) { p.base = 0; p.startedAt = Date.now(); return; }
  p.index = Math.max(0, Math.min(p.list.length - 1, p.index + delta));
  p.base = 0; p.startedAt = Date.now(); p.ts = Date.now();
}
function targetDevice(q) {
  const id = q.get('device_id');
  if (id) {
    const d = deviceById(id);
    if (!d) throw err(404, 'Device not found');
    if (d.sleeping) { d.sleeping = false; throw err(404, 'Device not found'); } // first try fails: it was asleep
    return d;
  }
  const d = deviceById(P().deviceId);
  if (!d) throw err(404, 'Player command failed: No active device found', 'NO_ACTIVE_DEVICE');
  return d;
}

// ---------------- router ----------------
async function route(method, url, body) {
  const q = url.searchParams;
  const path = url.pathname.replace(/^\/v1/, '');
  const seg = path.split('/').filter(Boolean);
  const json = body ? JSON.parse(body) : null;

  if (method === 'GET' && path === '/me') return ok({ id: 'mockuser', display_name: 'Mock Listener', type: 'user', uri: 'spotify:user:mockuser', external_urls: ext('user', 'mockuser'), href: `${API}/users/mockuser`, images: [] });

  if (method === 'GET' && path === '/me/albums') {
    const limit = intParam(q, 'limit', 20, 50, 1); const offset = intParam(q, 'offset', 0, 100000);
    return ok(paging(url.toString(), S.saved, offset, limit, ([id, at]) => ({ added_at: at, album: fullAlbum(id) })));
  }
  if (method === 'GET' && path === '/me/tracks') {
    const limit = intParam(q, 'limit', 20, 50, 1); const offset = intParam(q, 'offset', 0, 100000);
    return ok(paging(url.toString(), S.liked, offset, limit, ([id, at]) => ({ added_at: at, track: fullTrack(id) })));
  }
  if (method === 'GET' && path === '/me/following') {
    if (q.get('type') !== 'artist') throw err(400, 'Invalid type');
    const limit = intParam(q, 'limit', 20, 50, 1);
    const after = q.get('after');
    const start = after ? S.followed.indexOf(after) + 1 : 0;
    const items = S.followed.slice(start, start + limit);
    const last = items[items.length - 1];
    const more = start + limit < S.followed.length;
    return ok({ artists: { href: url.toString(), items: items.map(fullArtist), limit, next: more ? `${API}/me/following?type=artist&after=${last}&limit=${limit}` : null, cursors: { after: more ? last : null }, total: S.followed.length } });
  }
  if (method === 'GET' && path === '/me/playlists') {
    const limit = intParam(q, 'limit', 20, 50, 1); const offset = intParam(q, 'offset', 0, 100000);
    return ok(paging(url.toString(), S.playlists.map((id) => D.playlists.find((p) => p.id === id)), offset, limit, (p) => playlistObj(p, false)));
  }
  if (path === '/me/library' && (method === 'PUT' || method === 'DELETE')) {
    const uris = (q.get('uris') || '').split(',').filter(Boolean);
    if (!uris.length || uris.length > 40) throw err(400, 'Bad request: uris');
    const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    for (const uri of uris) {
      const [, type, id] = uri.split(':');
      if (!isId(id)) throw err(400, 'Invalid URI');
      if (type === 'track') { S.liked = S.liked.filter((x) => x[0] !== id); if (method === 'PUT') S.liked.unshift([id, now]); }
      else if (type === 'album') { S.saved = S.saved.filter((x) => x[0] !== id); if (method === 'PUT') S.saved.unshift([id, now]); }
      else if (type === 'artist') { S.followed = S.followed.filter((x) => x !== id); if (method === 'PUT') S.followed.unshift(id); }
      else if (type === 'playlist') {
        if (!authState().scope?.split(' ').includes('playlist-modify-public')) throw err(403, 'Insufficient client scope');
        S.playlists = S.playlists.filter((x) => x !== id); if (method === 'PUT') S.playlists.unshift(id);
      } else throw err(400, 'Unsupported URI type');
    }
    persist();
    return { status: 200, body: null };
  }
  if (method === 'GET' && path === '/me/library/contains') {
    const uris = (q.get('uris') || '').split(',').filter(Boolean);
    if (!uris.length || uris.length > 40) throw err(400, 'Bad request: uris');
    return ok(uris.map((u) => { const [, t, id] = u.split(':'); return t === 'track' ? S.liked.some((x) => x[0] === id) : t === 'album' ? S.saved.some((x) => x[0] === id) : t === 'playlist' ? S.playlists.includes(id) : S.followed.includes(id); }));
  }
  if (method === 'GET' && seg[0] === 'albums' && seg.length >= 2) {
    const al = D.AL.get(seg[1]);
    if (!isId(seg[1])) throw err(400, 'Invalid base62 id');
    if (!al) throw err(404, 'Resource not found');
    if (seg.length === 2) return ok(fullAlbum(al.id));
    if (seg[2] === 'tracks') { const limit = intParam(q, 'limit', 20, 50, 1); const offset = intParam(q, 'offset', 0, 100000); return ok(paging(url.toString(), al.trackIds, offset, limit, simpleTrack)); }
  }
  if (method === 'GET' && seg[0] === 'artists' && seg.length >= 2) {
    const a = D.A.get(seg[1]);
    if (!isId(seg[1])) throw err(400, 'Invalid base62 id');
    if (!a) throw err(404, 'Resource not found');
    if (seg.length === 2) return ok(fullArtist(a.id));
    if (seg[2] === 'albums') {
      const limit = intParam(q, 'limit', 5, 10, 1); const offset = intParam(q, 'offset', 0, 100000);
      const groups = (q.get('include_groups') || 'album,single,compilation,appears_on').split(',');
      if (groups.some((g) => !['album', 'single', 'compilation', 'appears_on'].includes(g))) throw err(400, 'Invalid include_groups');
      const own = a.albums.filter((x) => groups.includes(D.AL.get(x).type)).map((x) => [x, D.AL.get(x).type]);
      const guest = groups.includes('appears_on')
        ? D.albums.filter((al) => !al.artistIds.includes(a.id) && al.trackIds.some((t) => D.T.get(t).artistIds.includes(a.id))).map((al) => [al.id, 'appears_on'])
        : [];
      const list = [...own, ...guest].sort((x, y) => D.AL.get(y[0]).date.localeCompare(D.AL.get(x[0]).date));
      return ok(paging(url.toString(), list, offset, limit, ([x, g]) => ({ ...simpleAlbum(x), album_group: g })));
    }
  }
  if (method === 'GET' && seg[0] === 'playlists' && seg.length >= 2) {
    const p = D.playlists.find((x) => x.id === seg[1]);
    if (!p) throw err(404, 'Resource not found');
    if (seg.length === 2) return ok(playlistObj(p, true));
    if (seg[2] === 'items') {
      if (p.locked) throw err(403, 'Forbidden');
      const limit = intParam(q, 'limit', 100, 100, 1); const offset = intParam(q, 'offset', 0, 100000);
      return ok(paging(url.toString(), p.trackIds, offset, limit, plItem));
    }
  }
  if (method === 'GET' && seg[0] === 'tracks' && seg.length === 2) {
    if (!isId(seg[1])) throw err(400, 'Invalid base62 id');
    if (!D.T.get(seg[1])) throw err(404, 'Resource not found');
    return ok(fullTrack(seg[1]));
  }
  if (method === 'GET' && path === '/search') return ok(search(url, q));

  // ---- player ----
  if (path.startsWith('/me/player')) {
    if (method === 'GET' && path === '/me/player') { const o = playerObj(); return o ? ok(o) : noContent(); }
    if (method === 'GET' && path === '/me/player/devices') return ok({ devices: S.devices.map(devObj) });
    if (method === 'GET' && path === '/me/player/queue') { advance(); const p = P(); const up = [...p.queue, ...p.list.slice(p.index + 1)].slice(0, 20); return ok({ currently_playing: current() ? fullTrack(current()) : null, queue: up.map(fullTrack) }); }
    if (config().fault === '403-premium') throw err(403, 'Player command failed: Premium required', 'PREMIUM_REQUIRED');
    const p = P();
    if (method === 'PUT' && path === '/me/player') {
      const ids = json?.device_ids;
      if (!Array.isArray(ids) || ids.length !== 1) throw err(400, 'Bad request');
      const d = deviceById(ids[0]);
      if (!d) throw err(404, 'Device not found');
      if (d.sleeping) { d.sleeping = false; throw err(404, 'Device not found'); }
      advance();
      if (!p.list.length) { p.list = D.T.size ? S.liked.slice(0, 50).map((x) => x[0]) : []; p.index = 0; p.base = 0; }
      p.deviceId = d.id;
      if (json.play) setPlaying(true);
      emitSdk();
      return noContent();
    }
    if (method === 'PUT' && path === '/me/player/play') {
      const d = targetDevice(q);
      advance();
      if (json?.context_uri) {
        const list = contextTracks(json.context_uri);
        if (!list) throw err(400, 'Invalid context uri');
        let index = 0;
        if (json.offset?.uri) index = Math.max(0, list.indexOf(json.offset.uri.split(':')[2]));
        else if (json.offset?.position != null) index = json.offset.position;
        if (index >= list.length) throw err(404, 'Offset out of range');
        Object.assign(p, { list: [...list], index, contextUri: json.context_uri, base: json.position_ms || 0 });
      } else if (json?.uris) {
        if (!json.uris.length) throw err(400, 'No uris');
        Object.assign(p, { list: json.uris.map((u) => u.split(':')[2]), index: json.offset?.position || 0, contextUri: null, base: 0 });
      } else if (!p.list.length) {
        Object.assign(p, { list: S.liked.slice(0, 50).map((x) => x[0]), index: 0, contextUri: null, base: 0 });
      }
      p.deviceId = d.id;
      p.startedAt = Date.now(); p.playing = true; p.ts = Date.now();
      emitSdk();
      return noContent();
    }
    const d = targetDevice(q);
    advance();
    if (method === 'PUT' && path === '/me/player/pause') { setPlaying(false); }
    else if (method === 'POST' && path === '/me/player/next') { skip(1); }
    else if (method === 'POST' && path === '/me/player/previous') { skip(-1); }
    else if (method === 'PUT' && path === '/me/player/seek') { const ms = intParam(q, 'position_ms', NaN, 1e9); if (Number.isNaN(ms)) throw err(400, 'Missing position_ms'); p.base = ms; p.startedAt = Date.now(); }
    else if (method === 'PUT' && path === '/me/player/repeat') { const s = q.get('state'); if (!['off', 'track', 'context'].includes(s)) throw err(400, 'Invalid state'); p.repeat = s; }
    else if (method === 'PUT' && path === '/me/player/shuffle') { const s = q.get('state'); if (!['true', 'false'].includes(s)) throw err(400, 'Invalid state'); p.shuffle = s === 'true'; }
    else if (method === 'PUT' && path === '/me/player/volume') { if (!d.supports_volume) throw err(403, 'Cannot control device volume', 'VOLUME_CONTROL_DISALLOW'); d.volume_percent = intParam(q, 'volume_percent', NaN, 100); }
    else if (method === 'POST' && path === '/me/player/queue') { const u = q.get('uri') || ''; if (!/^spotify:track:/.test(u)) throw err(400, 'Invalid uri'); p.queue.push(u.split(':')[2]); }
    else throw err(404, 'Service not found');
    p.ts = Date.now();
    emitSdk();
    return noContent();
  }
  throw err(404, 'Service not found');
}

function search(url, q) {
  const raw = q.get('q') || '';
  if (!raw || raw.length > 250) throw err(400, 'No search query');
  const types = (q.get('type') || '').split(',').filter(Boolean);
  if (!types.length || types.some((t) => !['album', 'artist', 'playlist', 'track', 'show', 'episode', 'audiobook'].includes(t))) throw err(400, 'Bad search type field');
  const limit = intParam(q, 'limit', 5, 10, 1);
  const offset = intParam(q, 'offset', 0, 1000);
  if (offset + limit > 1000) throw err(400, 'Offset + limit exceeds 1000');
  const filters = {};
  const text = raw.replace(/(\w+):(?:"([^"]*)"|(\S+))/g, (_, k, a, b) => { filters[k.toLowerCase()] = (a ?? b).toLowerCase(); return ' '; }).trim().toLowerCase();
  const has = (s, t) => !t || s.toLowerCase().includes(t);
  const year = (y) => { if (!filters.year) return true; const [a, b = a] = filters.year.split('-').map(Number); return y >= a && y <= b; };
  const artistNames = (ids) => ids.map((i) => D.A.get(i).name).join(' ');
  const out = {};
  const page = (type, list, map) => { out[`${type}s`] = paging(url.toString(), list, offset, limit, map); };
  if (types.includes('artist')) {
    const list = D.artists.filter((a) => has(a.name, text) && has(a.name, filters.artist) && (!filters.genre || a.genres.includes(filters.genre)) && !filters.album && !filters.track);
    page('artist', list.map((a) => a.id), fullArtist);
  }
  if (types.includes('album')) {
    const list = D.albums.filter((al) => (has(al.name, text) || has(artistNames(al.artistIds), text)) && has(artistNames(al.artistIds), filters.artist) && has(al.name, filters.album) && year(al.year) && !filters.genre && !filters.track);
    page('album', list.map((a) => a.id), simpleAlbum);
  }
  if (types.includes('track')) {
    const list = D.tracks.filter((t) => {
      const al = D.AL.get(t.albumId);
      return (has(t.name, text) || has(artistNames(t.artistIds), text)) && has(artistNames(t.artistIds), filters.artist) && has(t.name, filters.track) && has(al.name, filters.album) && year(al.year)
        && (!filters.genre || t.artistIds.some((i) => D.A.get(i).genres.includes(filters.genre)));
    });
    page('track', list.map((t) => t.id), fullTrack);
  }
  if (types.includes('playlist')) {
    const list = D.playlists.filter((p) => has(p.name, text) && !filters.genre && !filters.artist && !filters.album && !filters.track);
    page('playlist', list.map((p) => p.id), (pid) => playlistObj(D.playlists.find((p) => p.id === pid), false));
  }
  for (const t of types) if (!out[`${t}s`]) out[`${t}s`] = paging(url.toString(), [], offset, limit, (x) => x);
  return out;
}

// ---------------- fetch entry point ----------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function respond({ status, body, headers = {} }) {
  const h = new Headers(headers);
  if (body !== undefined && body !== null) h.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(status === 204 || body == null ? null : JSON.stringify(body), { status, headers: h });
}

export async function mockFetch(input, opts = {}) {
  init();
  const url = new URL(typeof input === 'string' ? input : input.url);
  const method = (opts.method || 'GET').toUpperCase();
  const cfg = config();
  await sleep(cfg.fault === 'slow' ? 1500 : cfg.latency || 0);
  if (cfg.fault === 'offline') throw new TypeError('Failed to fetch');
  const entry = [method, url.pathname.replace(/^\/v1/, '') + url.search, 0];
  log.push(entry);
  if (log.length > 1000) log.splice(0, log.length - 1000);

  if (url.origin === 'https://accounts.spotify.com' && url.pathname === '/api/token' && method === 'POST') {
    const r = await tokenEndpoint(String(opts.body || ''));
    entry[2] = r.status;
    return respond(r);
  }
  if (!url.href.startsWith(API)) return respond(err(404, 'Unknown host in mock'));

  const result = await (async () => {
    const a = authState();
    const token = (new Headers(opts.headers).get('Authorization') || '').replace(/^Bearer /, '');
    if (!token || token !== a.at) return err(401, 'Invalid access token');
    if (Date.now() > a.atExp) return err(401, 'The access token expired');
    if (cfg.fault === '401') { setConfig({ fault: 'none' }); return err(401, 'The access token expired'); }
    if (cfg.fault === 'refresh-fail') return err(401, 'The access token expired');
    if (cfg.fault === '403-allowlist') return err(403, 'Check settings on https://developer.spotify.com/dashboard, the user may not be registered.');
    if (cfg.fault === '429-quota') return err(429, 'Too many requests', 'QUOTA_EXCEEDED', { 'Retry-After': '3600' });
    if (cfg.fault === '429-retry' && (cfg.retryLeft || 0) > 0) { setConfig({ retryLeft: cfg.retryLeft - 1, ...(cfg.retryLeft === 1 ? { fault: 'none' } : {}) }); return err(429, 'Too many requests', null, { 'Retry-After': '1' }); }
    if (cfg.fault === '500') return err(503, 'Service unavailable');
    const key = `${method} ${url.pathname.replace(/^\/v1/, '')}`;
    const need = NEEDS.find(([re]) => re.test(key));
    if (need && !a.scope?.split(' ').includes(need[1])) return err(403, 'Insufficient client scope');
    try { return await route(method, url, opts.body); } catch (e) { if (e && e.status) return e; throw e; }
  })();
  entry[2] = result.status;
  return respond(result);
}

/** Test hooks: take a Connect device away (e.g. the phone, as if its Spotify app is closed) or bring one back. */
export const removeDevice = (id) => { S.devices = S.devices.filter((d) => d.id !== id); };
export const addDevice = (d) => { if (!deviceById(d.id)) S.devices.push({ volume_percent: 70, supports_volume: false, ...d }); };
/** Test hook: choose a device in the Spotify app (makes it active, nothing playing yet). */
export const activateDevice = (id) => { P().deviceId = id; };
export const debugState = () => ({ player: { ...S.player, list: S.player.list.length }, saved: S.saved.length, liked: S.liked.length, followed: S.followed.length, playlists: [...S.playlists], devices: S.devices.map(devObj) });
export { colorArt };
