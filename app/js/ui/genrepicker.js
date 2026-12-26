// The "Genre" control above lists and covers, and the sheet it opens. Also used by "Shuffle a genre".
import { h, icon } from './dom.js';
import { openSheet } from './sheet.js';
import * as filter from '../genrefilter.js';
import * as ag from '../artistgenres.js';
import * as library from '../library.js';
import * as bus from '../bus.js';

const NOUN = { albums: 'albums', songs: 'songs', artists: 'artists', playlists: 'playlists' };

/** Sheet of genres. onPick('' = all genres). items: what to count (default: the whole list). */
export async function pickGenre({ kind, items, current = '', all = true, title = 'Genre', onPick }) {
  const status = h('p.note.gp-note', { role: 'status' }, 'Loading genres…');
  const group = h('div.gp-list', { role: all ? 'radiogroup' : 'group', 'aria-label': title });
  let open = true;
  const sheet = openSheet({ title, className: 'genre-sheet', content: [status, group], onClose: () => { open = false; } });
  const row = (name, label, count) => h('button.act', all
    ? { type: 'button', role: 'radio', 'aria-checked': String(name === current), on: { click: () => { sheet.close(); onPick(name); } } }
    : { type: 'button', on: { click: () => { sheet.close(); onPick(name); } } },
  h('span', label), count != null ? h('span.gp-n', count.toLocaleString()) : null, all && name === current ? icon('check', 'tick') : null);
  try {
    await ag.load();
    if (kind === 'playlists' && !filter.playlistsReady()) {
      await filter.loadPlaylists((done, total) => { status.textContent = `Reading your playlists, ${done + 1} of ${total}. This is only needed when they change.`; });
    }
  } catch (e) { if (open) status.textContent = e.message; return; }
  if (!open) return;
  const o = filter.options(kind, items);
  const hidden = kind === 'playlists' ? filter.playlistsHidden() : 0;
  status.textContent = !o.kept.length && !o.more.length ? kind === 'playlists' ? 'No genre in your list makes up a quarter of any playlist.' : 'Shelf doesn’t know the genres of any of these yet.'
    : kind === 'playlists' ? `Playlists where at least a quarter of the songs match.${hidden ? ` Spotify doesn’t share the songs of ${hidden === 1 ? '1 playlist' : `${hidden} playlists`}, so ${hidden === 1 ? 'it is' : 'they are'} left out.` : ''}`
      : `Genres come from MusicBrainz and Wikidata, by artist. They cover ${Math.round(o.known * 100)}% of your ${NOUN[kind]}.`;
  if (all) group.append(row('', 'All genres'));
  o.kept.forEach(([n, c]) => group.append(row(n, n, c)));
  if (o.more.length) { group.append(h('h3.gp-h', 'More styles')); o.more.forEach(([n, c]) => group.append(row(n, n, c))); }
}

/** "Genre: All" chip; shows the genre and a clear button when a filter is on. */
export function genreChip(kind) {
  const name = h('span');
  const btn = h('button.chip', { type: 'button', 'aria-haspopup': 'dialog', on: { click: () => pickGenre({ kind, current: filter.get(kind), onPick: (g) => filter.set(kind, g) }) } }, icon('genre'), name);
  const clear = h('button.iconbtn.chip-x', { type: 'button', 'aria-label': 'Show all genres', on: { click: () => { filter.set(kind, ''); btn.focus(); } } }, icon('close'));
  const el = h('div.chips', btn, clear);
  const paint = () => {
    const g = filter.get(kind);
    name.textContent = g || 'All genres';
    btn.setAttribute('aria-label', `Genre: ${g || 'All genres'}`);
    btn.classList.toggle('on', !!g);
    clear.hidden = !g;
    el.hidden = !library.hasData();
  };
  paint();
  const offs = [bus.on('genre:filter', paint), bus.on('library:changed', paint)];
  return { el, destroy: () => offs.forEach((o) => o()) };
}
