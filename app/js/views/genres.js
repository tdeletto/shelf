import { h, add, fill } from '../ui/dom.js';
import { menuRow } from '../ui/rows.js';
import { header } from './common.js';
import * as genres from '../genres.js';

export default function genresView(el) {
  let editing = false;
  const listEl = h('div.static-list.genre-list', { 'data-nav': '' });
  const editBtn = h('button.btn.btn-edit', { type: 'button', 'aria-pressed': 'false', on: { click: () => { editing = !editing; paint(); } } }, 'Edit');
  header(el, 'Genres', editBtn);
  const input = h('input.input', { type: 'text', placeholder: 'Add a genre (e.g. Bossa nova)', 'aria-label': 'New genre name', maxlength: 60 });
  const form = h('form.genre-add', { on: { submit: (e) => { e.preventDefault(); genres.add(input.value); input.value = ''; paint(); input.focus(); } } },
    input, h('button.btn', { type: 'submit' }, 'Add'));
  const reset = h('button.btn.btn-reset', { type: 'button', on: { click: () => { if (confirm('Reset genres to the default list?')) { genres.reset(); paint(); } } } }, 'Reset to defaults');
  const note = h('p.note', 'Genre pages search the whole Spotify catalog for artists and songs tagged with that genre. Your list is stored on this device.');
  add(el, note, listEl, form, reset);

  function paint() {
    const list = genres.list();
    editBtn.textContent = editing ? 'Done' : 'Edit';
    editBtn.setAttribute('aria-pressed', String(editing));
    form.hidden = reset.hidden = !editing;
    fill(listEl, ...list.map((g, i) => editing
      ? h('div.row.genre-edit-row',
        h('span.row-title', g),
        h('button.btn-icon', { type: 'button', disabled: i === 0, 'aria-label': `Move ${g} up`, on: { click: () => { genres.move(g, -1); paint(); } } }, '↑'),
        h('button.btn-icon', { type: 'button', disabled: i === list.length - 1, 'aria-label': `Move ${g} down`, on: { click: () => { genres.move(g, 1); paint(); } } }, '↓'),
        h('button.btn-icon', { type: 'button', 'aria-label': `Remove ${g}`, on: { click: () => { genres.remove(g); paint(); } } }, '×'))
      : menuRow(`#/genre/${encodeURIComponent(g)}`, g)));
    if (!list.length) add(listEl, h('p.state.state-empty', 'No genres. Tap Edit to add some.'));
  }
  paint();
}
