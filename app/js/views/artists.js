import { artistRow } from '../ui/rows.js';
import { libraryList } from './common.js';
import * as library from '../library.js';

export default function artists(el) {
  return libraryList(el, {
    title: 'Artists',
    items: () => library.artists(),
    renderRow: (a) => artistRow(a),
    letter: (a) => library.letterOf(a.name),
    emptyText: 'No artists yet. Follow artists, save albums or like songs in Spotify or via Search.',
    className: 'vlist-artists',
  }).cleanup;
}
