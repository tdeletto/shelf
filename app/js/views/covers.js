// Album covers: the tilted carousel for browsing saved albums. Phone: a full screen; desktop: the pane.
// Only the covers in view exist (a small recycled pool), and only their transforms change per frame,
// so cost doesn't grow with the library. One number, `pos`, drives everything: covers sit at i - pos.
import { h, icon } from '../ui/dom.js';
import { screen } from '../ui/screen.js';
import { emptyState, centered, artistLinks, albumMenu } from '../ui/rows.js';
import { plural } from '../ui/format.js';
import { errorToast } from '../ui/toast.js';
import { trackList } from './liner.js';
import { hintOf } from './common.js';
import { getSort, sectionOf, sortButton } from './albums.js';
import { setPref } from '../config.js';
import * as library from '../library.js';
import * as player from '../player.js';
import * as router from '../router.js';
import * as bus from '../bus.js';

const TILT = 66;           // degrees a side cover turns away
// Positions as fractions of the cover size: first side cover, each one after it, and how far back they sit.
const GAP = 0.6; const STEP = 0.2; const BACK = 0.55;
const MAX_SIDE = 10;       // covers kept on each side at most
const FAST = 25;           // covers per second above which artwork isn't requested
let lastId = null;         // where the user left off, for this session

// Artwork that failed to load, and when: not asked for again for a while (draw() runs every frame).
const failed = new Map();
const RETRY_MS = 60_000;
addEventListener('online', () => failed.clear());

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function covers(ctx) {
  const inPane = ctx.desktop && ctx.slot === 'pane';
  const listBtn = h('button.iconbtn.list-view', { type: 'button', 'aria-label': 'Show as a list', on: { click: () => {
    setPref('albumView', 'list');
    if (history.state?.from?.hash === '#/albums') router.back(); else router.navigate('#/albums', { replace: true });
  } } }, icon('list'));
  const { scroll } = screen(ctx, { title: 'Albums', right: [sortButton(), listBtn] });
  scroll.classList.add('covers');

  let items = [];
  let sort = getSort();
  let pos = 0;             // where the row is now (fractional)
  let target = 0;          // where it is heading
  let at = -1;             // index of the album shown as current
  let frame = 0; let then = 0; let speed = 0;
  let size = 240; let side = 4;
  let slots = [];
  let flipped = null;
  let drag = null;
  let buzz = false; let buzzedAt = 0;

  // ---------- elements ----------
  const sect = h('p.cv-sect', { 'aria-hidden': 'true' });
  const row = h('div.cv-row', { 'aria-hidden': 'true' });
  const stage = h('div.cv-stage', { tabindex: '0', role: 'group', 'aria-label': 'Album covers. Left and right arrow keys move, Enter shows the songs.', dataset: { autofocus: '' } }, row);
  const title = h('a.cv-title', { href: '#/albums' });
  const artist = h('p.cv-artist');
  const meta = h('p.cv-meta');
  const live = h('p.vh', { role: 'status' });
  const playIcon = icon('play');
  const playText = h('span', 'Play');
  const playBtn = h('button.btn.solid.cv-play', { type: 'button', on: { click: () => playAlbum() } }, playIcon, playText);
  const songsBtn = h('button.btn.outline.cv-songs', { type: 'button', 'aria-expanded': 'false', on: { click: () => flip() } }, icon('song'), 'Songs');
  const luckyBtn = h('button.iconbtn.cv-lucky', { type: 'button', 'aria-label': 'Pick a random album', title: 'Pick a random album', on: { click: () => lucky() } }, icon('dice'));
  const scrub = h('input.range.cv-scrub', { type: 'range', min: '0', max: '0', step: '1', value: '0', 'aria-label': 'Position in albums' });
  const body = h('div.cv', inPane ? h('h1.vh', { tabindex: '-1' }, 'Album covers') : null, sect, stage,
    h('div.cv-info', title, artist, meta), h('div.cv-actions', playBtn, songsBtn, luckyBtn), scrub, live);

  // ---------- artwork: small first, sharper once the row slows ----------
  function show(slot, url, rank) {
    if (!url || slot.rank >= rank || slot.wanted >= rank) return;
    if (failed.has(url)) { if (Date.now() - failed.get(url) < RETRY_MS) return; failed.delete(url); }
    slot.wanted = rank;
    const { i } = slot; const a = items[i];
    const img = h('img', { alt: '', referrerpolicy: 'no-referrer', draggable: 'false' });
    img.decoding = 'async';
    slot.loading.push(img);
    img.src = url;
    img.decode().then(() => {
      if (slot.i !== i || items[i] !== a || slot.rank >= rank) return;
      slot.rank = rank;
      slot.el.replaceChildren(img);
    }).catch(() => {
      if (slot.i !== i || items[i] !== a) return; // cancelled because it scrolled past
      failed.set(url, Date.now());
      if (slot.wanted === rank) slot.wanted = slot.rank;
    });
  }
  function dress(slot) {
    const a = items[slot.i];
    if (!a || speed > FAST) return;
    show(slot, a.imgS || a.img, 1);
    if (speed > 6) return;
    show(slot, a.img || a.imgL, 2);
    if (slot.i === Math.round(target) && size * devicePixelRatio > 330) show(slot, a.imgL, 3);
  }
  function assign(slot, i) {
    if (slot.i === i) return;
    for (const im of slot.loading) if (!im.complete) im.src = ''; // scrolled past: stop the download
    Object.assign(slot, { i, rank: 0, wanted: 0, loading: [] });
    const a = items[i];
    slot.el.hidden = !a;
    slot.el.dataset.i = i;
    if (a) slot.el.replaceChildren(h('span', a.name));
  }

  // ---------- layout ----------
  function measure() {
    const w = stage.clientWidth; const hgt = stage.clientHeight;
    if (!w || !hgt) return;
    size = Math.round(clamp(Math.min(w * 0.58, hgt * 0.86), 96, 380));
    stage.style.setProperty('--cv', `${size}px`);
    side = clamp(Math.ceil((w / 2 - size * GAP) / (size * STEP)) + 2, 2, MAX_SIDE);
    const n = side * 2 + 1;
    if (slots.length !== n) {
      slots = Array.from({ length: n }, () => ({ el: h('div.cv-c', { hidden: true }), i: null, rank: 0, wanted: 0, loading: [] }));
      row.replaceChildren(...slots.map((s) => s.el));
      at = -1; // the new pool needs its current cover marked
    }
    draw();
    if (pos === target && !drag) settled();
    hideFront();
  }
  /** While songs show, the cover they belong to is hidden (the pool may have been rebuilt or re-sorted). */
  function hideFront() {
    if (!flipped) return;
    flipped.front = slots.find((s) => s.i === at)?.el;
    for (const s of slots) s.el.style.visibility = s.el === flipped.front ? 'hidden' : '';
  }
  function draw() {
    const n = slots.length;
    if (!n || !items.length) return;
    const mid = Math.round(pos);
    for (let i = mid - side; i <= mid + side; i++) {
      const slot = slots[((i % n) + n) % n];
      assign(slot, i);
      if (!items[i]) continue;
      dress(slot);
      const d = i - pos;
      const s = clamp(d, -1, 1);
      const x = s * size * GAP + (d - s) * size * STEP;
      slot.el.style.transform = `translate3d(${x.toFixed(2)}px,0,${(-Math.abs(s) * size * BACK).toFixed(2)}px) rotateY(${(-s * TILT).toFixed(2)}deg)`;
      const z = String(100 - Math.abs(i - mid));
      if (slot.z !== z) { slot.z = z; slot.el.style.zIndex = z; }
    }
    if (mid !== at) setCurrent(clamp(mid, 0, items.length - 1));
  }
  function setCurrent(i) {
    if (i === at) return;
    at = i;
    const a = items[i];
    slots.forEach((s) => s.el.classList.toggle('on', s.i === i));
    lastId = a.id;
    title.textContent = a.name; title.title = a.name; title.href = `#/album/${a.id}`;
    artist.textContent = a.artists.map((x) => x.name).join(', ');
    meta.textContent = [a.year, a.total ? plural(a.total, 'song') : ''].filter(Boolean).join(' · ');
    sect.textContent = sectionOf(sort, a);
    scrub.value = String(i);
    scrub.style.setProperty('--p', `${items.length > 1 ? (i / (items.length - 1)) * 100 : 0}%`);
    scrub.setAttribute('aria-valuetext', `${a.name}, ${artist.textContent}, ${i + 1} of ${items.length}`);
    paintPlay();
    const now = performance.now();
    if (buzz && now - buzzedAt > 45) { buzzedAt = now; navigator.vibrate?.(3); } // a tick per cover, like a wheel
  }
  function settled() {
    speed = 0; buzz = false;
    slots.forEach(dress);
    const a = items[at];
    if (!a) return;
    artist.replaceChildren(...artistLinks(a.artists));
    if (stage.contains(document.activeElement)) live.textContent = `${a.name}, ${a.artists.map((x) => x.name).join(', ')}`;
  }

  // ---------- motion ----------
  // Glide: speed falls in proportion to the distance left, and the row firms up over the last few covers.
  function tick(now) {
    frame = 0;
    const dt = Math.min(0.05, (now - then) / 1000); then = now;
    if (!drag?.moved) {
      const left = target - pos;
      const tau = 0.13 + 0.27 * Math.min(1, Math.abs(left) / 3);
      const next = Math.abs(left) < 0.002 ? target : target - left * Math.exp(-dt / tau);
      speed = dt ? Math.abs(next - pos) / dt : speed;
      pos = next;
    }
    draw();
    if (pos !== target && !drag?.moved) run(); else if (!drag?.moved) settled();
  }
  function run() { if (!frame) { if (!running()) then = performance.now(); frame = requestAnimationFrame(tick); } }
  const running = () => performance.now() - then < 60;
  function goTo(i, { jump = false } = {}) {
    if (!items.length) return;
    if (flipped) unflip(true);
    target = clamp(i, 0, items.length - 1);
    if (jump || reduced()) { pos = target; draw(); settled(); return; }
    run();
  }
  const step = (n) => goTo(Math.round(target) + n);
  function lucky() {
    if (items.length < 2) return;
    let i; do i = Math.floor(Math.random() * items.length); while (i === at);
    // Spin past a couple of dozen covers however far away it is.
    if (Math.abs(i - pos) > 24) pos = clamp(i + (i > pos ? -24 : 24), 0, items.length - 1);
    goTo(i);
    live.textContent = `${items[i].name}, ${items[i].artists.map((x) => x.name).join(', ')}`;
  }

  // ---------- pointer: drag, flick, tap, wheel ----------
  let hold = 0; // long-press timer: touch browsers don't reliably send contextmenu here
  stage.addEventListener('pointerdown', (e) => {
    if (e.button || flipped || !items.length) return;
    cancelAnimationFrame(frame); frame = 0;
    const caught = Math.abs(target - pos) > 0.3; // a touch on a moving row stops it
    drag = { id: e.pointerId, x: e.clientX, from: pos, moved: false, caught, hit: e.target.closest('.cv-c'), trail: [[e.timeStamp, e.clientX]] };
    buzz = e.pointerType === 'touch' && !reduced();
    clearTimeout(hold);
    if (e.pointerType === 'touch' && drag.hit && !caught) hold = setTimeout(() => { if (drag && !drag.moved) { if (!reduced()) navigator.vibrate?.(4); openMenu(Number(drag.hit.dataset.i)); } }, 500);
  });
  stage.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!drag.moved) {
      if (Math.abs(dx) < 6) return;
      drag.moved = true; drag.x = e.clientX; // no jump when the drag starts
      stage.setPointerCapture(e.pointerId);
      stage.classList.add('dragging');
      return;
    }
    drag.trail.push([e.timeStamp, e.clientX]);
    while (drag.trail.length > 2 && e.timeStamp - drag.trail[0][0] > 90) drag.trail.shift();
    let p = drag.from - dx / (size * 0.42);
    const end = items.length - 1;
    if (p < 0) p *= 0.3; else if (p > end) p = end + (p - end) * 0.3; // soft ends
    const [t0, x0] = drag.trail[0];
    speed = Math.abs(e.clientX - x0) / (size * 0.42) / Math.max(0.016, (e.timeStamp - t0) / 1000);
    pos = p;
    run();
  });
  const release = (e) => {
    clearTimeout(hold);
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    stage.classList.remove('dragging');
    if (d.moved) {
      const [t0, x0] = d.trail[0];
      const dt = (e.timeStamp - d.trail[d.trail.length - 1][0] > 60) ? 0 : (e.timeStamp - t0) / 1000; // held still first: no fling
      const v = dt > 0.008 ? clamp(-(e.clientX - x0) / (size * 0.42) / dt, -60, 60) : 0;
      goTo(Math.round(pos + v * 0.4));
      return;
    }
    if (e.type === 'pointercancel' || d.caught || !d.hit) { goTo(Math.round(pos)); return; }
    const i = Number(d.hit.dataset.i);
    if (i === Math.round(target)) { goTo(i); flip(); } else goTo(i);
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);
  let wheelTimer = 0;
  stage.addEventListener('wheel', (e) => {
    if (flipped || e.ctrlKey || !items.length) return;
    e.preventDefault();
    const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 33 : 1);
    target = clamp(target + clamp(d / 100, -3, 3), 0, items.length - 1);
    if (reduced()) pos = target;
    run();
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(() => goTo(Math.round(target)), 110);
  }, { passive: false });
  function openMenu(i) {
    const a = items[i];
    drag = null; clearTimeout(hold); stage.classList.remove('dragging'); goTo(a ? i : Math.round(pos));
    if (a) albumMenu({ id: a.id, uri: a.uri, name: a.name, artists: a.artists });
  }
  stage.addEventListener('contextmenu', (e) => {
    if (flipped) return;
    e.preventDefault();
    if (document.querySelector('dialog[open]')) return; // the hold timer already opened it
    const c = e.target.closest('.cv-c');
    openMenu(c ? Number(c.dataset.i) : at);
  });
  scrub.addEventListener('input', () => { buzz = !reduced() && matchMedia('(pointer: coarse)').matches; goTo(Number(scrub.value)); });

  // ---------- keyboard ----------
  let typed = ''; let typedAt = 0;
  body.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const done = () => { e.preventDefault(); e.stopPropagation(); };
    if (flipped) {
      if (['Escape', 'Backspace', 'ArrowLeft'].includes(e.key)) { done(); unflip(); }
      return;
    }
    if (e.target !== stage || e.shiftKey) return;
    const to = { ArrowRight: () => step(1), ArrowLeft: () => step(-1), PageDown: () => step(10), PageUp: () => step(-10), Home: () => goTo(0), End: () => goTo(items.length - 1), Enter: () => flip() }[e.key];
    if (to) { done(); to(); return; }
    if (e.key.length !== 1 || e.key === ' ' || e.key === '/' || e.key === '?') return;
    const now = performance.now();
    typed = now - typedAt > 800 ? e.key : typed + e.key; typedAt = now;
    const q = typed.toLowerCase();
    const i = items.findIndex((a) => library.sortKey(a.name).toLowerCase().startsWith(q));
    if (i >= 0) { done(); goTo(i); }
  });

  // ---------- the back of the cover: its songs ----------
  const spin = (el, from, to, ms, easing) => (reduced() ? Promise.resolve() : el.animate(
    [{ transform: `perspective(900px) rotateY(${from}deg)` }, { transform: `perspective(900px) rotateY(${to}deg)` }], { duration: ms, easing, fill: 'both' }).finished.catch(() => {}));
  async function flip() {
    if (flipped) { unflip(); return; }
    const a = items[Math.round(target)];
    if (!a) return;
    if (pos !== target) goTo(target, { jump: true });
    const tracks = library.albumTracks(a.id);
    const list = h('div.cv-tracks');
    const back = h('div.cv-back', { role: 'group', 'aria-label': `Songs on ${a.name}` },
      h('div.cv-back-h', h('p', a.name), h('button.iconbtn', { type: 'button', 'aria-label': 'Close songs', on: { click: () => unflip() } }, icon('close'))), list);
    const tl = trackList({ ctx, scroller: list, label: `Songs on ${a.name}`, onPlay: (i) => player.playContext(a.uri, { offsetUri: tracks[i].uri, item: hintOf({ ...tracks[i], albumId: a.id }) }).catch(errorToast) });
    tl.set(tracks.map((t, i) => ({ t, number: t.no || i + 1, disc: tracks[tracks.length - 1].disc > 1 && (i === 0 || tracks[i - 1].disc !== t.disc) ? t.disc : null })));
    list.append(tracks.length ? tl.el : h('p.note', 'Open the album to see its songs.'));
    const front = slots.find((s) => s.i === at)?.el;
    const mine = { back, front, tl };
    flipped = mine;
    songsBtn.setAttribute('aria-expanded', 'true');
    stage.classList.add('flipped');
    const img = front?.firstElementChild;
    if (img) await spin(img, 0, 90, 130, 'ease-in');
    if (flipped !== mine) return;
    if (front) front.style.visibility = 'hidden';
    stage.append(back);
    (tracks.length ? tl.el : back.querySelector('button')).focus({ preventScroll: true });
    spin(back, -90, 0, 210, 'cubic-bezier(.2,.8,.2,1)');
  }
  async function unflip(now = false) {
    const f = flipped;
    if (!f) return;
    flipped = null;
    const had = body.contains(document.activeElement) && f.back.contains(document.activeElement);
    songsBtn.setAttribute('aria-expanded', 'false');
    stage.classList.remove('flipped');
    if (!now && f.back.isConnected) await spin(f.back, 0, -90, 120, 'ease-in');
    f.back.remove();
    if (f.front) {
      f.front.style.visibility = '';
      const img = f.front.firstElementChild;
      if (img) { img.getAnimations().forEach((x) => x.cancel()); if (!now) spin(img, 90, 0, 180, 'cubic-bezier(.2,.8,.2,1)').then(() => img.getAnimations().forEach((x) => x.cancel())); }
    }
    if (had) stage.focus({ preventScroll: true });
  }

  // ---------- playing ----------
  const isThis = () => !!items[at] && player.state()?.contextUri === items[at].uri;
  let shownPlay = null;
  function paintPlay() {
    const on = isThis() && player.state().isPlaying;
    body.classList.toggle('cv-playing', isThis());
    if (shownPlay === on) return;
    shownPlay = on;
    playIcon.firstElementChild.setAttribute('href', `icons.svg#${on ? 'pause' : 'play'}`);
    playText.textContent = on ? 'Pause' : 'Play';
  }
  function playAlbum() {
    const a = items[Math.round(target)];
    if (!a) return;
    if (isThis()) { player.toggle().catch(errorToast); return; }
    const first = library.albumTracks(a.id)[0];
    player.playContext(a.uri, { offsetUri: first?.uri, item: first ? hintOf({ ...first, albumId: a.id }) : undefined }).catch(errorToast);
  }

  // ---------- data ----------
  function load() {
    const next = library.albums(getSort());
    if (next.length && next === items && sort === getSort()) return; // when empty, the message depends on the sync
    const keep = items[at]?.id || lastId || library.getTrack(player.state()?.item?.id)?.albumId;
    if (flipped && !next.some((a) => a.id === items[at]?.id)) unflip(true);
    sort = getSort(); items = next;
    if (!items.length) {
      if (library.hasData() && !library.syncing()) centered(scroll, emptyState({ icon: 'album', title: 'No saved albums', body: 'Albums you save show up here. Find one with Search and tap Add.', action: { label: 'Search Spotify', href: '#/search' } }));
      else { scroll.classList.remove('center'); scroll.replaceChildren(h('p.sync-line', { role: 'status' }, library.progressText())); }
      return;
    }
    if (body.parentNode !== scroll) { scroll.classList.remove('center'); scroll.replaceChildren(body); }
    scrub.max = String(items.length - 1);
    slots.forEach((s) => { s.i = null; });
    const was = at;
    at = -1;
    const found = items.findIndex((a) => a.id === keep);
    pos = target = found >= 0 ? found : clamp(was, 0, items.length - 1); // removed: stay about here
    measure(); draw(); settled(); hideFront();
  }
  const ro = new ResizeObserver(measure);
  ro.observe(stage);
  load();
  const offs = [
    bus.on('library:changed', load), bus.on('library:sync-end', load), bus.on('albums:sort', load),
    bus.on('library:progress', () => { const l = scroll.querySelector('.sync-line'); if (l) l.textContent = library.progressText(); }),
    bus.on('player:state', () => { paintPlay(); }),
    bus.on('player:state', (() => { let k; return (s) => { if (s?.item?.id !== k) { k = s?.item?.id; flipped?.tl.refresh(); } }; })()),
  ];
  return () => { offs.forEach((o) => o()); ro.disconnect(); cancelAnimationFrame(frame); clearTimeout(wheelTimer); clearTimeout(hold); };
}
