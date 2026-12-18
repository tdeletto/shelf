// Fetch wrapper for the Web API: token, 401 refresh-once, 429 (quota vs rate limit), 403/404/5xx
// messages, GET de-duplication, and in-memory + IndexedDB response caching.
import { API_BASE, LS } from './config.js';
import { transport } from './transport.js';
import * as auth from './auth.js';
import * as bus from './bus.js';
import * as db from './db.js';

export class ApiError extends Error {
  constructor(message, { status = 0, reason = null, code = 'ERROR', endpoint = '', retryAfter = null } = {}) {
    super(message);
    this.name = 'ApiError';
    Object.assign(this, { status, reason, code, endpoint, retryAfter });
  }
}

const inflight = new Map();
const mem = new Map(); // url -> { exp, data }
const MEM_MAX = 400;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Endpoint key used to block the affected endpoint after QUOTA_EXCEEDED. */
export const endpointKey = (method, path) =>
  `${method} ${path.split('?')[0].replace(/\/[A-Za-z0-9]{16,}(?=\/|$)/g, '/{id}')}`;

function buildUrl(path, query) {
  const url = new URL(path.startsWith('http') ? path : API_BASE + path);
  if (query) for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  return url.toString();
}

// ---- quota blocks (persisted so a reload doesn't hammer a used-up quota) ----
function quotaBlocks() {
  try { return JSON.parse(localStorage.getItem(LS.quota) || '{}'); } catch { return {}; }
}
function setQuotaBlocks(b) { localStorage.setItem(LS.quota, JSON.stringify(b)); }
export function quotaBlockedUntil(key) {
  const until = quotaBlocks()[key];
  return until && until > Date.now() ? until : 0;
}
export function anyQuotaBlock() {
  const now = Date.now();
  return Object.entries(quotaBlocks()).filter(([, u]) => u > now);
}
/** User-initiated "Try again": lift the blocks. Never called automatically. */
export function clearQuotaBlocks() { localStorage.removeItem(LS.quota); bus.emit('api:quota', { blocked: false }); }
const QUOTA_MSG = 'This feature is temporarily unavailable because the app reached its Spotify request quota. Please try again later.';

// ---- cache ----
function memGet(url) {
  const hit = mem.get(url);
  if (!hit) return undefined;
  if (hit.exp < Date.now()) { mem.delete(url); return undefined; }
  return hit.data;
}
function memSet(url, data, ttl) {
  if (mem.size >= MEM_MAX) mem.delete(mem.keys().next().value);
  mem.set(url, { exp: Date.now() + ttl, data });
}
async function idbGet(url) {
  try {
    const row = await db.get('cache', url);
    if (row && row.exp > Date.now()) return row.data;
  } catch { /* cache is best-effort */ }
  return undefined;
}
export function clearMemoryCache() { mem.clear(); }
export function invalidate(prefix) {
  const full = API_BASE + prefix;
  for (const k of mem.keys()) if (k.startsWith(full)) mem.delete(k);
}

/**
 * request(path, { method, query, body, ttl, persist })
 *  ttl: cache GET responses this long (ms) in memory; persist: also in IndexedDB.
 */
export async function request(path, opts = {}) {
  const { method = 'GET', query, body, ttl = 0, persist = false } = opts;
  const url = buildUrl(path, query);
  const key = endpointKey(method, path);
  const until = quotaBlockedUntil(key);
  if (until) throw new ApiError(QUOTA_MSG, { status: 429, reason: 'QUOTA_EXCEEDED', code: 'QUOTA', endpoint: key, retryAfter: Math.ceil((until - Date.now()) / 1000) });

  if (method !== 'GET') return send(url, method, body, key, path);

  if (ttl) {
    const hit = memGet(url);
    if (hit !== undefined) return hit;
    if (persist) {
      const stored = await idbGet(url);
      if (stored !== undefined) { memSet(url, stored, ttl); return stored; }
    }
  }
  if (inflight.has(url)) return inflight.get(url);
  const p = send(url, method, undefined, key, path)
    .then((data) => {
      if (ttl && data != null) {
        memSet(url, data, ttl);
        if (persist) db.put('cache', { url, exp: Date.now() + ttl, data }).catch(() => {});
      }
      return data;
    })
    .finally(() => inflight.delete(url));
  inflight.set(url, p);
  return p;
}

function readRetryAfter(res) {
  const s = Number(res.headers.get('Retry-After') ?? NaN);
  return Number.isFinite(s) && s >= 0 ? s : null;
}
async function readError(res) {
  const body = await res.json().catch(() => ({}));
  const e = body?.error;
  if (e && typeof e === 'object') return { message: e.message || '', reason: e.reason || null };
  return { message: typeof e === 'string' ? e : '', reason: null };
}

