// "More on Spotify": the artist's catalogue albums, 10 per request, Add on each, "Show more".
import { h } from '../ui/dom.js';
import { screen } from '../ui/screen.js';
import { listbox, skeleton } from '../ui/listbox.js';
import { albumDesc, attribution, errorState, emptyState } from '../ui/rows.js';
import * as library from '../library.js';
import * as sp from '../spotify.js';

export default function artistMore(ctx) {
  const { id } = ctx.params;
  const name = library.getArtist(id)?.name || '';
  const { scroll } = screen(ctx, { title: 'More on Spotify', backLabel: true });
  if (ctx.desktop && ctx.slot === 'pane') scroll.classList.add('d-liner');
  const items = [];
  const list = listbox({ ctx, scroller: scroll, label: 'Albums and singles', items, virtual: false, actions: true, row: (a) => albumDesc(a, { lib: true, sub: [a.album_type === 'single' ? 'Single' : a.album_type === 'compilation' ? 'Compilation' : 'Album', (a.release_date || '').slice(0, 4)].filter(Boolean).join(' · ') }) });
  const status = h('div');
  const more = h('button.more-btn', { type: 'button', hidden: true, on: { click: () => load() } }, 'Show more');
  scroll.append(
    ctx.desktop && ctx.slot === 'pane' ? h('div.page-head', h('h1.l-title', { tabindex: '-1' }, 'More on Spotify'), h('p.l-meta', name)) : h('h1.vh', 'More on Spotify'),
    h('p.scope', 'Albums and singles not in your library'), list.el, status, more, attribution(`spotify:artist:${id}`));
  let offset = 0;
  let alive = true;
  async function load() {
    more.disabled = true;
    if (!items.length) status.replaceChildren(skeleton({ rows: 5 }));
    try {
      // Saved albums are filtered out here, so keep fetching (up to 3 pages per tap) until at
      // least one new row arrives; then say so if a tap added nothing.
      let page; let added = 0; let tries = 0;
      do {
        page = await sp.artistAlbums(id, offset);
        if (!alive) return;
        offset += page.items.length;
        const fresh = page.items.filter((a) => a && !library.isAlbumSaved(a.id));
        items.push(...fresh); added += fresh.length; tries += 1;
      } while (!added && page.next && tries < 3);
      list.setItems([...items]);
      status.replaceChildren(!items.length && !page.next
        ? emptyState({ icon: 'album', title: 'Nothing more on Spotify', body: 'Everything by this artist is already in your library.' })
        : !added && items.length ? h('p.inline-err', { role: 'status' }, 'Everything here is already in your library.') : '');
      more.hidden = !page.next;
    } catch (e) {
      if (!alive) return;
      status.replaceChildren(errorState(e, load));
      more.hidden = true;
    } finally { more.disabled = false; }
  }
  load();
  return () => { alive = false; list.destroy(); };
}
