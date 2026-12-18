import { h, add, fill } from '../ui/dom.js';
import { art, saveButton, openInSpotify, attribution, trackRow, loading, errorBox } from '../ui/rows.js';
import { openSheet } from '../ui/sheet.js';
import { errorToast } from '../ui/toast.js';
import { time } from '../ui/format.js';
import { header } from './common.js';
import { openDevicePicker } from './devices.js';
import * as player from '../player.js';
import * as library from '../library.js';
import * as bus from '../bus.js';

function trackForLibrary(it) {
  const al = it.album;
  return {
    id: it.id, uri: it.uri, name: it.name, duration_ms: it.dur, artists: it.artists,
    album: al ? { id: al.id, uri: `spotify:album:${al.id}`, name: al.name, artists: it.artists,
      images: [{ url: al.imgL, width: 640 }, { url: al.img, width: 300 }, { url: al.imgS, width: 64 }].filter((x) => x.url) } : undefined,
  };
}

function openQueue() {
  const body = h('div', loading());
  openSheet({ title: 'Up next', content: body, className: 'sheet-queue' });
  player.queue().then((q) => {
    const items = (q?.queue || []).filter((t) => t?.type === 'track').slice(0, 30);
    fill(body, items.length
      ? h('div.static-list', { 'data-nav': '' }, items.map((t) => trackRow(t, { onPlay: null })))
      : h('p.state.state-empty', 'The queue is empty.'));
  }).catch((e) => fill(body, errorBox(e)));
}

export default function nowPlaying(el) {
  header(el, 'Now Playing');
  const artEl = h('div.np-art');
  const titleEl = h('h2.np-title');
  const artistsEl = h('p.np-artists');
  const albumEl = h('p.np-album');
  const seek = h('input.np-seek', { type: 'range', min: 0, max: 1, value: 0, step: 1000, 'aria-label': 'Seek' });
  const cur = h('span.np-time-cur', '0:00');
  const dur = h('span.np-time-dur', '0:00');
  const playBtn = h('button.np-play', { type: 'button', on: { click: () => player.toggle().catch(errorToast) } });
  const prevBtn = h('button.np-prev', { type: 'button', 'aria-label': 'Previous track', on: { click: () => player.previous().catch(errorToast) } }, '⏮');
  const nextBtn = h('button.np-next', { type: 'button', 'aria-label': 'Next track', on: { click: () => player.next().catch(errorToast) } }, '⏭');
  const shuffleBtn = h('button.np-shuffle', { type: 'button', on: { click: () => player.setShuffle(!player.state()?.shuffle).catch(errorToast) } }, 'Shuffle');
  const repeatBtn = h('button.np-repeat', { type: 'button', on: { click: () => player.cycleRepeat().catch(errorToast) } });
  const vol = h('input.np-volume', { type: 'range', min: 0, max: 100, 'aria-label': 'Volume' });
  const volWrap = h('label.np-volume-wrap', 'Volume ', vol);
  const devBtn = h('button.btn.np-device', { type: 'button', on: { click: () => openDevicePicker() } });
  const queueBtn = h('button.btn.np-queue', { type: 'button', on: { click: openQueue } }, 'Up next');
  const extras = h('div.np-extras');
  const idle = h('div.state.np-idle', h('p', 'Nothing is playing. Pick something from your library, or choose a device.'), h('a.btn', { href: '#/' }, 'Browse library'));
  const note = h('p.note.np-premium', 'Playback control needs Spotify Premium.');
  const main = h('div.np-main', artEl, h('div.np-meta', titleEl, artistsEl, albumEl),
    h('div.np-progress', cur, seek, dur),
    h('div.np-controls', shuffleBtn, prevBtn, playBtn, nextBtn, repeatBtn),
    volWrap, extras);
  add(el, idle, main, h('div.actions', devBtn, queueBtn), note);

  let seeking = false;
  seek.addEventListener('input', () => { seeking = true; cur.textContent = time(Number(seek.value)); });
  seek.addEventListener('change', () => { seeking = false; player.seek(Number(seek.value)).catch(errorToast); });
  let volTimer = 0;
  vol.addEventListener('input', () => { clearTimeout(volTimer); volTimer = setTimeout(() => player.setVolume(Number(vol.value)).catch(errorToast), 300); });

  let lastId = '';
  function paint(s = player.state()) {
    const it = s?.item;
    idle.hidden = !!it;
    main.hidden = !it;
    devBtn.textContent = s?.device ? `Playing on ${s.device.isThisBrowser ? 'this browser' : s.device.name}` : 'Choose a device';
    if (!it) return;
    if (it.id !== lastId) {
      lastId = it.id;
      fill(artEl, art(it.album?.imgL || it.album?.img, it.name, 'xl'));
      titleEl.textContent = it.name;
      fill(artistsEl, ...it.artists.flatMap((a, i) => [i ? ', ' : '', a.id ? h('a', { href: `#/artist/${a.id}` }, a.name) : a.name]));
      fill(albumEl, it.album?.id ? h('a', { href: `#/album/${it.album.id}` }, it.album.name) : '');
      fill(extras, 
        it.type !== 'episode' && it.id ? saveButton({ isSaved: () => library.isLiked(it.id), save: (on) => library.setTrackLiked(trackForLibrary(it), on), labels: ['Like', 'Liked'] }) : '',
        it.uri ? openInSpotify(it.uri) : '',
        attribution());
    }
    playBtn.textContent = s.isPlaying ? '⏸' : '▶';
    playBtn.setAttribute('aria-label', s.isPlaying ? 'Pause' : 'Play');
    shuffleBtn.setAttribute('aria-pressed', String(!!s.shuffle));
    repeatBtn.textContent = s.repeat === 'track' ? 'Repeat one' : 'Repeat';
    repeatBtn.setAttribute('aria-pressed', String(s.repeat !== 'off'));
    const d = s.disallows || {};
    prevBtn.disabled = !!d.skipping_prev;
    nextBtn.disabled = !!d.skipping_next;
    seek.disabled = !!d.seeking;
    volWrap.hidden = !s.device?.supportsVolume;
    if (document.activeElement !== vol && s.device?.volume != null) vol.value = s.device.volume;
    tick();
  }
  function tick() {
    const s = player.state();
    if (!s?.item || seeking) return;
    seek.max = s.item.dur || 1;
    seek.value = player.position();
    cur.textContent = time(player.position());
    dur.textContent = time(s.item.dur);
  }
  paint();
  const off = bus.on('player:state', paint);
  const iv = setInterval(() => { if (!document.hidden && player.state()?.isPlaying) tick(); }, 500);
  if (!player.state()) player.refresh();
  return () => { off(); clearInterval(iv); clearTimeout(volTimer); };
}
