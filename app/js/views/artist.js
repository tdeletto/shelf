// Artist page (liner style), for every artist, in the library or not (DESIGN §2.3):
// image, name, meta, Play / Shuffle / follow, then In your library (only if any), Popular
// (search-ranked top 5 + "See all popular songs") and Discography (→ All releases).
import { h } from '../ui/dom.js';
import { plural } from '../ui/format.js';
import { errorToast } from '../ui/toast.js';
import { listbox, skeleton } from '../ui/listbox.js';
import { libToggle, artistLib, albumDesc, menuDesc, rankedDesc, attribution, copyText, errorState, centered } from '../ui/rows.js';
import { actionSheet } from '../ui/sheet.js';
import { linerScreen, linerHead, playButtons, fadeTitleOn } from './liner.js';
import { hintOf, shuffled, onPlayingChange } from './common.js';
import { artistInfo, popular, popularCached } from '../catalog.js';
import * as library from '../library.js';
import * as player from '../player.js';
import * as bus from '../bus.js';

export const POPULAR_NOTE = 'Ranked by Spotify search, which favours the most-played songs.';

export default function artist(ctx) {
  const { id } = ctx.params;
  const ai = artistInfo(id);
  const local = ai.local;
  let info = local || null;
  const s = linerScreen(ctx, { title: info?.name || '', cls: 'artist' });
  let lists = [];
  let cleanupFade = () => {};
  let alive = true;
  // Popular: null = loading, [] = none, Error = failed
  let pop = popularCached(id)?.items?.length ? popularCached(id).items : null;

  const playList = (list) => {
    if (!list?.length) return;
    player.playUris(list.slice(0, 100).map((t) => t.uri), 0, { item: hintOf(list[0]) }).catch(errorToast);
  };
  async function popularList() {
    if (Array.isArray(pop) && pop.length) return pop;
    try { return (await popular(info, 30)).items; } catch (e) { errorToast(e); return []; }
  }

  function paint() {
    if (!info) return;
    lists.forEach((l) => l.destroy());
    lists = [];
    const { albums, songs } = library.artistLibrary(id);
    const metaParts = [albums.length ? plural(albums.length, 'album') : '', songs.length ? plural(songs.length, 'song') : ''].filter(Boolean);
    const meta = metaParts.length ? `${metaParts.join(' · ')} in your library` : 'Not in your library';
    const src = info.imgL || info.img;
    const img = src
      ? h('img.artist-img', { src, alt: `Photo: ${info.name}`, decoding: 'async', referrerpolicy: 'no-referrer', draggable: 'false' })
      : h('div.artist-img.ph', { 'aria-hidden': 'true' });
    const uri = `spotify:artist:${id}`;
    s.setMenu(() => actionSheet(info.name || 'Artist', [
      { label: 'Open in Spotify', icon: 'external', href: library.openUrl(uri), external: true },
      { label: 'Copy link', icon: 'copy', fn: () => copyText(library.openUrl(uri), 'Link copied') },
    ]));
    const followRaw = info.raw || { id, name: info.name, uri, imgS: info.imgS, img: info.img, imgL: info.imgL };
    const head = linerHead(ctx, {
      cover: img,
      title: info.name || 'Artist',
      meta,
      actions: h('div.l-actions',
        playButtons({
          play: async () => (songs.length ? playList(songs) : playList(await popularList())),
          shuffle: async () => (songs.length ? playList(shuffled(songs)) : playList(shuffled(await popularList()))),
        }),
        h('span.grow'),
        libToggle({ ...artistLib(followRaw), name: info.name, label: `Follow ${info.name}` })),
    });
    const parts = [head.el];

    // 1. In your library (only if any): album rows, then "All songs".
    if (albums.length || songs.length) {
      const items = [...albums, ...(songs.length ? [{ allSongs: true }] : [])];
      const lb = listbox({
        ctx, scroller: s.scroll, label: 'In your library', items,
        textOf: (x) => (x.allSongs ? 'All songs' : x.name),
        row: (a) => (a.allSongs ? menuDesc(`#/artist/${id}/songs`, 'All songs', { count: songs.length.toLocaleString() }) : albumDesc(a, { sub: a.year ? String(a.year) : '' })),
      });
      lists.push(lb);
      parts.push(h('h2.sect', 'In your library'), lb.el);
    }

    // 2. Popular (hidden when search finds nothing for this artist).
    if (pop !== null && !(pop instanceof Error) && !pop.length) {
      // nothing found: the section is left out
    } else {
      const sec = [h('h2.sect', 'Popular'), h('p.sect-note', POPULAR_NOTE)];
      if (pop === null) sec.push(skeleton({ rows: 5, art: false }));
      else if (pop instanceof Error) {
        sec.push(h('div.card', h('p.inline-err', { role: 'status' }, pop.code === 'QUOTA' ? 'Spotify’s request limit is reached. Try again later.' : (pop.message || 'Couldn’t load popular songs.')),
          pop.code === 'QUOTA' ? null : h('button.more-btn', { type: 'button', on: { click: () => { pop = null; paint(); loadPopular(); } } }, 'Try again')));
      } else {
        const top = pop.slice(0, 5);
        const items = [...top.map((t, i) => ({ t, rank: i + 1 })), { all: true }];
        const lb = listbox({
          ctx, scroller: s.scroll, label: 'Popular', items, virtual: false, actions: true,
          textOf: (x) => (x.all ? 'See all popular songs' : x.t.name),
          row: (x) => (x.all
            ? menuDesc(`#/artist/${id}/popular`, 'See all popular songs')
            : rankedDesc(x.t, x.rank, { play: () => playList(top.slice(x.rank - 1)) })),
        });
        lists.push(lb);
        sec.push(lb.el);
      }
      parts.push(...sec);
    }

    // 3. Discography.
    const disc = listbox({
      ctx, scroller: s.scroll, label: 'Discography', textOf: () => 'All releases',
      items: [1],
      row: () => menuDesc(`#/artist/${id}/releases`, 'All releases', { sub: 'Albums, singles, compilations, appearances' }),
    });
    lists.push(disc);
    parts.push(h('h2.sect', 'Discography'), disc.el, attribution(uri));

    s.body.replaceChildren(...parts);
    s.setTitle(info.name);
    cleanupFade();
    cleanupFade = fadeTitleOn(s.scroll, s.titleEl, head.h1);
  }

  async function loadPopular() {
    if (!info?.name) return;
    try {
      const st = await popular(info, 5);
      if (!alive) return;
      pop = st.items;
    } catch (e) {
      if (!alive) return;
      pop = e;
    }
    paint();
  }

  if (info) { paint(); if (pop === null) loadPopular(); }
  function loadInfo(req = ai.full) {
    req.then((a) => {
      if (!alive) return;
      const hadName = !!info?.name;
      info = { ...(info || {}), ...a, followed: info?.followed };
      paint();
      if (!hadName && pop === null) loadPopular();
    }).catch((e) => {
      if (!alive || info) return;
      // Not in the library and Spotify can't give us the artist (404 for an unknown id, or any error).
      centered(s.scroll, errorState(e, () => { s.scroll.classList.remove('center'); s.scroll.replaceChildren(s.body); loadInfo(artistInfo(id).full); }));
    });
  }
  loadInfo();
  if (!info) s.body.replaceChildren(skeleton({ rows: 5, art: false }));
  const offs = [bus.on('library:changed', paint), onPlayingChange(() => lists.forEach((l) => l.refresh()))];
  return () => { alive = false; offs.forEach((o) => o()); lists.forEach((l) => l.destroy()); cleanupFade(); };
}
