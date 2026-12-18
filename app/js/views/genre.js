// Genre page: the whole catalogue for genre:"name", artists and songs, 10 per request, Add on
// each row, "Show more artists" / "Show more songs". No results is not an error.
import { h, icon } from '../ui/dom.js';
import { screen } from '../ui/screen.js';
import { listbox, skeleton } from '../ui/listbox.js';
import { artistDesc, songDesc, errorState, emptyState, centered, attribution } from '../ui/rows.js';
import { errorToast } from '../ui/toast.js';
import { hintOf, onPlayingChange } from './common.js';
import * as genres from '../genres.js';
import * as library from '../library.js';
import * as player from '../player.js';

export default function genre(ctx) {
  const { name } = ctx.params;
  const { scroll } = screen(ctx, { title: name });
  const lists = [];
  let alive = true;
  const counts = { artist: null, track: null };

  function section(type, title, moreLabel, desc) {
    const items = [];
    const list = listbox({ ctx, scroller: scroll, label: title, items, virtual: false, row: (it, i) => desc(it, i, items) });
    lists.push(list);
    const status = h('div', skeleton({ rows: 3, art: type === 'artist' }));
    const more = h('button.more-btn', { type: 'button', hidden: true, on: { click: () => load() } }, moreLabel);
    const sec = h('section', { hidden: false }, h('h2.sect', title), list.el, status, more);
    let offset = 0;
    async function load() {
      more.disabled = true;
      try {
        const page = await genres.browse(name, type, offset);
        if (!alive) return;
        items.push(...page.items);
        list.setItems([...items]);
        offset = page.next;
        more.hidden = page.next == null;
        status.replaceChildren();
        counts[type] = items.length;
        sec.hidden = !items.length;
        checkEmpty();
      } catch (e) {
        if (!alive) return;
        status.replaceChildren(errorState(e, () => { status.replaceChildren(skeleton({ rows: 3 })); load(); }));
        more.hidden = true;
      } finally { more.disabled = false; }
    }
    load();
    return sec;
  }

  const content = h('div',
    h('p.scope', icon('search'), h('span', `${name} from all of Spotify, not just your library. Add what you like.`)),
    section('artist', 'Artists', 'Show more artists', (a) => artistDesc(a, { lib: true, sub: library.isFollowed(a.id) ? 'In your library' : 'Artist' })),
    section('track', 'Songs', 'Show more songs', (t, i, all) => songDesc(t, {
      lib: true,
      sub: (t.artists || []).map((a) => a.name).join(', '),
      play: () => player.playUris(all.slice(i, i + 100).map((x) => x.uri), 0, { item: hintOf(t) }).catch(errorToast),
    })),
    attribution(null, { center: true }));
  scroll.append(content);

  function checkEmpty() {
    if (counts.artist === 0 && counts.track === 0) {
      centered(scroll, emptyState({ icon: 'genre', title: `Nothing found for ${name}`, body: 'Spotify has no artists or songs tagged with this genre. Try a broader name.', action: { label: 'Edit genres', href: '#/genres' } }));
    }
  }
  const off = onPlayingChange(() => lists.forEach((l) => l.refresh()));
  return () => { alive = false; off(); lists.forEach((l) => l.destroy()); };
}
