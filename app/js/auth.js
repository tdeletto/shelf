// Authorization Code with PKCE. No client secret anywhere.
import { ACCOUNTS, LS, SS, SCOPES, SDK_SCOPES, redirectUri } from './config.js';
import { transport } from './transport.js';
import * as bus from './bus.js';

const MARGIN_MS = 60_000;
let navigateTo = (url) => location.assign(url); // mock mode swaps this for a fake consent page
let refreshTimer = 0;

export function setNavigator(fn) { navigateTo = fn; }
export const getClientId = () => localStorage.getItem(LS.clientId) || '';
export function setClientId(id) { localStorage.setItem(LS.clientId, id.trim()); }
export const isValidClientId = (id) => /^[0-9a-f]{32}$/i.test(id.trim());

function readTokens() {
  try { return JSON.parse(localStorage.getItem(LS.tokens) || 'null'); } catch { return null; }
}
function saveTokens(json, refreshToken, sessionId, scope) {
  const t = {
    accessToken: json.access_token,
    refreshToken,
    expiresAt: Date.now() + json.expires_in * 1000,
    scope: json.scope ?? scope ?? '',
    sessionId,
  };
  localStorage.setItem(LS.tokens, JSON.stringify(t));
  scheduleRefresh();
  return t;
}
export const isSignedIn = () => !!readTokens();
export function grantedScopes() { return (readTokens()?.scope || '').split(/\s+/).filter(Boolean); }
/** SDK scopes the stored token lacks (an older grant): the browser player can't sign in. */
export function missingSdkScopes() {
  const t = readTokens();
  if (!t) return [];
  const g = new Set(grantedScopes());
  return SDK_SCOPES.filter((s) => !g.has(s));
}
/** Scopes Shelf asks for that the stored token lacks (e.g. after an app update). */
export function missingScopes() {
  const t = readTokens();
  if (!t || !t.scope) return [];
  const g = new Set(grantedScopes());
  return SCOPES.filter((s) => !g.has(s));
}

export class AuthError extends Error {
  constructor(message, code) { super(message); this.name = 'AuthError'; this.code = code; }
}

