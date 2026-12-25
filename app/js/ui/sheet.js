// Bottom sheet (phone/tablet, modal <dialog>) or popover (desktop, non-modal, above the bar).
// Focus goes to the heading on open and back to the opener on close. Esc closes. Swipe down
// (>25% of the height or a fast flick) dismisses a sheet.
import { h, icon } from './dom.js';

let seq = 0;
export const isDesktop = () => matchMedia('(min-width: 1024px)').matches;

/** Time the desktop popover was last closed by pressing an output pill (see outside()). */
export const lastPillClose = { at: -1e9 };

export function openSheet({ title, content, onClose, className = '', popover = false, headExtra = null }) {
  const id = `sheet-h-${++seq}`;
  const opener = document.activeElement;
  const asPopover = popover && isDesktop();
  const heading = h('h2', { id, tabindex: '-1' }, title);
  const body = h('div.sheet-body', content);
  const dlg = h('dialog', {
    class: `${asPopover ? 'popover' : 'sheet'} ${className}`,
    'aria-labelledby': id,
    ...(asPopover ? {} : { 'aria-modal': 'true' }),
  },
  h('div.grabber', { 'aria-hidden': 'true' }),
  h('div.sheet-head', heading, headExtra),
  body);

  let closed = false;
  let returnFocus = true;
  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', onKey, true);
    dlg.classList.add('closing');
    const done = () => { if (dlg.open) dlg.close(); dlg.remove(); onClose?.(); if (returnFocus && opener?.isConnected) opener.focus?.({ preventScroll: true }); };
    const dur = parseFloat(getComputedStyle(dlg).animationDuration) || 0;
    if (dur) setTimeout(done, dur * 1000); else done();
  }
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  // Esc closes the topmost sheet even when focus has left it (e.g. its content re-rendered).
  function onKey(e) {
    if (closed || e.key !== 'Escape' || e.defaultPrevented) return;
    const all = document.querySelectorAll('dialog.sheet[open]:not(.closing), dialog.popover[open]:not(.closing)');
    if (all[all.length - 1] !== dlg) return;
    e.preventDefault(); e.stopPropagation(); close();
  }
  document.addEventListener('keydown', onKey, true);
  // A scrim click closes, but only when the press began on the scrim too: lifting the finger after
  // the long-press that opened this menu also arrives as a click here, however long the hold was.
  let pressed = false;
  dlg.addEventListener('pointerdown', (e) => { pressed = e.target === dlg; });
  dlg.addEventListener('click', (e) => { if (e.target === dlg && pressed && !asPopover) close(); });
  // Desktop popover is non-modal: it closes when focus leaves it.
  let tabbing = false;
  if (asPopover) {
    dlg.addEventListener('keydown', (e) => { tabbing = e.key === 'Tab'; setTimeout(() => { tabbing = false; }); });
    dlg.addEventListener('focusout', (e) => {
      const to = e.relatedTarget;
      // Tab or Shift+Tab out (including back to the pill) closes it, without moving focus again.
      if (to) { if (!dlg.contains(to)) closeNoReturn(); return; }
      // Focus went nowhere: close only if Tab took it out (past the last control), not when the
      // content re-rendered under it.
      if (!tabbing) return;
      setTimeout(() => {
        if (closed || dlg.contains(document.activeElement)) return;
        const pill = opener?.closest?.('.pill-hit') || opener;
        close();
        if (document.activeElement === document.body && pill?.isConnected) pill.focus({ preventScroll: true });
      });
    });
  }
  function closeNoReturn() { returnFocus = false; close(); }
  function outside(e) {
    if (dlg.contains(e.target)) return;
    // A press on the pill closes the popover here; the pill's click then sees it was just closed
    // and doesn't reopen it, so the pill toggles.
    if (e.target.closest?.('.pill-hit')) lastPillClose.at = performance.now();
    closeNoReturn();
  }

  // Swipe down to dismiss (sheet only).
  if (!asPopover) {
    let y0 = null; let t0 = 0;
    dlg.addEventListener('touchstart', (e) => { if (dlg.scrollTop <= 0) { y0 = e.touches[0].clientY; t0 = performance.now(); } }, { passive: true });
    dlg.addEventListener('touchmove', (e) => {
      if (y0 == null) return;
      const dy = e.touches[0].clientY - y0;
      if (dy > 0) dlg.style.transform = `translateY(${dy}px)`;
    }, { passive: true });
    dlg.addEventListener('touchend', (e) => {
      if (y0 == null) return;
      const dy = e.changedTouches[0].clientY - y0;
      const v = dy / Math.max(1, performance.now() - t0);
      y0 = null;
      dlg.style.transform = '';
      if (dy > dlg.offsetHeight * 0.25 || (dy > 20 && v > 0.5)) close();
    });
  }

  document.body.append(dlg);
  if (asPopover) { dlg.show(); setTimeout(() => document.addEventListener('pointerdown', outside, true)); }
  else dlg.showModal();
  heading.focus({ preventScroll: true });
  return { el: dlg, body, heading, close, get open() { return !closed; } };
}

/** ⋯ menu as a sheet: [{ label, icon, fn, href, external }] */
export function actionSheet(title, actions) {
  const s = openSheet({
    title,
    className: 'menu-sheet',
    content: h('div.acts', actions.filter(Boolean).map((a) => (a.href
      ? h('a.act', { href: a.href, ...(a.external ? { target: '_blank', rel: 'noopener' } : {}), on: { click: () => s.close() } }, icon(a.icon || 'chevron-right'), h('span', a.label))
      : h('button.act', { type: 'button', on: { click: () => { s.close(); a.fn(); } } }, icon(a.icon || 'chevron-right'), h('span', a.label))))),
  });
  return s;
}
