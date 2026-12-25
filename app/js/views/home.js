// Home: Library card (Artists, Albums, Songs, Playlists, Genres) and Search / Now Playing card.
import { h, icon } from '../ui/dom.js';
import { screen, pullToRefresh } from '../ui/screen.js';
import { listbox } from '../ui/listbox.js';
import { menuDesc } from '../ui/rows.js';
import { ago } from '../ui/format.js';
import { errorToast } from '../ui/toast.js';
import { onPlayingChange, libraryPool, shuffleLibrary } from './common.js';
import { prefs } from '../config.js';
import * as library from '../library.js';
import * as genres from '../genres.js';
import * as player from '../player.js';
import * as bus from '../bus.js';

export default function home(ctx) {
  const { scroll } = screen(ctx, {
    title: '', wordmark: true,
    right: [h('a.iconbtn', { href: '#/settings', 'aria-label': 'Settings' }, icon('settings'))],
  });
  pullToRefresh(scroll);
  const n = (x) => (library.hasData() ? x.toLocaleString() : '');
  const libItems = () => {
    const c = library.counts();
    return [
      ['#/artists', 'Artists', n(c.artists)],
      [!ctx.desktop && prefs().albumView === 'covers' ? '#/covers' : '#/albums', 'Albums', n(c.albums)],
      ['#/songs', 'Songs', n(c.songs)],
      ['#/playlists', 'Playlists', n(c.playlists)],
      ['#/genres', 'Genres', genres.list().length.toLocaleString()],
    ];
  };
  const lib = listbox({ ctx, scroller: scroll, label: 'Library', items: libItems(), textOf: (x) => x[1], row: ([href, title, count]) => menuDesc(href, title, { count }) });
  const np = () => {
    const s = player.state();
    const it = s?.item;
    return it ? { sub: `${it.name} · ${it.artists.map((a) => a.name).join(', ')}`, playing: true } : { sub: 'Nothing playing', playing: false };
  };
  // Counted once per library change, not on every repaint.
  let pool = 0;
  const moreItems = () => { pool = libraryPool().length; return [['#/search', 'Search'], ...(pool ? [['shuffle', 'Shuffle my library']] : []), ['#/now', 'Now Playing']]; };
  const more = listbox({
    ctx, scroller: scroll, label: 'Search and Now Playing', textOf: (x) => x[1],
    items: moreItems(),
    row: ([href, title]) => (href === 'shuffle' ? menuDesc(null, title, { sub: `${pool.toLocaleString()} ${pool === 1 ? 'song' : 'songs'}, from liked songs and albums`, chevron: false, action: () => shuffleLibrary().catch(errorToast) }) : href === '#/now' ? menuDesc(href, title, np()) : menuDesc(href, title)),
  });
  const updated = h('p.updated', { role: 'status' });
  const paintUpdated = () => {
    if (library.syncing()) { updated.replaceChildren(library.progressText()); return; }
    updated.replaceChildren(`Library updated ${ago(library.meta()?.lastSync)} · `,
      h('button.link', { type: 'button', on: { click: () => library.sync().catch(errorToast) } }, 'Refresh'));
  };
  more.el.classList.add('more-card');
  scroll.append(lib.el, more.el, updated);
  lib.el.firstChild?.classList?.add('card');
  // two cards, 16px apart
  more.el.style.marginTop = '16px';
  paintUpdated();
  const offs = [
    bus.on('library:changed', () => { lib.setItems(libItems()); more.setItems(moreItems()); paintUpdated(); }),
    ...['library:sync-start', 'library:sync-end', 'library:progress'].map((t) => bus.on(t, paintUpdated)),
    onPlayingChange(() => more.refresh()),
  ];
  const tick = setInterval(paintUpdated, 60_000);
  return () => { offs.forEach((o) => o()); clearInterval(tick); lib.destroy(); more.destroy(); };
}
