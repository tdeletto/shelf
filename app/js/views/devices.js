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

// ---------- Spotify launch: open the Spotify app, then finish the job on return ----------
// Spotify's device list only has devices registered with the account. A phone registers while its
// Spotify app runs; an idle Cast speaker registers once it is picked in the Spotify app (which finds
// it on the local network; a web page can't). So a tap opens spotify:, and when Shelf is back in
// front it waits for that device, then runs the command that was waiting for one.
let launch = null;
const LAUNCH_TTL = 3 * 60 * 1000; // ignore a return long after the tap
const FIND_FOR = 15000;
const COPY = {
  phone: { looking: 'Looking for this phone…', none: 'Couldn’t find this phone. Keep Spotify open for a moment, then choose it here.', retry: 'Choose this phone below to try again.' },
  speaker: { looking: 'Looking for your speaker…', none: 'Couldn’t find a new speaker. Choose it in Spotify, then come back here.', retry: 'Choose the speaker below to try again.' },
};

function armLaunch(state, kind) {
  launch = {
    kind, pending: state.pending, state, at: Date.now(), commands: player.commandCount(),
    before: new Set(state.list.map((d) => d.id)),
    activeBefore: state.list.find((d) => d.isActive)?.id,
  };
}

const FIND = {
  // The phone that appeared since the tap; else the only phone listed.
  phone(list, l) {
    const phones = list.filter(isPhone);
    return phones.find((d) => !l.before.has(d.id)) || (phones.length === 1 ? phones[0] : null);
  },
  // The device made active in Spotify; else the only speaker that appeared since the tap. Opening
  // Spotify can briefly make the phone itself active, so a phone counts only after a few seconds.
  speaker(list, l, waited) {
    const active = list.find((d) => d.isActive && d.id !== l.activeBefore && (!isPhone(d) || waited > 4000));
    const fresh = list.filter((d) => !l.before.has(d.id) && !isPhone(d) && !d.isThisBrowser && (d.type || '').toLowerCase() !== 'computer');
    return active || (fresh.length === 1 ? fresh[0] : null);
  },
};

// A desktop window may only lose focus, not become hidden, when Spotify opens.
function onReturn() {
  if (document.hidden || !launch) return;
  const l = launch;
  launch = null;
  if (Date.now() - l.at > LAUNCH_TTL) return;
  if (l.again && open !== l.state) return;
  finishLaunch(l);
}
document.addEventListener('visibilitychange', onReturn);
window.addEventListener('focus', onReturn);

async function finishLaunch(l) {
  const copy = COPY[l.kind];
  const wasOpen = open === l.state;
  const isOpen = () => open === l.state;
  if (wasOpen) l.state.refresh();
  if (!l.pending) return; // nothing waiting: the refreshed list is all that's needed
  // Another choice was made meanwhile: a row picked, a newer command, another picker, or the sheet dismissed.
  const superseded = () => l.state.busy || l.state.pending !== l.pending || player.commandCount() !== l.commands
    || (open && !isOpen()) || (wasOpen && !isOpen());
  if (superseded()) return;
  if (isOpen()) l.state.status(copy.looking);
  const from = Date.now();
  let target = null;
  while (Date.now() - from < FIND_FOR) {
    try {
      target = FIND[l.kind]((await devices.list()).filter((d) => !d.isRestricted), l, Date.now() - from);
    } catch { /* keep trying until the deadline */ }
    if (superseded()) return;
    if (target) break;
    await new Promise((r) => setTimeout(r, 1000));
    if (superseded()) return;
  }
  if (!target) {
    if (isOpen()) {
      l.state.status(copy.none);
      if (!launch) launch = { ...l, again: true }; // going back to Spotify and returning tries again
    } else toast(copy.none);
    return;
  }
  setSwitching(true);
  try {
    try { await l.pending.run(target.id); } catch (e) {
      if (e.code !== 'DEVICE_GONE' && e.code !== 'NO_DEVICE') throw e;
      await new Promise((r) => setTimeout(r, 1500)); // the app may still be registering
      await l.pending.run(target.id);
    }
    l.state.pending = null;
    if (isOpen()) l.state.close();
    toast(`Playing on ${target.name}`);
  } catch (e) {
    errorToast(e);
    if (isOpen()) l.state.status(copy.retry);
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
  launchLink.addEventListener('click', () => armLaunch(state, 'phone'));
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
  // Always offered: idle Cast speakers are missing from Spotify's list until picked in its app.
  const speakerLink = h('a.link', { href: 'spotify:', rel: 'noopener' }, 'Find more speakers');
  speakerLink.addEventListener('click', () => armLaunch(state, 'speaker'));
  const speakerHint = h('p.hint', icon('speaker'), h('span', 'Speaker missing? Choose it in Spotify, then come back here. ', speakerLink));
  const state = { pending, stop: null, busy: null, list: [] };
  open = state;
  const sheet = openSheet({
    title: 'Play on', popover: true, className: 'picker', headExtra: refreshBtn,
    content: [pendingNote, note, listEl, speakerHint, hint],
    onClose: () => { state.stop?.(); open = null; },
  });
  state.close = sheet.close;
  state.paintNote = paintNote;
  state.refresh = () => refresh(false);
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
