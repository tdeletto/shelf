// Toasts in an aria-live region.
import { h } from './dom.js';

let region;
export function toast(message, { kind = 'info', action, timeout = kind === 'error' ? 7000 : 4000 } = {}) {
  region ||= document.getElementById('toasts');
  if (!region) return;
  // Don't stack identical messages.
  for (const t of region.children) if (t.dataset.msg === message) t.remove();
  const el = h('div.toast', { class: `toast-${kind}`, role: kind === 'error' ? 'alert' : 'status', dataset: { msg: message } },
    h('span.toast-text', message),
    action && h('button.toast-action', { type: 'button', on: { click: () => { action.fn(); el.remove(); } } }, action.label),
    h('button.toast-close', { type: 'button', 'aria-label': 'Dismiss', on: { click: () => el.remove() } }, '×'));
  region.append(el);
  if (timeout) setTimeout(() => el.remove(), timeout);
  return el;
}
export const errorToast = (e, action) => toast(e?.message || String(e), { kind: 'error', action });
