// Albums: saved albums with a sort menu (Title, Artist, Year, Recently added; stored locally).
// The covers button switches to the carousel (covers.js), which shares the sort order.
// Section headers follow the sort; the A–Z index shows only for Title and Artist.
import { h, icon } from '../ui/dom.js';
import { libraryScreen } from './common.js';
import { albumDesc } from '../ui/rows.js';
import { openSheet } from '../ui/sheet.js';
import * as library from '../library.js';
import * as bus from '../bus.js';
import { setPref } from '../config.js';

const KEY = 'shelf.albumSort';
const SORTS = [['title', 'Title'], ['artist', 'Artist'], ['year', 'Year, newest first'], ['recent', 'Recently added']];
export const getSort = () => (SORTS.some(([k]) => k === localStorage.getItem(KEY)) ? localStorage.getItem(KEY) : 'title');

export function sectionOf(sort, a) {
  if (sort === 'artist') return library.letterOf(a.artists[0]?.name || '');
  if (sort === 'year') return a.year ? `${Math.floor(a.year / 10) * 10}s` : 'Unknown year';
  if (sort === 'recent') {
    if (!a.added) return 'Earlier';
    const d = new Date(a.added); const now = new Date();
    if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) return 'This month';
    if (d.getFullYear() === now.getFullYear()) return 'Earlier this year';
    return String(d.getFullYear());
  }
  return library.letterOf(a.name);
}

/** The sort button with its menu. A new choice is stored and announced as albums:sort. */
export function sortButton() {
  const label = () => `Sort albums: ${SORTS.find(([k]) => k === getSort())[1]}`;
  const btn = h('button.iconbtn.sort-btn', { type: 'button', 'aria-label': label(), 'aria-haspopup': 'dialog', on: { click: () => openMenu() } }, icon('sort'));
  function openMenu() {
    const group = h('div.sort-opts', { role: 'radiogroup', 'aria-label': 'Sort albums by' });
    const sheet = openSheet({ title: 'Sort albums', popover: true, className: 'sort-sheet', content: group });
    const now = getSort();
    for (const [k, l] of SORTS) {
      group.append(h('button.act', { type: 'button', role: 'radio', 'aria-checked': String(k === now), on: { click: () => {
        sheet.close();
        if (k === now) return;
        localStorage.setItem(KEY, k); btn.setAttribute('aria-label', label());
        bus.emit('albums:sort', k);
      } } }, h('span', l), k === now ? icon('check', 'tick') : null));
    }
  }
  return btn;
}

export default function albums(ctx) {
  let sort = getSort();
  const coversBtn = h('a.iconbtn.covers-view', { href: '#/covers', 'aria-label': 'Browse covers', on: { click: () => setPref('albumView', 'covers') } }, icon('covers'));
  const scr = libraryScreen(ctx, {
    title: 'Albums',
    items: () => library.albums(sort),
    desc: (a) => albumDesc(a),
    letter: (a) => sectionOf(sort, a),
    textOf: (a) => a.name,
    azEnabled: () => sort === 'title' || sort === 'artist',
    right: [coversBtn, sortButton()],
    className: 'art-list',
    empty: { icon: 'album', title: 'No saved albums', body: 'Albums you save show up here. Find one with Search and tap Add.' },
  });
  const off = bus.on('albums:sort', (k) => { sort = k; scr.rebuild(); });
  return () => { off(); scr.cleanup(); };
}
