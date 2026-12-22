// Player state + commands. Polls GET /me/player only while visible (5s playing, 30s paused,
// 60s idle, stopped when hidden); uses SDK events instead when this browser is the active device.
import * as sp from './spotify.js';
import * as sdk from './sdk.js';
import * as bus from './bus.js';
import { ApiError } from './api.js';
import { DEVICE_NAME } from './config.js';
import { pickImages } from './library.js';

const st = { state: null, timer: 0, running: false, quota: false, sdkActive: false, inited: false };
const idOf = (uri) => (uri || '').split(':')[2] || '';

export const state = () => st.state;
export const sdkActive = () => st.sdkActive;
export function position(s = st.state) {
  if (!s) return 0;
  const p = s.progress + (s.isPlaying ? Date.now() - s.at : 0);
  return Math.max(0, s.item?.dur ? Math.min(s.item.dur, p) : p);
}

function normItem(t) {
  if (!t) return null;
  return {
    id: t.id || idOf(t.uri), uri: t.uri, name: t.name, dur: t.duration_ms || 0,
    artists: (t.artists || []).map((a) => ({ id: a.id || idOf(a.uri), name: a.name })),
    album: t.album ? { id: t.album.id || idOf(t.album.uri), name: t.album.name, ...pickImages(t.album.images) } : null,
  };
}
export function normDevice(d) {
  return {
    id: d.id, name: d.name, type: d.type || 'Unknown', volume: d.volume_percent ?? null,
    supportsVolume: d.supports_volume !== false && d.volume_percent != null,
    isActive: !!d.is_active, isRestricted: !!d.is_restricted, isPrivate: !!d.is_private_session,
    isThisBrowser: !!d.id && d.id === sdk.deviceId(),
  };
}
function normApi(raw) {
  if (!raw) return null;
  return {
    isPlaying: !!raw.is_playing, progress: raw.progress_ms || 0, at: Date.now(),
    item: normItem(raw.item), type: raw.currently_playing_type || 'track',
    device: raw.device ? normDevice(raw.device) : null,
    shuffle: !!raw.shuffle_state, repeat: raw.repeat_state || 'off',
    contextUri: raw.context?.uri || '', disallows: raw.actions?.disallows || {}, source: 'api',
  };
}
function normSdk(s) {
  return {
    isPlaying: !s.paused, progress: s.position || 0, at: Date.now(),
    item: normItem(s.track_window?.current_track), type: 'track',
    device: { id: sdk.deviceId(), name: DEVICE_NAME, type: 'Computer', volume: st.state?.device?.volume ?? 80, supportsVolume: true, isActive: true, isThisBrowser: true },
    shuffle: !!s.shuffle, repeat: ['off', 'context', 'track'][s.repeat_mode] || 'off',
    contextUri: s.context?.uri || '', disallows: s.disallows || {}, source: 'sdk',
  };
}

function set(s) {
  st.state = s;
  bus.emit('player:state', s);
  mediaSession();
  schedule();
}

export async function refresh() {
  if (st.quota) return;
  clearTimeout(st.timer);
  try {
    const raw = await sp.playerState();
    if (!st.sdkActive) set(normApi(raw));
  } catch (e) {
    if (e.code === 'QUOTA') st.quota = true;
    if (e.code !== 'AUTH') bus.emit('player:error', e);
  }
  schedule();
}

function schedule() {
  clearTimeout(st.timer);
  if (!st.running || document.hidden || st.sdkActive || st.quota) return;
  const s = st.state;
  let delay = !s ? 60_000 : s.isPlaying ? 5_000 : 30_000;
  if (s?.isPlaying && s.item?.dur) {
    const left = s.item.dur - position(s);
    if (left > 0 && left + 800 < delay) delay = left + 800; // catch the track change
  }
  st.timer = setTimeout(refresh, delay);
}

function reconcile(ms = 700) {
  if (st.sdkActive) return; // SDK events will report the new state
  clearTimeout(st.timer);
  st.timer = setTimeout(refresh, ms);
}

let commands = 0;
/** Counts the player commands issued, so a delayed one can tell that a newer one replaced it. */
export const commandCount = () => commands;

/**
 * Run a player command. apiCall(deviceId?) talks to the Web API; sdkCall(player) is used when
 * this browser is the active device. optimistic(prev) returns fields to show immediately.
 * On "no active device" the output picker opens and the command is retried on the chosen device.
 */
async function run(apiCall, { optimistic, sdkCall } = {}) {
  commands++;
  // Offline: playback controls are disabled (38%); keyboard shortcuts land here too.
  if (document.documentElement.classList.contains('offline')) throw new ApiError('You’re offline. Playback needs a connection.', { code: 'OFFLINE' });
  const prev = st.state;
  if (optimistic && prev) set({ ...prev, progress: position(prev), at: Date.now(), ...optimistic(prev) });
  try {
    if (st.sdkActive && sdkCall && sdk.player()) await sdkCall(sdk.player());
    else await apiCall();
    reconcile();
  } catch (e) {
    if (optimistic && prev) set(prev);
    if (e.code === 'NO_DEVICE' || e.code === 'DEVICE_GONE') {
      bus.emit('player:need-device', {
        message: e.message,
        run: async (deviceId) => {
          if (deviceId && deviceId === sdk.deviceId()) sdk.activate();
          await apiCall(deviceId);
          reconcile(900);
        },
      });
      return;
    }
    throw e;
  }
}

