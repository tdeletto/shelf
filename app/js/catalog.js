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

/** Title without version tags, so re-releases collapse: "Song - Remastered 2011", "Song (Live)". */
export function normTitle(name = '') {
  return name
    .toLowerCase()
    .replace(/\s+-\s+.*$/, '') // " - Remastered 2011", " - Live at …", " - Single Version"
    .replace(/\s*[([][^)\]]*(remaster|live|version|edit|mix|mono|stereo|demo|acoustic|deluxe|session|take|re-?record)[^)\]]*[)\]]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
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
  if (!st) { st = { items: [], keys: new Set(), next: 0, name: artist.name }; cache.set(artist.id, st); }
  if (st.items.length >= want || st.next == null) return st;
  if (st.pending) { await st.pending; return popular(artist, want); }
  const name = (artist.name || '').replace(/"/g, '');
  st.pending = (async () => {
    let rounds = 0;
    const before = st.items.length;
    while (st.next != null && st.items.length < want && rounds < ROUNDS) {
      const page = await sp.searchPage(`artist:"${name}"`, 'track', st.next, { long: true });
      rounds += 1;
      for (const t of page.items) {
        if (!t?.id || !(t.artists || []).some((a) => a.id === artist.id)) continue;
        const key = normTitle(t.name);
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
