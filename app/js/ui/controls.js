// Player controls bound to player state: scrubber, transport, volume. Native range inputs styled
// to the spec; the seek is sent on release, volume at most every 200ms while dragging.
import { h, icon, setIcon } from './dom.js';
import { time } from './format.js';
import { errorToast } from './toast.js';
import * as player from '../player.js';
import * as bus from '../bus.js';

const setP = (input) => { const max = Number(input.max) || 1; input.style.setProperty('--p', `${(Number(input.value) / max) * 100}%`); };

export function scrubber({ inline = false } = {}) {
  const input = h('input.range', { type: 'range', min: 0, max: 1, step: 1000, value: 0, 'aria-label': 'Seek', class: inline ? 'small' : '' });
  const cur = h('span', { class: inline ? 'tm' : '' }, '0:00');
  const end = h('span', { class: inline ? 'tm' : '' }, '0:00');
  const el = inline ? h('div.scrub.inline', cur, input, end) : h('div.scrub', input, h('div.times', cur, end));
  let dragging = false;
  function show(pos, dur) {
    cur.textContent = time(pos);
    end.textContent = inline ? time(dur) : `-${time(Math.max(0, dur - pos))}`;
    input.setAttribute('aria-valuetext', `${time(pos)} of ${time(dur)}`);
  }
  function tick() {
    const s = player.state();
    const dur = s?.item?.dur || 0;
    input.disabled = !s?.item || !!s?.disallows?.seeking;
    if (dragging) return;
    input.max = dur || 1;
    input.value = player.position();
    setP(input);
    show(player.position(), dur);
  }
  input.addEventListener('input', () => { dragging = true; setP(input); show(Number(input.value), Number(input.max)); });
  input.addEventListener('change', () => { dragging = false; player.seek(Number(input.value)).catch(errorToast); });
  input.addEventListener('blur', () => { dragging = false; });
  tick();
  const off = bus.on('player:state', tick);
  const iv = setInterval(() => { if (!document.hidden && player.state()?.isPlaying) tick(); }, 500);
  return { el, destroy: () => { off(); clearInterval(iv); } };
}

export function transportButtons({ small = false } = {}) {
  const dot = () => h('span.dot', { 'aria-hidden': 'true' });
  const shuffle = h('button.iconbtn.t-side', { type: 'button', 'aria-label': 'Shuffle', 'aria-pressed': 'false', on: { click: () => player.setShuffle(!player.state()?.shuffle).catch(errorToast) } }, icon('shuffle'), dot());
  const prev = h('button.iconbtn', { type: 'button', class: small ? '' : 't-skip', 'aria-label': 'Previous', on: { click: () => player.previous().catch(errorToast) } }, icon('skip-prev'));
  const playIcon = icon('play');
  const play = h('button.playbtn', { type: 'button', class: small ? 'sm' : '', 'aria-label': 'Play', on: { click: () => player.toggle().catch(errorToast) } }, playIcon);
  const next = h('button.iconbtn', { type: 'button', class: small ? '' : 't-skip', 'aria-label': 'Next', on: { click: () => player.next().catch(errorToast) } }, icon('skip-next'));
  const repIcon = icon('repeat');
  const repeat = h('button.iconbtn.t-side', { type: 'button', 'aria-label': 'Repeat: off', on: { click: () => player.cycleRepeat().catch(errorToast) } }, repIcon, dot());
  const el = h('div.transport', { class: small ? 'sm' : '' }, shuffle, prev, play, next, repeat);
  function paint(s = player.state()) {
    const playing = !!s?.isPlaying;
    setIcon(playIcon, playing ? 'pause' : 'play');
    play.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    shuffle.classList.toggle('on', !!s?.shuffle);
    shuffle.setAttribute('aria-pressed', String(!!s?.shuffle));
    const r = s?.repeat || 'off';
    repeat.classList.toggle('on', r !== 'off');
    setIcon(repIcon, r === 'track' ? 'repeat-one' : 'repeat');
    repeat.setAttribute('aria-label', `Repeat: ${r === 'off' ? 'off' : r === 'track' ? 'one' : 'all'}`);
    const d = s?.disallows || {};
    prev.disabled = !!d.skipping_prev;
    next.disabled = !!d.skipping_next;
  }
  paint();
  const off = bus.on('player:state', paint);
  return { el, destroy: off };
}

export function volumeSlider({ small = false } = {}) {
  const input = h('input.range', { type: 'range', min: 0, max: 100, step: 1, value: 50, 'aria-label': 'Volume', class: small ? 'small' : '' });
  const el = small
    ? h('div.volume.sm', icon('volume-low'), input)
    : h('div.volume', icon('volume-low'), input, icon('volume-high'));
  let last = 0; let timer = 0; let dragging = false;
  const send = () => { last = Date.now(); player.setVolume(Number(input.value)).catch(errorToast); };
  input.addEventListener('input', () => {
    dragging = true;
    setP(input);
    input.setAttribute('aria-valuetext', `Volume ${input.value}`);
    clearTimeout(timer);
    const wait = 200 - (Date.now() - last);
    if (wait <= 0) send(); else timer = setTimeout(send, wait);
  });
  input.addEventListener('change', () => { dragging = false; clearTimeout(timer); send(); });
  function paint(s = player.state()) {
    const d = s?.device;
    el.hidden = !d?.supportsVolume;
    if (!dragging && d?.volume != null) { input.value = d.volume; setP(input); input.setAttribute('aria-valuetext', `Volume ${d.volume}`); }
  }
  paint();
  const off = bus.on('player:state', paint);
  return { el, input, destroy: () => { off(); clearTimeout(timer); } };
}
