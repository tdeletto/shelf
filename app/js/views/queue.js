// Up next: "Now playing" (1 row) then "Up next". Tap a row to jump to that track.
import { h, icon } from '../ui/dom.js';
import { listbox, skeleton } from '../ui/listbox.js';
import { songDesc, emptyState, errorState } from '../ui/rows.js';
import { errorToast } from '../ui/toast.js';
import { names } from '../ui/format.js';
import * as router from '../router.js';
import * as player from '../player.js';
import * as bus from '../bus.js';

export default function queue(ctx) {
  const inPane = ctx.desktop && ctx.slot === 'pane';
  router.setTitle('Up next');
  if (!inPane) {
    ctx.el.append(h('header.topbar',
      h('div.tb-l', h('button.back', { type: 'button', 'aria-label': 'Back to Now Playing', on: { click: () => router.back() } }, icon('chevron-left'), h('span', 'Now Playing'))),
      h('div.tb-t', 'Up next'), h('div.tb-r')));
  }
  const scroll = h('div.scroll');
  const body = h('div', { class: inPane ? 'q-pane' : '' });
  scroll.append(body);
  ctx.el.append(scroll);
  let lists = [];
  let alive = true;

  async function load() {
    body.replaceChildren(inPane ? h('h1.l-title', { tabindex: '-1' }, 'Up next') : h('h1.vh', { tabindex: '-1' }, 'Up next'), skeleton({ rows: 5, art: false, letter: true, groups: 2 }));
    try {
      const q = await player.queue();
      if (!alive) return;
      lists.forEach((l) => l.destroy()); lists = [];
      const cur = q?.currently_playing;
      const up = (q?.queue || []).filter((t) => t?.type === 'track' || t?.uri?.startsWith('spotify:track:')).slice(0, 50);
      const parts = [inPane ? h('h1.l-title', { tabindex: '-1' }, 'Up next') : h('h1.vh', { tabindex: '-1' }, 'Up next')];
      if (cur) {
        const l = listbox({ ctx, scroller: scroll, label: 'Now playing', items: [cur], row: (t) => songDesc(t, { play: () => router.navigate('#/now'), sub: names(t.artists) }) });
        lists.push(l);
        parts.push(h('h2.sect', 'Now playing'), l.el);
      }
      parts.push(h('h2.sect', 'Up next'));
      if (up.length) {
        const l = listbox({
          ctx, scroller: scroll, label: 'Up next', items: up,
          row: (t, i) => songDesc(t, {
            sub: names(t.artists),
            play: () => (i === 0 ? player.next() : player.playUris(up.slice(i, i + 100).map((x) => x.uri), 0)).then(() => setTimeout(load, 900)).catch(errorToast),
          }),
        });
        lists.push(l);
        parts.push(l.el);
      } else parts.push(h('div.card', emptyState({ icon: 'queue', title: 'Nothing up next', body: 'Songs you add to the queue show up here.' })));
      body.replaceChildren(...parts);
    } catch (e) {
      if (alive) body.replaceChildren(errorState(e, load));
    }
  }
  load();
  let lastId = player.state()?.item?.id;
  const off = bus.on('player:state', (s) => { if (s?.item?.id !== lastId) { lastId = s?.item?.id; load(); } });
  return () => { alive = false; off(); lists.forEach((l) => l.destroy()); };
}
