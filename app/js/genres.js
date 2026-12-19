// "Genres" is a user-kept list of genre names (artist objects have no genres in this tier).
// Each genre page browses the whole catalog via search with genre:"name".
import { LS } from './config.js';
import * as sp from './spotify.js';

export const DEFAULT_GENRES = [
  'Ambient', 'Blues', 'Classical', 'Country', 'Dance', 'Electronic', 'Folk', 'Funk', 'Hip hop', 'Indie',
  'Jazz', 'Latin', 'Metal', 'Pop', 'Punk', 'R&B', 'Reggae', 'Rock', 'Singer-songwriter', 'Soul',
];

export function list() {
  try {
    const v = JSON.parse(localStorage.getItem(LS.genres) || 'null');
    return Array.isArray(v) ? v : [...DEFAULT_GENRES];
  } catch { return [...DEFAULT_GENRES]; }
}
function save(arr) { localStorage.setItem(LS.genres, JSON.stringify(arr)); return arr; }
export function add(name) {
  const n = name.trim().replace(/\s+/g, ' ').slice(0, 60);
  const cur = list();
  if (!n || cur.some((g) => g.toLowerCase() === n.toLowerCase())) return cur;
  return save([...cur, n]);
}
export const remove = (name) => save(list().filter((g) => g !== name));
export function move(name, delta) {
  const cur = list();
  const i = cur.indexOf(name);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= cur.length) return cur;
  [cur[i], cur[j]] = [cur[j], cur[i]];
  return save(cur);
}
export const reset = () => save([...DEFAULT_GENRES]);
/** Move a genre to a new index (drag reorder). */
export function moveTo(name, index) {
  const cur = list().filter((g) => g !== name);
  cur.splice(Math.max(0, Math.min(cur.length, index)), 0, name);
  return save(cur);
}

/** One page (up to 30, see sp.searchPage) of catalog results for a genre. type: 'artist' | 'track'. */
export async function browse(name, type, offset = 0, total = null) {
  const q = `genre:"${name.toLowerCase().replace(/"/g, '')}"`;
  const page = await sp.searchPage(q, type, offset, { total });
  return { items: page.items, next: page.next, total: page.total };
}
