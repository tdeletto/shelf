// Output picker ("Play on"): bottom sheet on phone/tablet, popover above the pill on desktop.
// Spotify Connect devices plus "This browser" (desktop only, once the Web Playback SDK is ready).
// Polls only while open. Tapping a row transfers playback; the sheet stays open meanwhile.
import { h, icon } from '../ui/dom.js';
import { openSheet, lastPillClose } from '../ui/sheet.js';
import { errorToast, toast } from '../ui/toast.js';
import { emptyState } from '../ui/rows.js';
import { deviceIcon, setSwitching } from '../ui/pill.js';
import * as devices from '../devices.js';
import * as player from '../player.js';
import * as sp from '../spotify.js';
import * as router from '../router.js';

let open = null;

const isPhone = (d) => ['smartphone', 'tablet'].includes((d.type || '').toLowerCase());

// ---------- Phone launch: open the Spotify app, then play here on return ----------
// A phone shows up in Spotify Connect only while its Spotify app runs, and a web page can't start
// the app without a tap. So the tap opens spotify:, and when Shelf is visible again it waits for
// this phone to appear in the device list, then runs the command that was waiting for a device.
let launch = null;
const LAUNCH_TTL = 3 * 60 * 1000; // ignore a return long after the tap
const FIND_FOR = 15000;

function armLaunch(state) {
  launch = { pending: state.pending, before: new Set(state.list.map((d) => d.id)), at: Date.now(), state };
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden || !launch) return;
  const l = launch;
  launch = null;
  if (Date.now() - l.at > LAUNCH_TTL) return;
  finishLaunch(l);
});

async function finishLaunch(l) {
  const live = (s) => (open === l.state ? s : null);
  live(l.state)?.status?.('Looking for this phone…');
  const until = Date.now() + FIND_FOR;
  let phone = null;
  while (!phone && Date.now() < until) {
    try {
      const phones = (await devices.list()).filter((d) => isPhone(d) && !d.isRestricted);
      // Prefer the phone that appeared since the tap; else the only phone listed.
      phone = phones.find((d) => !l.before.has(d.id)) || (phones.length === 1 ? phones[0] : null);
    } catch { /* keep trying until the deadline */ }
    if (!phone) await new Promise((r) => setTimeout(r, 1000));
  }
  if (!phone) {
    const msg = 'Couldn’t find this phone. Keep Spotify open for a moment, then choose it here.';
    if (live(l.state)) l.state.status(msg); else toast(msg);
    return;
  }
  if (!l.pending) { // nothing waiting: the picker's own poll shows the phone
    live(l.state)?.status('');
    return;
  }
  setSwitching(true);
  try {
    try { await l.pending.run(phone.id); } catch (e) {
      if (e.code !== 'DEVICE_GONE' && e.code !== 'NO_DEVICE') throw e;
      await new Promise((r) => setTimeout(r, 1500)); // the app may still be registering
      await l.pending.run(phone.id);
    }
    if (live(l.state)) { l.state.pending = null; l.state.close?.(); }
    toast(`Playing on ${phone.name}`);
  } catch (e) {
    errorToast(e);
    if (live(l.state)) l.state.status('Choose this phone below to try again.');
  } finally {
    setSwitching(false);
  }
}

export function typeLine(d) {
  if (d.isThisBrowser) return 'Plays here, in Shelf';
  const t = (d.type || '').toLowerCase();
  const n = d.name || '';
  if (/group|everywhere|whole house|whole home/i.test(n)) return 'Speaker group';
  if (t === 'castaudio' || t === 'castvideo') return /nest|google|home/i.test(n) ? 'Google Nest speaker' : 'Cast device';
  if (t === 'speaker') return /nest|google/i.test(n) ? 'Google Nest speaker' : 'Speaker';
  if (t === 'computer') return 'Computer · Spotify app';
  if (t === 'smartphone') return 'Phone · Spotify app';
  if (t === 'tablet') return 'Tablet · Spotify app';
  if (t === 'tv') return 'TV';
  if (t === 'avr') return 'Receiver';
  if (t === 'automobile') return 'Car';
  if (t === 'gameconsole') return 'Game console';
  return d.type || 'Device';
}

