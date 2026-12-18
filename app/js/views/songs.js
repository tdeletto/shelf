import { h } from '../ui/dom.js';
import { trackRow } from '../ui/rows.js';
import { errorToast } from '../ui/toast.js';
import { libraryList, hintOf, shuffled } from './common.js';
import { prefs, setPref } from '../config.js';
import * as library from '../library.js';
import * as player from '../player.js';

export default function songs(el) {
  let include = prefs().includeAlbumTracks;
  const items = () => library.songs(include);
  const play = (t) => {
    const list = view.list.items;
    const i = list.findIndex((x) => x.id === t.id);
    player.playUris(list.map((x) => x.uri), Math.max(0, i), { item: hintOf(t) }).catch(errorToast);
  };
  const toggle = h('input', { type: 'checkbox', checked: include, on: { change: () => {
    include = toggle.checked; setPref('includeAlbumTracks', include); view.list.setItems(items());
  } } });
  const shuffleBtn = h('button.btn.btn-shuffle', { type: 'button', on: { click: () => {
    const list = shuffled(view.list.items);
    if (list.length) player.playUris(list.map((x) => x.uri), 0, { item: hintOf(list[0]) }).catch(errorToast);
  } } }, 'Shuffle');
  const view = libraryList(el, {
    title: 'Songs',
    items,
    renderRow: (t) => trackRow(t, { onPlay: play }),
    letter: (t) => library.letterOf(t.name),
    emptyText: 'No liked songs yet.',
    toolbar: [shuffleBtn, h('label.toolbar-field', toggle, ' Include songs from saved albums')],
    className: 'vlist-songs',
  });
  return view.cleanup;
}
