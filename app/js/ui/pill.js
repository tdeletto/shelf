// Output pill: "This browser" (outline), remote device (accent tint), "Choose output", "Switching…".
import { h, icon } from './dom.js';
import * as player from '../player.js';
import * as bus from '../bus.js';

export function deviceIcon(d) {
  if (!d) return 'speaker';
  if (d.isThisBrowser) return 'browser';
  const t = (d.type || '').toLowerCase();
  if (t === 'computer') return 'computer';
  if (t === 'smartphone' || t === 'tablet') return 'phone';
  if (t === 'tv' || t === 'castvideo' || t === 'stb') return 'tv';
  if (/group|everywhere|whole home|all speakers/i.test(d.name || '')) return 'speaker-group';
  return 'speaker';
}

let switching = false;
export function setSwitching(on) { switching = on; bus.emit('output:switching', on); }

export function outputPill({ compact = false } = {}) {
  const ic = h('span');
  const name = h('span.pill-name');
  const pill = h('span.pill', { class: compact ? 'compact' : '' }, ic, name);
  const el = h('button.pill-hit', { type: 'button', on: { click: (e) => { e.stopPropagation(); import('../views/devices.js').then((m) => m.openDevicePicker()); } } }, pill);
  function paint() {
    const d = player.state()?.device;
    const offline = document.documentElement.classList.contains('offline');
    el.disabled = offline;
    const label = offline ? 'Offline' : switching ? 'Switching…' : !d ? 'Choose output' : d.isThisBrowser ? 'This browser' : d.name;
    pill.classList.toggle('remote', !!d && !d.isThisBrowser);
    ic.replaceChildren(icon(deviceIcon(d)));
    name.textContent = label;
    el.setAttribute('aria-label', offline ? 'Output unavailable offline' : d ? `Output: ${d.isThisBrowser ? 'This browser' : d.name}. Change` : 'Choose output');
  }
  paint();
  const offs = [bus.on('player:state', paint), bus.on('output:switching', paint), bus.on('net:changed', paint)];
  return { el, destroy: () => offs.forEach((o) => o()) };
}
