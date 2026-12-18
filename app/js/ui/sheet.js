// Modal sheet built on <dialog> (focus trap + Esc for free).
import { h } from './dom.js';

export function openSheet({ title, content, onClose, className = '' }) {
  const body = h('div.sheet-body', content);
  const dlg = h('dialog.sheet', { class: className, 'aria-label': title },
    h('header.sheet-header',
      h('h2.sheet-title', title),
      h('button.sheet-close', { type: 'button', 'aria-label': 'Close', on: { click: () => dlg.close() } }, '×')),
    body);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // backdrop
  dlg.addEventListener('close', () => { dlg.remove(); onClose?.(); });
  document.body.append(dlg);
  dlg.showModal();
  return { el: dlg, body, close: () => dlg.open && dlg.close() };
}

/** A list of actions as a sheet: [{ label, fn, href, external }] */
export function actionSheet(title, actions) {
  const s = openSheet({
    title,
    className: 'sheet-actions',
    content: h('ul.action-list', actions.filter(Boolean).map((a) => h('li',
      a.href
        ? h('a.action', { href: a.href, ...(a.external ? { target: '_blank', rel: 'noopener' } : {}), on: { click: () => s.close() } }, a.label)
        : h('button.action', { type: 'button', on: { click: () => { s.close(); a.fn(); } } }, a.label)))),
  });
  return s;
}
