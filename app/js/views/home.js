// Home: Library card (Artists, Albums, Songs, Playlists, Genres) and Search / Now Playing card.
import { h, icon } from '../ui/dom.js';
import { screen, pullToRefresh } from '../ui/screen.js';
import { listbox } from '../ui/listbox.js';
import { menuDesc } from '../ui/rows.js';
import { ago } from '../ui/format.js';
import { pickGenre } from '../ui/genrepicker.js';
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
  // On a phone each list opens the way it was last used: as a list or as covers.
  const to = (list, one) => (!ctx.desktop && prefs()[`${one}View`] === 'covers' ? (list === 'albums' ? '#/covers' : `#/covers/${list}`) : `#/${list}`);
  const libItems = () => {
    const c = library.counts();
    return [
      [to('artists', 'artist'), 'Artists', n(c.artists)],
      [to('albums', 'album'), 'Albums', n(c.albums)],
      [to('songs', 'song'), 'Songs', n(c.songs)],
      [to('playlists', 'playlist'), 'Playlists', n(c.playlists)],
      [to('genres', 'genre'), 'Genres', genres.list().length.toLocaleString()],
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
  const moreItems = () => { pool = libraryPool().length; return [['#/search', 'Search'], ...(pool ? [['shuffle', 'Shuffle my library'], ['shuffle-genre', 'Shuffle a genre']] : []), ['#/now', 'Now Playing']]; };
  const more = listbox({
    ctx, scroller: scroll, label: 'Search, shuffle and Now Playing', textOf: (x) => x[1],
    items: moreItems(),
    row: ([href, title]) => (href === 'shuffle' ? menuDesc(null, title, { sub: `${pool.toLocaleString()} ${pool === 1 ? 'song' : 'songs'}, from liked songs and albums`, chevron: false, action: () => shuffleLibrary().catch(errorToast) }) : href === 'shuffle-genre' ? menuDesc(null, title, { chevron: false, sub: 'From your library', action: () => pickGenre({ kind: 'songs', items: libraryPool(), all: false, title: 'Shuffle a genre', onPick: (g) => shuffleLibrary(g).catch(errorToast) }) }) : href === '#/now' ? menuDesc(href, title, np()) : menuDesc(href, title)),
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