const hintState = (item) => (prev) => ({ isPlaying: true, progress: 0, ...(item ? { item } : {}), ...(prev ? {} : {}) });

export function playContext(contextUri, { offsetUri, position: pos, item } = {}) {
  sdk.activate();
  const body = { context_uri: contextUri };
  if (offsetUri) body.offset = { uri: offsetUri };
  else if (pos != null) body.offset = { position: pos };
  return run((d) => sp.play(body, d), { optimistic: hintState(item) });
}
/** Play a list of track URIs starting at index (max 100 sent). */
export function playUris(uris, index = 0, { item } = {}) {
  sdk.activate();
  const slice = uris.slice(index, index + 100);
  return run((d) => sp.play({ uris: slice }, d), { optimistic: hintState(item) });
}
export function resume() {
  sdk.activate();
  return run((d) => sp.play(undefined, d), { optimistic: () => ({ isPlaying: true }), sdkCall: (p) => p.resume() });
}
export function pause() {
  return run((d) => sp.pause(d), { optimistic: () => ({ isPlaying: false }), sdkCall: (p) => p.pause() });
}
export const toggle = () => (st.state?.isPlaying ? pause() : resume());
export const next = () => run((d) => sp.next(d), { sdkCall: (p) => p.nextTrack() });
export const previous = () => run((d) => sp.previous(d), { sdkCall: (p) => p.previousTrack() });
export const seek = (ms) => run((d) => sp.seek(ms, d), { optimistic: () => ({ progress: ms }), sdkCall: (p) => p.seek(Math.round(ms)) });
export const setShuffle = (on) => run((d) => sp.shuffle(on, d), { optimistic: () => ({ shuffle: on }) });
export function cycleRepeat() {
  const order = ['off', 'context', 'track'];
  const nextMode = order[(order.indexOf(st.state?.repeat || 'off') + 1) % 3];
  return run((d) => sp.repeat(nextMode, d), { optimistic: () => ({ repeat: nextMode }) });
}
export function setVolume(pct) {
  return run((d) => sp.volume(pct, d), {
    optimistic: (p) => ({ device: p.device ? { ...p.device, volume: pct } : p.device }),
    sdkCall: (pl) => pl.setVolume(pct / 100),
  });
}
export const addToQueue = (uri) => run((d) => sp.addToQueue(uri, d));
export const queue = () => sp.queue();

export async function transfer(deviceId, play = true) {
  if (deviceId === sdk.deviceId()) sdk.activate();
  await sp.transfer(deviceId, play);
  reconcile(1000);
}

// ---------- Media Session (when audio plays in this browser) ----------
function mediaSession() {
  if (!('mediaSession' in navigator)) return;
  const s = st.state;
  const ms = navigator.mediaSession;
  if (!st.sdkActive || !s?.item) { ms.metadata = null; ms.playbackState = 'none'; return; }
  const it = s.item;
  ms.metadata = new MediaMetadata({
    title: it.name,
    artist: it.artists.map((a) => a.name).join(', '),
    album: it.album?.name || '',
    artwork: it.album ? [
      { src: it.album.imgS, sizes: '64x64' }, { src: it.album.img, sizes: '300x300' }, { src: it.album.imgL, sizes: '640x640' },
    ].filter((a) => a.src) : [],
  });
  ms.playbackState = s.isPlaying ? 'playing' : 'paused';
  try { if (it.dur) ms.setPositionState({ duration: it.dur / 1000, position: Math.min(it.dur, position(s)) / 1000, playbackRate: 1 }); } catch { /* ignore */ }
}
function initMediaSession() {
  if (!('mediaSession' in navigator)) return;
  const h = (fn) => () => fn().catch((e) => bus.emit('toast', { message: e.message, kind: 'error' }));
  const ms = navigator.mediaSession;
  ms.setActionHandler('play', h(resume));
  ms.setActionHandler('pause', h(pause));
  ms.setActionHandler('previoustrack', h(previous));
  ms.setActionHandler('nexttrack', h(next));
  try { ms.setActionHandler('seekto', (d) => seek(d.seekTime * 1000).catch(() => {})); } catch { /* unsupported */ }
}

export function start() {
  st.running = true;
  if (!st.inited) {
    st.inited = true;
    document.addEventListener('visibilitychange', () => { if (!document.hidden && st.running) refresh(); else clearTimeout(st.timer); });
    bus.on('sdk:state', (s) => {
      if (s) { st.sdkActive = true; set(normSdk(s)); }
      else if (st.sdkActive) { st.sdkActive = false; refresh(); }
    });
    bus.on('api:quota', ({ blocked }) => { if (!blocked) { st.quota = false; refresh(); } });
    initMediaSession();
  }
  refresh();
}
export function stop() {
  st.running = false;
  clearTimeout(st.timer);
  st.state = null;
  st.sdkActive = false;
  bus.emit('player:state', null);
}