async function send(url, method, body, key, path) {
  let authRetried = false;
  let rateTries = 0;
  let errTries = 0;
  for (;;) {
    let token;
    try {
      token = await auth.getAccessToken();
    } catch (e) {
      throw new ApiError(e.message, { code: e.code === 'OFFLINE' ? 'OFFLINE' : 'AUTH_TEMP', endpoint: key });
    }
    if (!token) throw new ApiError('Please sign in to Spotify.', { status: 401, code: 'AUTH', endpoint: key });

    let res;
    try {
      res = await transport.fetch(url, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      if (method === 'GET' && errTries++ < 1) { await sleep(800); continue; }
      bus.emit('net:offline');
      throw new ApiError(navigator.onLine ? "Couldn't reach Spotify. Check your connection and try again." : "You're offline. Your library is still here; playback and search need a connection.", { code: 'OFFLINE', endpoint: key });
    }
    bus.emit('net:online');

    if (res.ok) {
      if (res.status === 204) return null;
      const text = await res.text();
      if (!text) return null;
      try { return JSON.parse(text); } catch { return null; }
    }

    const retryAfter = readRetryAfter(res);
    const err = await readError(res);

    if (res.status === 401) {
      if (!authRetried) {
        authRetried = true;
        const t = await auth.refresh().catch(() => null);
        if (t) continue;
      }
      auth.requireSignIn('expired');
      throw new ApiError('Your Spotify session has expired. Please sign in again.', { status: 401, code: 'AUTH', endpoint: key });
    }
    if (res.status === 429) {
      if (err.reason === 'QUOTA_EXCEEDED') {
        const b = quotaBlocks();
        b[key] = Date.now() + (retryAfter ?? 3600) * 1000;
        setQuotaBlocks(b);
        bus.emit('api:quota', { blocked: true, key, retryAfter });
        throw new ApiError(QUOTA_MSG, { status: 429, reason: err.reason, code: 'QUOTA', endpoint: key, retryAfter });
      }
      const wait = retryAfter ?? 1;
      if (rateTries++ < 3 && wait <= 30) { bus.emit('api:rate-limited', { seconds: wait }); await sleep(wait * 1000); continue; }
      throw new ApiError(`Spotify is limiting requests right now. Please try again in ${Math.max(1, Math.round(wait))} seconds.`, { status: 429, code: 'RATE', endpoint: key, retryAfter: wait });
    }
    if (res.status >= 500 && method === 'GET' && errTries++ < 2) { await sleep(500 * errTries * errTries); continue; }
    throw describe(res.status, err, path, key);
  }
}

/** Turn a documented error status into a clear, user-facing message. */
function describe(status, err, path, key) {
  const isPlayer = path.startsWith('/me/player');
  const o = { status, reason: err.reason, endpoint: key };
  if (status === 400) return new ApiError(`Spotify couldn't process that request${err.message ? ` (${err.message})` : ''}.`, { ...o, code: 'BAD_REQUEST' });
  if (status === 403) {
    if (/not be registered|not registered/i.test(err.message)) {
      return new ApiError("Your Spotify account isn't on this app's allowlist. The app owner must add your Spotify account email under User Management in the Spotify Developer Dashboard.", { ...o, code: 'NOT_ALLOWLISTED' });
    }
    const missing = auth.missingScopes();
    if (missing.length) return new ApiError('Shelf needs permissions your sign-in did not grant. Sign out and sign in again.', { ...o, code: 'SCOPE' });
    if (isPlayer) {
      if (err.reason === 'PREMIUM_REQUIRED') return new ApiError('Playback control needs Spotify Premium.', { ...o, code: 'PREMIUM' });
      if (err.reason === 'VOLUME_CONTROL_DISALLOW') return new ApiError("This device doesn't allow volume control from Shelf.", { ...o, code: 'RESTRICTED' });
      return new ApiError("Spotify refused that playback command. Playback control needs Spotify Premium, and some devices don't accept remote commands.", { ...o, code: 'PLAYER_FORBIDDEN' });
    }
    if (/^\/playlists\/[^/]+\/items/.test(path)) return new ApiError("Spotify only shares the songs of playlists you own or collaborate on. You can still play it or open it in Spotify.", { ...o, code: 'PLAYLIST_FORBIDDEN' });
    return new ApiError("Spotify refused this request. Likely causes: your account isn't on the app's allowlist (User Management), the app owner's account doesn't have Premium, or a permission is missing (sign out and in again).", { ...o, code: 'FORBIDDEN' });
  }
  if (status === 404) {
    if (isPlayer && (err.reason === 'NO_ACTIVE_DEVICE' || /active device/i.test(err.message))) {
      return new ApiError('No active Spotify device. Choose where to play.', { ...o, code: 'NO_DEVICE' });
    }
    if (isPlayer && /device/i.test(err.message)) return new ApiError("That device didn't respond. It may be asleep: wake it from a Spotify app, then refresh.", { ...o, code: 'DEVICE_GONE' });
    return new ApiError("That item isn't available on Spotify. It may have been removed or isn't available in your country.", { ...o, code: 'NOT_FOUND' });
  }
  if (status >= 500) return new ApiError(`Spotify is having trouble right now (${status}). Please try again in a moment.`, { ...o, code: 'SERVER' });
  return new ApiError(`Spotify returned an unexpected error (${status}).`, { ...o, code: 'ERROR' });
}
