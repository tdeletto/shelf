// Genres: a list you keep (stored on this device). Edit mode: remove, drag or Alt+↑/↓ to reorder,
// "+ Add genre". Each genre browses the whole catalogue (search filter genre:"name").
import { h, icon } from '../ui/dom.js';
import { screen } from '../ui/screen.js';
import { listbox, rowEl } from '../ui/listbox.js';
import { emptyState, centered } from '../ui/rows.js';
import { coversButton } from './common.js';
import * as genres from '../genres.js';
import { toast } from '../ui/toast.js';

export default function genresView(ctx) {
  let editing = false;
  let adding = false;
  const editBtn = h('button.textbtn', { type: 'button', on: { click: () => { editing = !editing; adding = false; paint(); } } }, 'Edit');
  const coversBtn = coversButton('#/covers/genres', 'genre');
  const { scroll } = screen(ctx, { title: 'Genres', right: [coversBtn, editBtn] });
  let list = null;

  function paint() {
    list?.destroy(); list = null;
    const items = genres.list();
    editBtn.textContent = editing ? 'Done' : 'Edit';
    editBtn.hidden = !items.length && !editing;
    coversBtn.hidden = editing || !items.length;
    scroll.classList.remove('center');
    if (!items.length && !editing) {
      centered(scroll, emptyState({ icon: 'genre', title: 'No genres', body: 'Add a genre to browse it across Spotify.', action: { label: 'Add genre', solid: true, fn: () => { editing = true; adding = true; paint(); } } }));
      return;
    }
    if (!editing) {
      list = listbox({
        ctx, scroller: scroll, label: 'Genres', items, textOf: (g) => g,
        row: (g) => ({ href: `#/genre/${encodeURIComponent(g)}`, render: () => rowEl({ title: g }) }),
      });
      scroll.replaceChildren(list.el);
      return;
    }
    scroll.replaceChildren(editCard(items));
  }

  function editCard(items) {
    const card = h('div.card', { role: 'list', 'aria-label': 'Edit genres' });
    items.forEach((g, i) => {
      const handle = h('span.iconbtn.handle', { 'aria-hidden': 'true' }, icon('drag'));
      const row = h('div.row.edit-row', { role: 'listitem', tabindex: '0', 'aria-label': `${g}. Alt+Up or Alt+Down to move.`, dataset: { i } },
        h('button.iconbtn.rm', { type: 'button', 'aria-label': `Remove ${g}`, on: { click: () => {
          const at = genres.list().indexOf(g);
          genres.remove(g); paint();
          // Keep keyboard focus in place: next row's Remove, else the previous one, else Add genre.
          const rms = scroll.querySelectorAll('.edit-row .rm');
          (rms[at] || rms[at - 1] || scroll.querySelector('.add-row button, .empty .btn'))?.focus();
          toast(`Removed ${g}`, { action: { label: 'Undo', fn: () => {
            genres.add(g); genres.moveTo(g, at); paint();
            scroll.querySelectorAll('.edit-row .rm')[at]?.focus();
          } } });
        } } }, icon('remove-circle')),
        h('div.txt', h('div.t', g)),
        handle);
      row.addEventListener('keydown', (e) => {
        if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
          e.preventDefault(); e.stopPropagation();
          genres.move(g, e.key === 'ArrowUp' ? -1 : 1);
          paint();
          scroll.querySelector(`.edit-row[data-i="${Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowUp' ? -1 : 1)))}"]`)?.focus();
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault(); e.stopPropagation();
          (e.key === 'ArrowDown' ? row.nextElementSibling : row.previousElementSibling)?.focus();
        }
      });
      dragReorder(handle, row, card, g);
      card.append(row);
    });
    if (adding) {
      const input = h('input', { type: 'text', placeholder: 'Genre name, e.g. shoegaze', 'aria-label': 'New genre', maxlength: 60, enterkeyhint: 'done' });
      const commit = () => { if (input.value.trim()) genres.add(input.value); adding = false; paint(); };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } if (e.key === 'Escape') { e.stopPropagation(); adding = false; paint(); } });
      input.addEventListener('blur', () => setTimeout(() => { if (adding && input.isConnected) commit(); }, 100));
      card.append(h('div.row.input-row', icon('plus', 'lead'), input));
      requestAnimationFrame(() => input.focus());
    } else {
      card.append(h('div.row.add-row', { role: 'listitem' },
        h('button.iconbtn', { type: 'button', 'aria-label': 'Add genre', on: { click: () => { adding = true; paint(); } } }, icon('plus')),
        h('div.txt', { on: { click: () => { adding = true; paint(); } } }, h('div.t', 'Add genre'))));
    }
    return card;
  }

  function dragReorder(handle, row, card, name) {
    let startY = 0; let h0 = 0; let from = 0;
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      startY = e.clientY; h0 = row.offsetHeight; from = Number(row.dataset.i);
      row.classList.add('dragging');
    });
    handle.addEventListener('pointermove', (e) => { if (handle.hasPointerCapture(e.pointerId)) row.style.transform = `translateY(${e.clientY - startY}px)`; });
    const end = (e) => {
      if (!row.classList.contains('dragging')) return;
      row.classList.remove('dragging');
      row.style.transform = '';
      const to = from + Math.round((e.clientY - startY) / h0);
      if (to !== from) { genres.moveTo(name, to); paint(); }
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  paint();
  return () => list?.destroy();
}