/** pending: { run(deviceId), message } when a command is waiting for a device. */
export function openDevicePicker(pending) {
  if (open) { if (pending) { open.pending = pending; open.paintNote?.(); } else open.close?.(); return; } // pill toggles it closed
  if (!pending && performance.now() - lastPillClose.at < 500) return; // just closed by pressing the pill
  const desktop = router.isDesktop();
  const launchLink = h('a.link', { href: 'spotify:', rel: 'noopener' }, 'Open Spotify');
  const note = h('p.note', { hidden: true }, h('span.note-t', 'Phones and tablets play through the Spotify app. Open it once and this device appears here. '), launchLink);
  // Tapping the link leaves for the Spotify app; arm a resume so that coming back finishes the job (§phone launch).
  launchLink.addEventListener('click', () => armLaunch(state));
  const paintNote = () => {
    note.querySelector('.note-t').textContent = state.pending
      ? 'This phone isn’t listed yet. Shelf will open Spotify, then start playing here when you come back. '
      : 'Phones and tablets play through the Spotify app. Open it once and this device appears here. ';
    launchLink.textContent = state.pending ? 'Play on this phone' : 'Open Spotify';
  };
  const pendingNote = h('p.note', { hidden: !pending }, 'Choose where to play. Nothing is playing right now, so Shelf needs a device.');
  const listEl = h('div.devs', { role: 'group', 'aria-label': 'Devices' });
  const refreshBtn = h('button.iconbtn', { type: 'button', 'aria-label': 'Refresh devices' }, icon('refresh'));
  const hint = h('p.hint', icon('bluetooth'), h('span', 'Bluetooth? Connect it in your phone or computer settings, then pick that device here.'));
  const state = { pending, stop: null, busy: null, list: [] };
  open = state;
  const sheet = openSheet({
    title: 'Play on', popover: true, className: 'picker', headExtra: refreshBtn,
    content: [pendingNote, note, listEl, hint],
    onClose: () => { state.stop?.(); open = null; },
  });
  state.close = sheet.close;
  state.paintNote = paintNote;
  state.status = (msg) => { pendingNote.hidden = !msg; pendingNote.textContent = msg; };
  paintNote();

  async function pick(d, row) {
    if (state.busy) return;
    state.busy = d.id;
    row.classList.add('busy');
    row.setAttribute('aria-busy', 'true');
    setSwitching(true);
    try {
      const p = state.pending;
      const go = () => (p ? p.run(d.id) : player.transfer(d.id, true));
      try { await go(); } catch (e) {
        // A sleeping Connect device often refuses the first command, then wakes: retry once.
        if (e.code !== 'DEVICE_GONE') throw e;
        await new Promise((r) => setTimeout(r, 1200));
        await go();
      }
      if (p) { state.pending = null; pendingNote.hidden = true; }
      // The tick in the open sheet already shows it; announce instead of covering a row with a toast.
      const live = document.getElementById('live');
      if (live) live.textContent = `Playing on ${d.isThisBrowser ? 'this browser' : d.name}`;
    } catch (e) {
      errorToast(e);
    } finally {
      state.busy = null;
      setSwitching(false);
      refresh(false);
    }
  }

  function skeletonRows() {
    return [0, 1, 2].map((i) => {
      const l1 = h('span.sk.l1'); l1.style.width = `${50 - i * 8}%`;
      const l2 = h('span.sk.l2'); l2.style.width = `${30 + i * 5}%`;
      return h('div.sk-dev.skel', { 'aria-hidden': 'true' }, h('span.sk.tile'), h('div.txt', l1, l2));
    });
  }

  function render(list) {
    // "This browser" exists on desktop only; never offer it on phones.
    list = list.filter((d) => desktop || !d.isThisBrowser);
    state.list = list;
    note.hidden = desktop || list.some(isPhone);
    paintNote();
    if (!list.length) {
      listEl.replaceChildren(emptyState({ icon: 'speaker', title: 'No devices found', body: 'Open Spotify on a phone or computer on this network, or wake your speaker, then refresh.', action: { label: 'Refresh', fn: () => refresh(true) } }));
      return;
    }
    const rows = [];
    for (const d of list) {
      const name = d.isThisBrowser ? 'This browser' : d.name;
      const row = h('button.dev', {
        type: 'button', 'aria-current': d.isActive ? 'true' : null, disabled: d.isRestricted, dataset: { id: d.id },
        class: `${d.isActive ? 'active ' : ''}${state.busy === d.id ? 'busy' : ''}`,
      },
      h('span.tile', icon(deviceIcon(d))),
      h('div.txt', h('div.t', name), h('div.s', h('span.vh', ', '), d.isRestricted ? `${typeLine(d)} · can’t be controlled from Shelf` : typeLine(d), d.isActive ? h('span.vh', ', playing here') : null)),
      d.isActive ? h('span.tick', icon('check')) : null);
      row.addEventListener('click', () => pick(d, row));
      rows.push(row);
      if (d.isActive && d.supportsVolume) {
        const input = h('input.range', { type: 'range', min: 0, max: 100, value: d.volume ?? 50, 'aria-label': `${name} volume`, 'aria-valuetext': `Volume ${d.volume ?? 50}` });
        const n = h('span.vol-n', String(d.volume ?? 50));
        const setP = () => input.style.setProperty('--p', `${input.value}%`);
        setP();
        let last = 0; let t = 0;
        const send = () => { last = Date.now(); sp.volume(Number(input.value), d.id).catch(errorToast); };
        input.addEventListener('input', () => {
          setP(); n.textContent = input.value; input.setAttribute('aria-valuetext', `Volume ${input.value}`);
          clearTimeout(t); const wait = 200 - (Date.now() - last); if (wait <= 0) send(); else t = setTimeout(send, wait);
        });
        input.addEventListener('change', () => { clearTimeout(t); send(); });
        rows.push(h('div.dev-vol', icon('volume-low'), input, n));
      }
    }
    if (listEl.contains(document.activeElement) && document.activeElement.matches('input')) return; // don't rebuild under a dragging slider
    const focusedId = listEl.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    listEl.replaceChildren(...rows);
    if (focusedId) listEl.querySelector(`.dev[data-id="${CSS.escape(focusedId)}"]`)?.focus({ preventScroll: true });
  }
  function refresh(spin) {
    state.stop?.();
    if (spin) {
      refreshBtn.classList.remove('spin'); void refreshBtn.offsetWidth; refreshBtn.classList.add('spin');
      listEl.replaceChildren(...skeletonRows());
    }
    state.stop = devices.watch(render, (e) => listEl.replaceChildren(h('p.note', { role: 'alert' }, e.message)));
  }
  refreshBtn.addEventListener('click', () => refresh(true));
  listEl.replaceChildren(...skeletonRows());
  refresh(false);
  return sheet;
}
