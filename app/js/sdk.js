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

const st = { player: null, deviceId: null, status: 'off', error: '' };
export const deviceId = () => st.deviceId;
export const status = () => st.status; // off | loading | ready | unavailable
export const errorText = () => st.error;
export const player = () => st.player;

export function eligibility() {
  if (isTouchOnly()) return 'Mobile browsers can’t play Spotify directly. Shelf works as a remote here.';
  if (!window.isSecureContext) return 'Playing in this browser needs HTTPS (or http://127.0.0.1).';
  if (!navigator.requestMediaKeySystemAccess) return 'This browser can’t play protected audio.';
  if (!prefs().useBrowserPlayer) return 'Turned off in Settings.';
  if (localStorage.getItem(LS.sdkBlocked)) return 'Playing in this browser needs Spotify Premium.';
  return '';
}

function fail(msg, block) {
  st.status = 'unavailable';
  st.error = msg;
  st.deviceId = null;
  if (block) localStorage.setItem(LS.sdkBlocked, block);
  try { st.player?.disconnect(); } catch { /* ignore */ }
  st.player = null;
  bus.emit('sdk:status', { status: st.status, error: msg });
}

export async function start() {
  if (st.player || st.status === 'loading') return;
  const why = eligibility();
  if (why) { st.status = 'unavailable'; st.error = why; bus.emit('sdk:status', { status: st.status, error: why }); return; }
  st.status = 'loading';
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
    p.addListener('initialization_error', ({ message }) => fail(`This browser can’t play Spotify (${message}).`));
    p.addListener('authentication_error', () => fail('Couldn’t sign the browser player in. Try signing out and in again.'));
    p.addListener('account_error', () => fail('Playing in this browser needs Spotify Premium. Shelf will control your other devices.', 'premium'));
    p.addListener('playback_error', ({ message }) => bus.emit('toast', { message: `Playback error in this browser: ${message}`, kind: 'error' }));
    const ok = await p.connect();
    if (!ok) fail('Couldn’t start the browser player.');
  } catch (e) {
    fail(e.message === 'timeout' ? 'The Spotify player took too long to load.' : 'Couldn’t load the Spotify player in this browser.');
  }
}

export function stop() {
  try { st.player?.disconnect(); } catch { /* ignore */ }
  st.player = null; st.deviceId = null; st.status = 'off';
  bus.emit('sdk:status', { status: 'off' });
}

/** Call from a user gesture before starting playback here (autoplay rules). */
export function activate() { try { st.player?.activateElement?.(); } catch { /* ignore */ } }
