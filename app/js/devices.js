// Spotify Connect devices.
import * as sp from './spotify.js';
import * as sdk from './sdk.js';
import { normDevice } from './player.js';

const ORDER = { true: 0, false: 1 };
export async function list() {
  const res = await sp.devices();
  const items = (res?.devices || []).map(normDevice);
  // The browser player can take a moment to show up in the API list.
  if (sdk.deviceId() && !items.some((d) => d.id === sdk.deviceId())) {
    items.push({ id: sdk.deviceId(), name: 'Shelf (this browser)', type: 'Computer', volume: null, supportsVolume: false, isActive: false, isRestricted: false, isPrivate: false, isThisBrowser: true });
  }
  return items.sort((a, b) => ORDER[a.isActive] - ORDER[b.isActive] || (b.isThisBrowser - a.isThisBrowser) || a.name.localeCompare(b.name));
}

/** Poll the device list while the picker is open. Returns a stop function. */
export function watch(onList, onError, everyMs = 5000) {
  let stopped = false;
  let timer = 0;
  const tick = async () => {
    // Skip the request while hidden, but keep the timer so the list catches up on return.
    if (!document.hidden) {
      try { const l = await list(); if (!stopped) onList(l); }
      catch (e) { if (!stopped) onError(e); }
    }
    if (!stopped) timer = setTimeout(tick, everyMs);
  };
  tick();
  return () => { stopped = true; clearTimeout(timer); };
}
