import { libraryScreen } from './common.js';
import { albumDesc } from '../ui/rows.js';
import * as library from '../library.js';

export default function albums(ctx) {
  return libraryScreen(ctx, {
    title: 'Albums',
    items: () => library.albums('title'),
    desc: (a) => albumDesc(a),
    letter: (a) => library.letterOf(a.name),
    className: 'art-list',
    empty: { icon: 'album', title: 'No saved albums', body: 'Albums you save show up here. Find one with Search and tap Add.' },
  }).cleanup;
}
