// Popular songs (DESIGN §2.3.2): search-ranked, de-duplicated, numbered rows with Add, 30 per
// "Show more". Tapping plays from that row with the rest of the list as the queue.
import { h, icon } from '../ui/dom.js';
import { screen } from '../ui/screen.js';
import { listbox, skeleton } from '../ui/listbox.js';
import { rankedDesc, attribution, errorState, emptyState } from '../ui/rows.js';
import { errorToast } from '../ui/toast.js';
import { hintOf, onPlayingChange } from './common.js';
import { artistInfo, popular } from '../catalog.js';
import * as player from '../player.js';

export default function artistPopular(ctx) {
  const { id } = ctx.params;
  const { scroll } = screen(ctx, { title: 'Popular', backLabel: true });
  const inPane = ctx.desktop && ctx.slot === 'pane';
  if (inPane) scroll.classList.add('d-liner');
  const metaEl = h('p.l-meta');
  let shown = [];
  const list = listbox({
    ctx, scroller: scroll, label: 'Popular songs', items: shown, virtual: false, actions: true,
    textOf: (x) => x.name,
    row: (t, i) => rankedDesc(t, i + 1, {
      play: () => player.playUris(shown.slice(i, i + 100).map((x) => x.uri), 0, { item: hintOf(t) }).catch(errorToast),
    }),
  });
  const status = h('div');
  const more = h('button.more-btn', { type: 'button', hidden: true, on: { click: () => load() } }, 'Show more');
  scroll.append(
    inPane ? h('div.page-head', h('h1.l-title', { tabindex: '-1' }, 'Popular'), metaEl) : h('h1.vh', 'Popular songs'),
    h('p.scope', icon('search'), h('span', 'Ranked by Spotify search, which favours the most-played songs. Tap a song to play from there.')),
    list.el, status, more, attribution(`spotify:artist:${id}`));

  let artist = null;
  let alive = true;
  async function load() {
    more.disabled = true;
    if (!shown.length) status.replaceChildren(skeleton({ rows: 6, art: false }));
    try {
      if (!artist) {
        const ai = artistInfo(id);
        artist = ai.local?.name ? ai.local : await ai.full;
        if (!alive) return;
        metaEl.textContent = artist.name;
      }
      const want = shown.length + 30;
      const st = await popular(artist, want);
      if (!alive) return;
      shown = st.items.slice(0, want);
      list.setItems(shown);
      more.hidden = st.next == null && st.items.length <= shown.length;
      status.replaceChildren(!shown.length
        ? emptyState({ icon: 'song', title: 'Nothing to rank yet', body: 'Spotify search didn’t return songs credited to this artist. Try All releases.', action: { label: 'All releases', href: `#/artist/${id}/releases` } })
        : '');
    } catch (e) {
      if (!alive) return;
      if (!shown.length) { status.replaceChildren(errorState(e, load)); more.hidden = true; return; }
      status.replaceChildren(h('p.inline-err', { role: 'status' }, e.message || 'Couldn’t load more.'));
    } finally { more.disabled = false; }
  }
  load();
  const off = onPlayingChange(() => list.refresh());
  return () => { alive = false; off(); list.destroy(); };
}
