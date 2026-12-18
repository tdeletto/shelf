// Output picker: Spotify Connect devices, transfer, volume. Polls only while open.
import { h, add, fill } from '../ui/dom.js';
import { openSheet } from '../ui/sheet.js';
import { toast, errorToast } from '../ui/toast.js';
import * as devices from '../devices.js';
import * as player from '../player.js';
import * as sdk from '../sdk.js';
import * as sp from '../spotify.js';

let open = null;

const TYPE_LABEL = { computer: 'Computer', smartphone: 'Phone', tablet: 'Tablet', speaker: 'Speaker', castaudio: 'Cast speaker or group', castvideo: 'Cast display', tv: 'TV', avr: 'Receiver', stb: 'Set-top box', audiodongle: 'Audio dongle', gameconsole: 'Game console', automobile: 'Car' };

/** pending: { run(deviceId), message } when a command is waiting for a device. */
export function openDevicePicker(pending) {
  if (open) { if (pending) open.pending = pending; open.paintNote(); return; }
  const note = h('p.picker-note');
  const listEl = h('ul.device-list', { 'aria-live': 'polite' });
  const refreshBtn = h('button.btn.btn-refresh', { type: 'button' }, 'Refresh');
  const sdkLine = h('p.note.sdk-status');
  const content = [note, listEl, h('div.actions', refreshBtn), sdkLine,
    h('details.device-help',
      h('summary', 'Don’t see your speaker?'),
      h('p', 'Google Home / Nest speakers, Cast groups and TVs appear here only while they’re awake and recently used with Spotify. Open the Spotify app on your phone, pick the speaker once from its devices list, then tap Refresh.'),
      h('p', 'Bluetooth headphones and speakers aren’t Spotify Connect devices: connect them to this phone or computer in your system settings, then choose this device.'),
      h('p', 'Playback control needs Spotify Premium.'))];
  const state = { pending, paintNote, stop: null };
  open = state;
  const sheet = openSheet({ title: 'Play on', className: 'sheet-devices', content, onClose: () => { state.stop?.(); open = null; } });

  function paintNote() {
    note.textContent = state.pending ? (state.pending.message || 'Choose where to play.') : 'Choose where Spotify plays.';
  }
  function paintSdk() {
    const s = sdk.status();
    sdkLine.textContent = s === 'ready' ? 'This browser is available as a player.' : s === 'loading' ? 'Starting the player in this browser…' : sdk.errorText() || '';
  }
  async function pick(d) {
    try {
      if (state.pending) { const p = state.pending; state.pending = null; await p.run(d.id); }
      else await player.transfer(d.id, true);
      toast(`Playing on ${d.name}`);
      sheet.close();
    } catch (e) {
      errorToast(e);
      refresh();
    }
  }
  function render(list) {
    paintSdk();
    if (!list.length) {
      fill(listEl, h('li.device-empty', h('p', 'No devices found.'), h('p.note', 'Open Spotify on a phone or computer, or wake a speaker from the Spotify app, then refresh.')));
      return;
    }
    fill(listEl, ...list.map((d) => {
      const vol = d.supportsVolume && d.isActive ? h('input.volume', {
        type: 'range', min: 0, max: 100, value: d.volume ?? 50, 'aria-label': `Volume for ${d.name}`,
        on: { change: (e) => sp.volume(Number(e.target.value), d.id).catch(errorToast) },
      }) : null;
      return h('li.device', { class: `device-type-${d.type.toLowerCase()}${d.isActive ? ' is-active' : ''}` },
        h('button.device-main', { type: 'button', disabled: d.isRestricted, 'aria-current': d.isActive ? 'true' : null, on: { click: () => pick(d) } },
          h('span.device-icon', { 'aria-hidden': 'true', dataset: { type: d.type.toLowerCase() } }),
          h('span.device-text',
            h('span.device-name', d.isThisBrowser ? 'This browser' : d.name),
            h('span.device-sub', [d.isActive ? 'Playing here' : TYPE_LABEL[d.type.toLowerCase()] || d.type, d.isRestricted ? 'Can’t be controlled remotely' : '', d.isPrivate ? 'Private session' : ''].filter(Boolean).join(' · ')))),
        vol);
    }));
  }
  function refresh() {
    state.stop?.();
    state.stop = devices.watch(render, (e) => fill(listEl, h('li.device-error', { role: 'alert' }, e.message)));
  }
  refreshBtn.addEventListener('click', refresh);
  paintNote();
  add(listEl, h('li.device-loading', 'Looking for devices…'));
  refresh();
}
