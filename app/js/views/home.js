import { h, add, fill } from '../ui/dom.js';
import { menuRow } from '../ui/rows.js';
import { setTitle } from '../router.js';
import { syncStatus } from '../ui/sync-status.js';
import * as library from '../library.js';
import * as bus from '../bus.js';

export default function home(el) {
  setTitle('');
  const nav = h('nav.menu', { 'aria-label': 'Main menu', 'data-nav': '' });
  const paint = () => {
    const c = library.counts();
    const n = (x) => (library.hasData() ? x.toLocaleString() : '');
    fill(nav, 
      menuRow('#/artists', 'Artists', n(c.artists)),
      menuRow('#/albums', 'Albums', n(c.albums)),
      menuRow('#/songs', 'Songs', n(c.songs)),
      menuRow('#/genres', 'Genres'),
      menuRow('#/playlists', 'Playlists', n(c.playlists)),
      menuRow('#/search', 'Search'),
      menuRow('#/now', 'Now Playing'),
      menuRow('#/settings', 'Settings'));
  };
  paint();
  const status = syncStatus();
  add(el, h('h1.view-title.visually-hidden', { tabindex: '-1' }, 'Shelf'), nav, status);
  const off = bus.on('library:changed', paint);
  return () => { off(); status.destroy(); };
}
