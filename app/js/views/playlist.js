// Playlist liner page: "by Owner", description (3 lines + More, HTML stripped), "N songs · time",
// two-line track rows, 50 per page as you scroll with skeleton rows while the next page loads.
// The songs list appears whenever Spotify returns it; the "can't list" state only on an error.
import { h, icon } from '../ui/dom.js';
import { names, plural, longTime } from '../ui/format.js';
import { errorToast } from '../ui/toast.js';
import { attribution, errorState, emptyState, copyText } from '../ui/rows.js';
import { actionSheet } from '../ui/sheet.js';
import { linerScreen, linerHead, coverEl, playButtons, trackList, skeletonTracks, fadeTitleOn } from './liner.js';
import { hintOf, onPlayingChange } from './common.js';
import * as library from '../library.js';
import * as sp from '../spotify.js';
import * as player from '../player.js';

/** Description text with any HTML removed (parsed inertly, never inserted as HTML). */
function stripHtml(s) {
  if (!s) return '';
  const doc = new DOMParser().parseFromString(s, 'text/html');
  return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
}

export default function playlist(ctx) {
  const { id } = ctx.params;
  const uri = `spotify:playlist:${id}`;
  let meta = library.getPlaylist(id) ? { ...library.getPlaylist(id) } : { id, name: '' };
  const s = linerScreen(ctx, { title: meta.name });
  const tracks = [];
  let next = 0;
  let busy = false;
  let alive = true;
  let durKnown = 0;
  const status = h('div.pl-status');
  const metaEl = h('p.l-meta');
  const play = (i) => player.playContext(uri, { offsetUri: tracks[i]?.uri, item: tracks[i] ? hintOf(tracks[i]) : undefined }).catch(errorToast);
  const tl = trackList({ ctx, scroller: s.scroll, label: 'Playlist songs', onPlay: play, twoLine: true });
  let cleanupFade = () => {};

  function paintMeta() {
    const total = meta.total ?? tracks.length;
    metaEl.textContent = [plural(total, 'song'), next == null && durKnown ? longTime(durKnown) : ''].filter(Boolean).join(' · ');
  }
  function paintHead() {
    s.setTitle(meta.name);
    const descText = stripHtml(meta.description);
    let desc = null;
    if (descText) {
      const clamp = h('span.clamp', descText);
      const moreBtn = h('button.link', { type: 'button', hidden: true, on: { click: () => { desc.classList.add('open'); moreBtn.remove(); } } }, 'More');
      desc = h('div.l-desc', clamp, moreBtn);
      requestAnimationFrame(() => { if (clamp.scrollHeight > clamp.clientHeight + 2) moreBtn.hidden = false; });
    }
    paintMeta();
    const openMenu = () => actionSheet(meta.name, [
      { label: 'Open in Spotify', icon: 'external', href: library.openUrl(uri), external: true },
      { label: 'Copy link', icon: 'copy', fn: () => copyText(library.openUrl(uri), 'Link copied') },
    ]);
    s.setMenu(openMenu);
    const head = linerHead(ctx, {
      cover: coverEl(meta.imgL || meta.img, meta.name),
      title: meta.name || 'Playlist',
      artistLine: meta.ownerName ? h('p.l-artist', `by ${meta.ownerName}`) : null,
      desc,
      meta: null,
      actions: [metaEl, h('div.l-actions',
        playButtons({ play: () => play(0), shuffle: () => player.setShuffle(true).then(() => play(0)).catch(errorToast) }),
        h('span.grow'),
        h('button.iconbtn', { type: 'button', 'aria-label': 'More', on: { click: openMenu } }, icon('more')))],
    });
    s.body.replaceChildren(head.el, tl.el, status, attribution(uri));
    cleanupFade();
    cleanupFade = fadeTitleOn(s.scroll, s.titleEl, head.h1);
  }
  paintHead();

  sp.playlist(id).then((p) => {
    if (!alive) return;
    meta = { ...meta, id, name: p.name, description: p.description, ownerName: p.owner?.display_name || p.owner?.id, total: (p.items || p.tracks)?.total ?? meta.total, ...library.pickImages(p.images) };
    paintHead();
  }).catch(() => {});

  async function loadMore() {
    if (busy || next == null || !alive) return;
    busy = true;
    status.replaceChildren(skeletonTracks(tracks.length ? 3 : 8, true));
    try {
      const page = await sp.playlistItems(id, next, 50);
      if (!alive) return;
      const add = [];
      for (const it of page.items) {
        const t = it.item || it.track;
        if (t && t.type !== 'episode' && t.id && !it.is_local) { tracks.push(t); add.push(t); durKnown += t.duration_ms || 0; }
      }
      next = page.next ? next + page.items.length : null;
      tl.append(add.map((t) => ({ t, sub: names(t.artists) })));
      status.replaceChildren(next == null && !tracks.length ? emptyState({ icon: 'playlist', title: 'This playlist is empty', body: 'Songs added to it on Spotify show up here.' }) : '');
      paintMeta();
    } catch (e) {
      if (!alive) return;
      status.replaceChildren(errorState(e, e.code === 'PLAYLIST_FORBIDDEN' ? null : () => { busy = false; loadMore(); }));
      if (e.code === 'PLAYLIST_FORBIDDEN') next = null;
      busy = false;
      return;
    }
    busy = false;
    nearEnd();
  }
  const nearEnd = () => { if (alive && next != null && s.scroll.scrollTop + s.scroll.clientHeight * 2 > s.scroll.scrollHeight) loadMore(); };
  s.scroll.addEventListener('scroll', nearEnd, { passive: true });
  loadMore();
  const off = onPlayingChange(() => tl.refresh());
  return () => { alive = false; off(); cleanupFade(); };
}
