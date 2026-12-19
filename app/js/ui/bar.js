// Persistent now-playing bar. Phone/tablet: compact bar (art, title/artist, compact pill,
// play/pause; tap elsewhere opens Now Playing). Desktop: three zones (track, transport +
// scrubber, Up next / volume / pill). Always present after sign-in, so output is one tap away.
import { h, icon, setIcon } from './dom.js';
import { art, libToggle, trackLib } from './rows.js';
import { errorToast } from './toast.js';
import { names } from './format.js';
import { outputPill } from './pill.js';
import { scrubber, transportButtons, volumeSlider } from './controls.js';
import { trackForLibrary } from '../views/nowplaying.js';
import * as router from '../router.js';
import * as player from '../player.js';
import * as bus from '../bus.js';

export function mountBar(root) {
  // ---- phone / tablet ----
  const pArt = h('span');
  const pT = h('div.t');
  const pS = h('div.s');
  const progress = h('span');
  const playIcon = icon('play');
  const pPlay = h('button.iconbtn', { type: 'button', 'aria-label': 'Play', on: { click: (e) => { e.stopPropagation(); player.toggle().catch(errorToast); } } }, playIcon);
  const pPill = outputPill({ compact: true });
  const npIn = h('div.npbar-in', pArt, h('div.txt', pT, pS), pPill.el, pPlay);
  const npbar = h('div.npbar', { role: 'region', 'aria-label': 'Now playing', id: 'np-skip', tabindex: '-1' },
    h('div.np-progress', { 'aria-hidden': 'true' }, progress), npIn);
  npIn.addEventListener('click', () => router.openNowPlaying());

  // ---- desktop ----
  const dArt = h('span');
  const dT = h('div.t');
  const dS = h('div.s');
  const dLib = h('span');
  const transport = transportButtons({ small: true });
  const scrub = scrubber({ inline: true });
  const vol = volumeSlider({ small: true });
  const dPill = outputPill();
  const queueBtn = h('a.iconbtn', { href: '#/queue', 'aria-label': 'Up next' }, icon('queue'));
  const openNp = () => router.openNowPlaying();
  const dbar = h('div.dbar', { role: 'region', 'aria-label': 'Player controls', id: 'np-skip-d', tabindex: '-1' },
    h('div.db-l', dArt, h('div.txt', { on: { click: openNp } }, dT, dS), dLib),
    h('div.db-c', transport.el, scrub.el),
    h('div.db-r', queueBtn, vol.el, dPill.el));
  dArt.addEventListener('click', openNp);

  root.replaceChildren(npbar, dbar);
  let lastId;
  function paint(s = player.state()) {
    const it = s?.item;
    npbar.classList.toggle('idle', !it);
    dbar.classList.toggle('idle', !it);
    document.documentElement.classList.toggle('is-playing', !!s?.isPlaying);
    setIcon(playIcon, s?.isPlaying ? 'pause' : 'play');
    pPlay.setAttribute('aria-label', s?.isPlaying ? 'Pause' : 'Play');
    pPlay.hidden = !it;
    if ((it?.id || null) !== lastId) {
      lastId = it?.id || null;
      pArt.replaceChildren(it ? art(it.album?.imgS, { label: '' }) : '');
      dArt.replaceChildren(it ? art(it.album?.imgS || it.album?.img, { label: '' }) : '');
      pT.textContent = it ? it.name : 'Nothing playing';
      pS.textContent = it ? names(it.artists) : '';
      pS.hidden = !it;
      dT.textContent = it ? it.name : 'Nothing playing';
      dS.textContent = it ? [names(it.artists), it.album?.name].filter(Boolean).join(' · ') : '';
      dLib.replaceChildren(it?.id ? libToggle({ ...trackLib(trackForLibrary(it)), name: it.name }) : '');
      dLib.firstElementChild?.classList.add('sm');
    }
    tick();
  }
  function tick() {
    const s = player.state();
    const dur = s?.item?.dur || 0;
    progress.style.width = dur ? `${Math.min(100, (player.position() / dur) * 100)}%` : '0';
  }
  bus.on('player:state', paint);
  bus.on('library:changed', () => { lastId = undefined; paint(); });
  setInterval(() => { if (!document.hidden && player.state()?.isPlaying) tick(); }, 1000);
  paint();
}
