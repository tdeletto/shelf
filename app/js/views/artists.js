import { coversButton, libraryScreen } from './common.js';
import { artistDesc } from '../ui/rows.js';
import * as library from '../library.js';

export default function artists(ctx) {
  return libraryScreen(ctx, {
    title: 'Artists',
    right: [coversButton('#/covers/artists', 'artist')],
    filterKind: 'artists',
    items: () => library.artists(),
    desc: (a) => artistDesc(a),
    letter: (a) => library.letterOf(a.name),
    empty: { icon: 'artist', title: 'No artists yet', body: 'Artists you follow on Spotify, or add here, show up in this list.' },
  }).cleanup;
}
