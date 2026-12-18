import { h, add, fill } from '../ui/dom.js';
import { trackRow, albumRow, artistRow, saveButton, attribution, loading, errorBox, empty } from '../ui/rows.js';
import { errorToast } from '../ui/toast.js';
import { header, hintOf } from './common.js';
import { replaceQuery } from '../router.js';
import * as library from '../library.js';
import * as sp from '../spotify.js';
import * as player from '../player.js';

const TYPES = { all: 'All', track: 'Songs', artist: 'Artists', album: 'Albums' };
const SECTION = { track: 'Songs', artist: 'Artists', album: 'Albums' };

export default function search(el, _params, query) {
  header(el, 'Search');
  let q = query.q || '';
  let filter = TYPES[query.type] ? query.type : 'all';
  const input = h('input.input.search-input', { type: 'search', value: q, placeholder: 'Artists, albums, songs', 'aria-label': 'Search Spotify', autocomplete: 'off', enterkeyhint: 'search', id: 'search-input' });
  const chips = h('div.chips', { role: 'group', 'aria-label': 'Result type' });
  const results = h('div.search-results', { 'aria-live': 'polite' });
  const hint = h('p.note', 'Tip: filters like artist:"Name", album:, year:1990-1999 and genre:jazz work too.');
  add(el, h('form.search-form', { role: 'search', on: { submit: (e) => { e.preventDefault(); run(); input.blur(); } } }, input), chips, hint, results, attribution());

  const paintChips = () => fill(chips, ...Object.entries(TYPES).map(([k, l]) =>
    h('button.chip', { type: 'button', 'aria-pressed': String(k === filter), on: { click: () => { filter = k; paintChips(); run(); } } }, l)));
  paintChips();

  let timer = 0;
  let seq = 0;
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 350); });

  function rowFor(type, item, all) {
    if (type === 'track') return trackRow(item, { onPlay: () => { const i = all.indexOf(item); player.playUris(all.map((x) => x.uri), Math.max(0, i), { item: hintOf(item) }).catch(errorToast); } });
    if (type === 'album') {
      const row = albumRow(item);
      add(row, saveButton({ isSaved: () => library.isAlbumSaved(item.id), save: (on) => library.setAlbumSaved(item.id, on), labels: ['Save', 'Saved'] }));
      return row;
    }
    const row = artistRow(item);
    add(row, saveButton({ isSaved: () => library.isFollowed(item.id), save: (on) => library.setArtistFollowed(item, on), labels: ['Follow', 'Following'] }));
    return row;
  }

  function sectionEl(type, page, text) {
    const items = page.items.filter(Boolean);
    const listEl = h('div.static-list', { 'data-nav': '' }, items.map((it) => rowFor(type, it, items)));
    let offset = items.length;
    const more = h('button.btn.btn-more', { type: 'button', hidden: !page.next || offset >= 1000, on: { click: async () => {
      more.disabled = true;
      try {
        const res = await sp.search(text, type, offset);
        const p = res[`${type}s`];
        for (const it of p.items.filter(Boolean)) { items.push(it); add(listEl, rowFor(type, it, items)); }
        offset += p.items.length;
        more.hidden = !p.next || offset >= 1000;
      } catch (e) { errorToast(e); }
      more.disabled = false;
    } } }, `More ${SECTION[type].toLowerCase()}`);
    return h('section.section', h('h2.section-title', SECTION[type]), items.length ? listEl : empty(`No ${SECTION[type].toLowerCase()} found.`), more);
  }

  async function run() {
    clearTimeout(timer);
    q = input.value.trim();
    replaceQuery(q ? { q, ...(filter !== 'all' ? { type: filter } : {}) } : {});
    const mine = ++seq;
    if (q.length < 2) { fill(results); return; }
    fill(results, loading('Searching…'));
    const types = filter === 'all' ? ['track', 'artist', 'album'] : [filter];
    try {
      const res = await sp.search(q.slice(0, 250), types, 0);
      if (mine !== seq) return;
      fill(results, ...types.map((t) => sectionEl(t, res[`${t}s`] || { items: [] }, q.slice(0, 250))));
    } catch (e) {
      if (mine === seq) fill(results, errorBox(e, run));
    }
  }
  if (q) run();
  requestAnimationFrame(() => { if (!q) input.focus(); });
  return () => clearTimeout(timer);
}
