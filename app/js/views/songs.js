import { coversButton, libraryScreen, hintOf } from './common.js';
import { songDesc } from '../ui/rows.js';
import { errorToast } from '../ui/toast.js';
import * as library from '../library.js';
import * as player from '../player.js';

// Tap plays the song with the rest of the list as the queue (at most 100 URIs per request).
export default function songs(ctx) {
  const view = libraryScreen(ctx, {
    title: 'Songs',
    right: [coversButton('#/covers/songs', 'song')],
    filterKind: 'songs',
    items: () => library.songs(false),
    desc: (t, i) => songDesc(t, {
      play: () => {
        const list = view.list.items.slice(i, i + 100);
        player.playUris(list.map((x) => x.uri), 0, { item: hintOf(t) }).catch(errorToast);
      },
    }),
    letter: (t) => library.letterOf(t.name),
    empty: { icon: 'song', title: 'No liked songs yet', body: 'Songs you like on Spotify, or add here, show up in this list.' },
  });
  return view.cleanup;
}
