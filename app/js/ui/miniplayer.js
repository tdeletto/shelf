// Persistent mini player bar.
import { h, add, fill } from './dom.js';
import { art } from './rows.js';
import { errorToast } from './toast.js';
import { names } from './format.js';
import * as player from '../player.js';
import * as bus from '../bus.js';
import { openDevicePicker } from '../views/devices.js';

export function mountMiniPlayer(root) {
  const artEl = h('span.mini-art');
  const title = h('span.mini-title');
  const sub = h('span.mini-sub');
  const playBtn = h('button.mini-play', { type: 'button', on: { click: () => player.toggle().catch(errorToast) } });
  const nextBtn = h('button.mini-next', { type: 'button', 'aria-label': 'Next track', on: { click: () => player.next().catch(errorToast) } }, '⏭');
  const devBtn = h('button.mini-device', { type: 'button', on: { click: () => openDevicePicker() } });
  const bar = h('progress.mini-progress', { max: 1, value: 0, 'aria-hidden': 'true' });
  fill(root, h('div.mini',
    h('a.mini-info', { href: '#/now', 'aria-label': 'Now Playing' }, artEl, h('span.mini-text', title, sub)),
    playBtn, nextBtn, devBtn, bar));
  let lastArt = '';
  const paint = (s = player.state()) => {
    root.classList.toggle('is-empty', !s?.item);
    root.classList.toggle('is-playing', !!s?.isPlaying);
    title.textContent = s?.item?.name || 'Not playing';
    sub.textContent = s?.item ? [names(s.item.artists), s.device?.name].filter(Boolean).join(' · ') : 'Choose music to play';
    const src = s?.item?.album?.imgS || '';
    if (src !== lastArt) { fill(artEl, art(src, s?.item?.name || '♪')); lastArt = src; }
    playBtn.textContent = s?.isPlaying ? '⏸' : '▶';
    playBtn.setAttribute('aria-label', s?.isPlaying ? 'Pause' : 'Play');
    devBtn.textContent = s?.device ? s.device.name : 'Devices';
    devBtn.setAttribute('aria-label', `Choose device${s?.device ? ` (now: ${s.device.name})` : ''}`);
    tick();
  };
  const tick = () => {
    const s = player.state();
    bar.max = s?.item?.dur || 1;
    bar.value = player.position();
  };
  bus.on('player:state', paint);
  setInterval(() => { if (!document.hidden && player.state()?.isPlaying) tick(); }, 1000);
  paint();
}
