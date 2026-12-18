import { h, add, fill } from '../ui/dom.js';
import { artistRow, trackRow, attribution, loading, errorBox, empty } from '../ui/rows.js';
import { errorToast } from '../ui/toast.js';
import { header, hintOf } from './common.js';
import * as genres from '../genres.js';
import * as player from '../player.js';

function section(name, type, title, renderRow) {
  const listEl = h('div.static-list', { 'data-nav': '' });
  const more = h('button.btn.btn-more', { type: 'button', hidden: true }, 'Load more');
  const sec = h('section.section', h('h2.section-title', title), listEl, more);
  const items = [];
  let offset = 0;
  async function load() {
    more.disabled = true;
    const spin = loading();
    add(sec, spin);
    try {
      const page = await genres.browse(name, type, offset);
      for (const it of page.items) { items.push(it); add(listEl, renderRow(it, items)); }
      if (!items.length) add(listEl, empty(`No ${type}s found for this genre.`));
      offset = page.next;
      more.hidden = page.next == null;
    } catch (e) {
      more.hidden = true;
      const box = errorBox(e, () => { box.remove(); load(); });
      add(sec, box);
    } finally { spin.remove(); more.disabled = false; }
  }
  more.addEventListener('click', load);
  load();
  return sec;
}

export default function genre(el, { name }) {
  header(el, name);
  add(el, 
    section(name, 'artist', 'Artists', (a) => artistRow(a)),
    section(name, 'track', 'Songs', (t, all) => trackRow(t, {
      onPlay: () => { const i = all.indexOf(t); player.playUris(all.map((x) => x.uri), Math.max(0, i), { item: hintOf(t) }).catch(errorToast); },
    })),
    attribution());
}
