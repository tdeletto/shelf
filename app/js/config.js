// App-wide constants and small persisted settings.
export const API_BASE = 'https://api.spotify.com/v1';
export const ACCOUNTS = 'https://accounts.spotify.com';
export const SDK_URL = 'https://sdk.scdn.co/spotify-player.js';
export const DEVICE_NAME = 'Shelf (this browser)';

// Only the scopes Shelf uses (see README "Scopes").
export const SCOPES = [
  'user-library-read',          // saved albums + liked songs, library/contains
  'user-library-modify',        // save/remove albums and songs (/me/library)
  'user-follow-read',           // followed artists (/me/following)
  'user-follow-modify',         // save/remove artists (/me/library with artist URIs)
  'playlist-modify-public',     // add/remove playlists (/me/library with playlist URIs)
  'playlist-read-private',      // your playlists and their items
  'playlist-read-collaborative',// include collaborative playlists in /me/playlists
  'user-read-playback-state',   // player state, devices, queue
  'user-modify-playback-state', // play, pause, skip, seek, volume, transfer, queue
  'streaming',                  // Web Playback SDK ("this browser")
  // The Web Playback SDK rejects a token without these two ("Invalid token scopes"). Shelf never
  // reads, shows or stores the email or profile details; Personal-tier profiles don't include them.
  'user-read-email',
  'user-read-private',
];
/** Added later, and only needed to add/remove playlists: asked for on first use, never required. */
export const PLAYLIST_SCOPE = 'playlist-modify-public';
/** Scopes the Web Playback SDK needs on the token. */
export const SDK_SCOPES = ['streaming', 'user-read-email', 'user-read-private'];

export const LS = {
  clientId: 'shelf.clientId',
  tokens: 'shelf.tokens',
  mock: 'shelf.mock',
  prefs: 'shelf.prefs',
  genres: 'shelf.genres',
  quota: 'shelf.quota',
  sdkBlocked: 'shelf.sdkBlocked',
};
export const SS = { verifier: 'shelf.pkce.verifier', state: 'shelf.pkce.state', returnTo: 'shelf.pkce.return' };

/** Redirect URI = the directory the app is served from, e.g. https://user.github.io/shelf/ */
export function redirectUri() {
  const u = new URL('./', location.href);
  return u.origin + u.pathname;
}

export function isMock() { return localStorage.getItem(LS.mock) === '1'; }

const PREF_DEFAULTS = { shortcuts: true, includeAlbumTracks: false, albumSort: 'title', albumView: 'list', useBrowserPlayer: true };
/** Character-key shortcuts (Shift+letters, /, ?) on? Settings › Keyboard (WCAG 2.1.4). */
export const shortcutsOn = () => prefs().shortcuts !== false;
export function prefs() {
  try { return { ...PREF_DEFAULTS, ...JSON.parse(localStorage.getItem(LS.prefs) || '{}') }; }
  catch { return { ...PREF_DEFAULTS }; }
}
export function setPref(key, value) {
  localStorage.setItem(LS.prefs, JSON.stringify({ ...prefs(), [key]: value }));
}

export const isTouchOnly = () =>
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
  (navigator.maxTouchPoints > 1 && !matchMedia('(pointer: fine)').matches);