function randomString(len) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  // Rejection sampling: bytes ≥ 248 (4 × 62) are discarded, so every character is equally likely.
  let out = '';
  while (out.length < len) {
    for (const b of crypto.getRandomValues(new Uint8Array(len * 2))) {
      if (b < 248) out += chars[b % 62];
      if (out.length === len) break;
    }
  }
  return out;
}
export async function sha256Base64Url(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function buildAuthorizeUrl() {
  const verifier = randomString(64);
  const state = randomString(16);
  sessionStorage.setItem(SS.verifier, verifier);
  sessionStorage.setItem(SS.state, state);
  const params = new URLSearchParams({
    client_id: getClientId(),
    response_type: 'code',
    redirect_uri: redirectUri(),
    state,
    code_challenge_method: 'S256',
    code_challenge: await sha256Base64Url(verifier),
    scope: SCOPES.join(' '),
  });
  return `${ACCOUNTS}/authorize?${params}`;
}

export async function signIn(returnHash = location.hash || '#/') {
  sessionStorage.setItem(SS.returnTo, returnHash);
  navigateTo(await buildAuthorizeUrl());
}

function postToken(body) {
  return transport.fetch(`${ACCOUNTS}/api/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });
}

/**
 * If the page was opened by Spotify's redirect (?code= or ?error=), finish sign-in and
 * strip the code from the URL. Returns { handled, error }.
 */
export async function handleRedirect() {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const error = params.get('error');
  if (!code && !error) return { handled: false };
  const state = params.get('state');
  const verifier = sessionStorage.getItem(SS.verifier);
  const expected = sessionStorage.getItem(SS.state);
  const returnTo = sessionStorage.getItem(SS.returnTo) || '#/';
  for (const k of Object.values(SS)) sessionStorage.removeItem(k);
  history.replaceState(null, '', redirectUri() + returnTo); // keep the code out of the URL/history

  if (error) {
    return { handled: true, code: error === 'access_denied' ? 'cancelled' : 'failed', error: error === 'access_denied' ? 'Sign-in was cancelled. Connect again when you’re ready.' : `Spotify sign-in didn’t finish (${error}). Try again.` };
  }
  if (!verifier || !expected || state !== expected) {
    return { handled: true, code: 'failed', error: 'Sign-in couldn’t be verified. Connect again from this tab.' };
  }
  let res;
  try {
    res = await postToken({ client_id: getClientId(), grant_type: 'authorization_code', code, redirect_uri: redirectUri(), code_verifier: verifier });
  } catch {
    return { handled: true, code: 'failed', error: 'Spotify didn’t respond while finishing sign-in. Check your connection, then try again.' };
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    if (body.error === 'invalid_client') return { handled: true, code: 'client', error: 'Spotify doesn’t recognise this Client ID.' };
    if (/redirect/i.test(body.error_description || '')) return { handled: true, code: 'redirect', error: 'Spotify didn’t accept the Redirect URI.' };
    return { handled: true, code: 'failed', error: `Sign-in didn’t finish (${body.error || res.status}). Try again.` };
  }
  const json = await res.json();
  saveTokens(json, json.refresh_token, randomString(16));
  bus.emit('auth:signed-in');
  return { handled: true };
}

async function withLock(fn) {
  if (navigator.locks?.request) return navigator.locks.request('shelf-token-refresh', fn);
  return fn();
}

/** Get a new access token. Returns null when the user must sign in again. */
export async function refresh() {
  const before = readTokens();
  return withLock(async () => {
    const t = readTokens();
    if (!t) return null;
    if (before && t.accessToken !== before.accessToken) return t.accessToken; // another tab/call refreshed
    let res;
    try {
      res = await postToken({ client_id: getClientId(), grant_type: 'refresh_token', refresh_token: t.refreshToken });
    } catch {
      throw new AuthError("Couldn't reach Spotify to renew your session.", 'OFFLINE');
    }
    const current = readTokens();
    if (current?.sessionId !== t.sessionId) return current?.accessToken ?? null; // signed out/in meanwhile
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      if (body.error === 'invalid_grant') { // expired or revoked: only a new sign-in helps
        dropTokens();
        bus.emit('auth:required', { reason: 'expired' });
        return null;
      }
      if (body.error === 'invalid_client') throw new AuthError('Spotify rejected the Client ID. Check it in Settings.', 'CONFIG');
      throw new AuthError(`Couldn't renew your Spotify session (${res.status}). Will try again.`, 'TEMPORARY');
    }
    const json = await res.json();
    return saveTokens(json, json.refresh_token ?? t.refreshToken, t.sessionId, t.scope).accessToken;
  });
}

/** A valid access token (refreshing shortly before expiry), or null if signed out. */
export async function getAccessToken() {
  const t = readTokens();
  if (!t) return null;
  if (Date.now() < t.expiresAt - MARGIN_MS) return t.accessToken;
  return refresh();
}

/** Refresh proactively ~5 minutes before expiry while the app is open. */
export function scheduleRefresh() {
  clearTimeout(refreshTimer);
  const t = readTokens();
  if (!t) return;
  const wait = Math.max(5_000, t.expiresAt - Date.now() - 5 * 60_000);
  refreshTimer = setTimeout(() => { refresh().catch(() => {}); }, wait);
}

function dropTokens() {
  clearTimeout(refreshTimer);
  localStorage.removeItem(LS.tokens);
}

/** Forget tokens (re-auth required). Library data is cleared separately on explicit sign-out. */
export function requireSignIn(reason) {
  dropTokens();
  bus.emit('auth:required', { reason });
}

export function signOut() {
  dropTokens();
  for (const k of Object.values(SS)) sessionStorage.removeItem(k);
  bus.emit('auth:signed-out');
}
