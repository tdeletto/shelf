import { h } from '../ui/dom.js';
import { albumRow } from '../ui/rows.js';
import { libraryList } from './common.js';
import { prefs, setPref } from '../config.js';
import * as library from '../library.js';

const SORTS = { title: 'Title', artist: 'Artist', year: 'Year', recent: 'Recently added' };

export default function albums(el) {
  let sort = prefs().albumSort in SORTS ? prefs().albumSort : 'title';
  const letter = (a) => (sort === 'title' ? library.letterOf(a.name) : sort === 'artist' ? library.letterOf(a.artists[0]?.name || '') : null);
  const select = h('select.sort-select', { 'aria-label': 'Sort albums by', on: { change: () => {
    sort = select.value; setPref('albumSort', sort); view.list.setItems(library.albums(sort));
  } } }, Object.entries(SORTS).map(([v, l]) => h('option', { value: v, selected: v === sort }, l)));
  const view = libraryList(el, {
    title: 'Albums',
    items: () => library.albums(sort),
    renderRow: (a) => albumRow(a),
    letter: (a) => letter(a) || library.letterOf(a.name),
    emptyText: 'No saved albums yet. Find albums with Search and save them.',
    toolbar: h('label.toolbar-field', 'Sort by ', select),
    className: 'vlist-albums',
  });
  return view.cleanup;
}
