// "All songs" by an artist in your library. Tap plays from that song on.
import { h } from '../ui/dom.js';
import { screen } from '../ui/screen.js';
import { listbox } from '../ui/listbox.js';
import { songDesc, attribution } from '../ui/rows.js';
import { errorToast } from '../ui/toast.js';
import { hintOf, onPlayingChange } from './common.js';
import * as library from '../library.js';
import * as player from '../player.js';
import * as bus from '../bus.js';

export default function artistSongs(ctx) {
  const { id } = ctx.params;
  const name = library.getArtist(id)?.name || 'Artist';
  const { scroll } = screen(ctx, { title: 'All songs', backLabel: true });
  if (ctx.desktop && ctx.slot === 'pane') scroll.classList.add('d-liner');
  const items = () => library.artistLibrary(id).songs;
  const list = listbox({
    ctx, scroller: scroll, label: `Songs by ${name}`, items: items(),
    row: (t, i) => songDesc(t, {
      sub: library.getAlbum(t.albumId)?.name || '',
      play: () => player.playUris(list.items.slice(i, i + 100).map((x) => x.uri), 0, { item: hintOf(t) }).catch(errorToast),
    }),
  });
  scroll.append(
    ctx.desktop && ctx.slot === 'pane' ? h('div.page-head', h('h1.l-title', { tabindex: '-1' }, 'All songs'), h('p.l-meta', name)) : h('h1.vh', `All songs by ${name}`),
    h('div.sect.first', name), list.el, attribution(`spotify:artist:${id}`));
  const offs = [bus.on('library:changed', () => list.setItems(items())), onPlayingChange(() => list.refresh())];
  return () => { offs.forEach((o) => o()); list.destroy(); };
}
