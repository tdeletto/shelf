// One toast at a time (a new one replaces the old). 4s, or 6s with an action. role=status.
import { h } from './dom.js';

let host;
let current = null;
let timer = 0;

function dismiss(el) {
  if (!el || !el.isConnected) return;
  el.classList.add('out');
  setTimeout(() => el.remove(), 160);
  if (current === el) current = null;
}

// The host is a manual popover so a toast shows above an open modal sheet (top layer).
function place() {
  const sheets = [...document.querySelectorAll('dialog.sheet[open]:not(.closing)')];
  const top = sheets.length ? sheets[sheets.length - 1].getBoundingClientRect().top : null;
  host.style.bottom = top != null && top > 0 ? `${Math.round(innerHeight - top + 12)}px` : '';
}
function raise() {
  place();
  if (!host.showPopover) return;
  if (!host.hasAttribute('popover')) host.setAttribute('popover', 'manual');
  try { if (host.matches(':popover-open')) host.hidePopover(); host.showPopover(); } catch { /* not supported */ }
}

export function toast(message, { action, timeout } = {}) {
  host ||= document.getElementById('toasts');
  if (!host) return null;
  clearTimeout(timer);
  if (current) current.remove();
  const el = h('div.toast', { role: 'status', dataset: { msg: message } },
    h('span', message),
    action && h('button.toast-act', { type: 'button', on: { click: () => { dismiss(el); action.fn(); } } }, action.label));
  host.append(el);
  current = el;
  raise();
  const ms = timeout ?? (action ? 6000 : 4000);
  if (ms) timer = setTimeout(() => dismiss(el), ms);
  return el;
}
export const errorToast = (e, action) => toast(e?.message || String(e), { action });
export const clearToast = () => dismiss(current);
