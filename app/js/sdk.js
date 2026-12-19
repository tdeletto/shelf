// Spotify Web Playback SDK: "Shelf (this browser)" on desktop. Optional; never fatal.
import { SDK_URL, DEVICE_NAME, LS, prefs, isTouchOnly } from './config.js';
import * as auth from './auth.js';
import * as bus from './bus.js';

let loader = () => new Promise((resolve, reject) => {
  window.onSpotifyWebPlaybackSDKReady = resolve;
  const s = document.createElement('script');
  s.src = SDK_URL;
  s.async = true;
  s.onerror = () => reject(new Error('SDK failed to load'));
  document.head.append(s);
});
export function setLoader(fn) { loader = fn; }

const st = { player: null, deviceId: null, status: 'off', error: '', reconnect: false };
export const deviceId = () => st.deviceId;
export const status = () => st.status; // off | loading | ready | unavailable
export const errorText = () => st.error;
/** True when reconnecting Spotify (a fresh grant) is the fix. */
export const needsReconnect = () => st.reconnect;
export const player = () => st.player;

export function eligibility() {
  if (isTouchOnly()) return 'Mobile browsers can’t play Spotify directly. Shelf works as a remote here.';
  if (!window.isSecureContext) return 'Playing in this browser needs HTTPS (or http://127.0.0.1).';
  if (!navigator.requestMediaKeySystemAccess) return 'This browser can’t play protected audio.';
  if (!prefs().useBrowserPlayer) return 'Turned off in Settings.';
  if (localStorage.getItem(LS.sdkBlocked)) return 'Playing in this browser needs Spotify Premium.';
  return '';
}

const RECONNECT_HELP = 'Reconnect Spotify, and check that Web Playback SDK is ticked under APIs used in your Spotify app’s settings.';
const withMsg = (text, message) => (message ? `${text} (${message})` : text);

function fail(msg, block, reconnect = false) {
  st.status = 'unavailable';
  st.error = msg;
  st.reconnect = reconnect;
  st.deviceId = null;
  if (block) localStorage.setItem(LS.sdkBlocked, block);
  try { st.player?.disconnect(); } catch { /* ignore */ }
  st.player = null;
  bus.emit('sdk:status', { status: st.status, error: msg });
}

export async function start() {
  if (st.player || st.status === 'loading') return;
  const why = eligibility();
  // An older grant lacks the SDK's scopes: don't start it (it would fail to sign in); ask to reconnect.
  if (!why && auth.missingSdkScopes().length) {
    st.status = 'unavailable'; st.reconnect = true;
    st.error = 'Shelf needs one more permission to play in this browser. Reconnect Spotify to grant it.';
    bus.emit('sdk:status', { status: st.status, error: st.error, reconnect: true });
    return;
  }
  if (why) { st.status = 'unavailable'; st.error = why; bus.emit('sdk:status', { status: st.status, error: why }); return; }
  st.status = 'loading'; st.reconnect = false;
  bus.emit('sdk:status', { status: st.status });
  try {
    await Promise.race([loader(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 15000))]);
    const p = new window.Spotify.Player({
      name: DEVICE_NAME,
      volume: 0.8,
      getOAuthToken: (cb) => { auth.getAccessToken().then((t) => t && cb(t)).catch(() => {}); },
    });
    st.player = p;
    p.addListener('ready', ({ device_id }) => {
      st.deviceId = device_id; st.status = 'ready'; st.error = '';
      bus.emit('sdk:status', { status: 'ready', deviceId: device_id });
    });
    p.addListener('not_ready', () => { st.status = 'loading'; bus.emit('sdk:status', { status: 'loading' }); });
    p.addListener('player_state_changed', (state) => bus.emit('sdk:state', state));
    // Pass the SDK's own message through: it names the cause (e.g. "Invalid token scopes").
    const warn = (ev, message) => console.warn(`Spotify Web Playback SDK ${ev}: ${message || '(no message)'}`);
    p.addListener('initialization_error', ({ message } = {}) => { warn('initialization_error', message); fail(`${withMsg('This browser can’t play Spotify', message)}.`); });
    p.addListener('authentication_error', ({ message } = {}) => { warn('authentication_error', message); fail(`${withMsg('Couldn’t sign the browser player in', message)}. ${RECONNECT_HELP}`, null, true); });
    p.addListener('account_error', ({ message } = {}) => { warn('account_error', message); fail(`${withMsg('Playing in this browser needs Spotify Premium', message)}. Shelf will control your other devices.`, 'premium'); });
    p.addListener('playback_error', ({ message } = {}) => { warn('playback_error', message); bus.emit('toast', { message: `Playback error in this browser${message ? `: ${message}` : ''}.`, kind: 'error' }); });
    const ok = await p.connect();
    if (!ok) fail('Couldn’t start the browser player.');
  } catch (e) {
    fail(e.message === 'timeout' ? 'The Spotify player took too long to load.' : 'Couldn’t load the Spotify player in this browser.');
  }
}

export function stop() {
  try { st.player?.disconnect(); } catch { /* ignore */ }
  st.player = null; st.deviceId = null; st.status = 'off'; st.reconnect = false;
  bus.emit('sdk:status', { status: 'off' });
}

/** Call from a user gesture before starting playback here (autoplay rules). */
export function activate() { try { st.player?.activateElement?.(); } catch { /* ignore */ } }
