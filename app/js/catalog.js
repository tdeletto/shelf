// Catalogue lookups for pages that work with or without the library: artist info and the
// search-ranked "Popular" list. The Personal tier has no top-tracks endpoint and no popularity
// field, so Popular is approximated with search (DESIGN §2.3). Never call it "top tracks".
import * as sp from './spotify.js';
import * as library from './library.js';

/** Artist name and images: the library's copy straight away, else GET /artists/{id} (cached). */
export function artistInfo(id) {
  let full = null;
  return {
    local: library.getArtist(id),
    // Fetched only when asked for (the request layer caches it).
    get full() {
      full ||= sp.artist(id).then((a) => {
        library.noteArtistImages(a);
        return { id, uri: a.uri || `spotify:artist:${id}`, name: a.name, ...library.pickImages(a.images), raw: a };
      });
      return full;
    },
  };
}

// Version keywords (R6-3): only segments naming a version of the same recording are stripped.
const VERSION = /\b(re-?master(ed)?|live|mono|stereo|demo|version|edit|re-?mix|mix|acoustic|single|deluxe|anniversary|bonus|re-?recorded)\b/i;
// Titles that many different records share; these only merge within one album.
const GENERIC = new Set(['intro', 'outro', 'interlude', 'untitled', 'prelude', 'skit', 'reprise', 'overture', 'instrumental', 'hidden track', 'bonus track', 'introduction', 'coda', 'theme']);

/**
 * Title without version tags, so re-releases collapse: "Song - Remastered 2011", "Song (Live)",
 * "Song [2019 Mix]", "Song (Taylor's Version)". Keeps "Part II", "(Take 2)" and any other suffix
 * without a version keyword.
 */
export function normTitle(name = '') {
  let t = name.trim();
  for (let k = 0; k < 4; k++) {
    const before = t;
    t = t.replace(/\s*[([]([^()[\]]*)[)\]]\s*$/, (m, inner) => (VERSION.test(inner) ? '' : m));
    t = t.replace(/\s+[-–—]\s+([^-–—]*)$/, (m, tail) => (VERSION.test(tail) ? '' : m));
    if (t === before) break;
  }
  return t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
/** De-duplication key for Popular: the normalised title, plus the album for generic titles. */
export function dedupeKey(track) {
  const n = normTitle(track?.name || '');
  return GENERIC.has(n.replace(/\s+\d+$/, '')) ? `${n}|${track?.album?.id || ''}` : n;
}

const POP_MAX = 1000; // search offset ceiling
const ROUNDS = 4;     // pages per tap at most, while a tap finds no new songs
const cache = new Map(); // artist id -> { items, keys, next }

/**
 * Popular songs for an artist, in search order, de-duplicated. Returns the state object
 * { items, next } after making sure it holds at least `want` items (or the results ended).
 * Each call that needs more fetches 30-item pages until one adds new songs or results end.
 */
export async function popular(artist, want = 30) {
  let st = cache.get(artist.id);
  if (!st) { st = { items: [], keys: new Set(), next: 0, total: null, name: artist.name }; cache.set(artist.id, st); }
  if (st.items.length >= want || st.next == null) return st;
  if (st.pending) { await st.pending; return popular(artist, want); }
  const name = (artist.name || '').replace(/"/g, '');
  st.pending = (async () => {
    let rounds = 0;
    const before = st.items.length;
    while (st.next != null && st.items.length < want && rounds < ROUNDS) {
      const page = await sp.searchPage(`artist:"${name}"`, 'track', st.next, { long: true, total: st.total });
      st.total = page.total;
      rounds += 1;
      for (const t of page.items) {
        if (!t?.id || !(t.artists || []).some((a) => a.id === artist.id)) continue;
        const key = dedupeKey(t);
        if (!key || st.keys.has(key)) continue;
        st.keys.add(key);
        st.items.push(t);
      }
      st.next = page.next != null && page.next < POP_MAX ? page.next : null;
      if (st.items.length > before) break; // this tap found something: stop here
    }
    // Several pages in a row added nothing for this artist: stop offering more (spec §2.3.2).
    if (st.items.length === before) st.next = null;
  })();
  try { await st.pending; } catch (e) { st.pending = null; throw e; }
  st.pending = null;
  return st;
}
export const popularCached = (id) => cache.get(id) || null;
export function clearCatalogCache() { cache.clear(); }
