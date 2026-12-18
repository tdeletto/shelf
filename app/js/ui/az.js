// A–Z fast index (§4.4): 28px strip, 44px hit area, A–Z then #. Empty letters are ink-3 and jump
// to the next letter with items. Drag shows a 72px bubble and vibrates on each new letter.
// aria-hidden: keyboard users have type-ahead.
import { h } from './dom.js';

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '#'];

export function azIndex(screenEl, scroll, list, { enabled = () => true } = {}) {
  const has = () => new Set(list.sections.map((s) => s.title));
  const rail = h('div.az', { 'aria-hidden': 'true' });
  const bubble = h('div.az-bubble', { 'aria-hidden': 'true' });
  let shown = [];
  let lastLetter = '';
  let hideTimer = 0;

  function paint() {
    const avail = rail.clientHeight || screenEl.clientHeight - 60;
    const all = LETTERS.length * 16 <= avail - 16;
    const present = has();
    shown = [];
    rail.replaceChildren();
    LETTERS.forEach((l, i) => {
      if (!all && i % 2 === 1 && l !== '#') { shown.push({ dot: true, letter: l }); rail.append(h('span', '•')); return; }
      shown.push({ letter: l });
      rail.append(h('span', { class: present.has(l) ? '' : 'dim' }, l));
    });
  }
  function target(letter) {
    const present = has();
    const i = LETTERS.indexOf(letter);
    for (let j = i; j < LETTERS.length; j++) if (present.has(LETTERS[j])) return LETTERS[j];
    for (let j = i - 1; j >= 0; j--) if (present.has(LETTERS[j])) return LETTERS[j];
    return null;
  }
  function at(clientY) {
    const spans = rail.children;
    if (!spans.length) return null;
    const first = spans[0].getBoundingClientRect();
    const idx = Math.max(0, Math.min(spans.length - 1, Math.floor((clientY - first.top) / 16)));
    return { letter: shown[idx].letter, y: spans[idx].getBoundingClientRect().top + 8 - screenEl.getBoundingClientRect().top };
  }
  function handle(e) {
    const hit = at(e.clientY);
    if (!hit) return;
    bubble.textContent = hit.letter;
    bubble.style.top = `${hit.y}px`;
    bubble.classList.add('on');
    if (hit.letter !== lastLetter) {
      lastLetter = hit.letter;
      navigator.vibrate?.(4);
      const t = target(hit.letter);
      if (t) list.scrollToSection(t);
    }
  }
  rail.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    clearTimeout(hideTimer);
    rail.setPointerCapture?.(e.pointerId);
    lastLetter = '';
    handle(e);
  });
  rail.addEventListener('pointermove', (e) => { if (rail.hasPointerCapture?.(e.pointerId)) handle(e); });
  const end = () => { hideTimer = setTimeout(() => bubble.classList.remove('on'), 300); };
  rail.addEventListener('pointerup', end);
  rail.addEventListener('pointercancel', end);

  screenEl.append(rail, bubble);
  const ro = new ResizeObserver(paint);
  ro.observe(rail);
  paint();
  const sync = () => {
    const on = enabled() && list.items.length > 30 && list.sections.length > 1 && !!list.sections[0].title;
    rail.hidden = !on; bubble.hidden = !on;
    scroll.classList.toggle('has-az', on);
    if (on) paint();
  };
  sync();
  return { sync, destroy: () => ro.disconnect() };
}
