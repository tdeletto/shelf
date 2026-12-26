// Boot: theme, mock switch, sign-in callback, routes, bar, global keys, live region, service worker.
import { LS, isMock, prefs } from './config.js';
import * as theme from './theme.js';
import * as auth from './auth.js';
import * as bus from './bus.js';
import * as router from './router.js';
import * as library from './library.js';
import * as player from './player.js';
import { installGestures } from './ui/gestures.js';
import * as sdk from './sdk.js';
import { h } from './ui/dom.js';
import { toast, errorToast } from './ui/toast.js';
import { openSheet } from './ui/sheet.js';
import { mountBar } from './ui/bar.js';
import { toggleWithToast, trackLib } from './ui/rows.js';
import { openDevicePicker } from './views/devices.js';
import { trackForLibrary } from './views/nowplaying.js';
import { NOTICE_KEY, setNotice } from './views/setup.js';
import './ui/install.js';

theme.apply();

// ---- mock mode (?mock=1 turns it on and remembers it, ?mock=0 turns it off) ----
const params = new URLSearchParams(location.search);
if (params.get('mock') === '1') localStorage.setItem(LS.mock, '1');
if (params.get('mock') === '0') localStorage.removeItem(LS.mock);
if (isMock()) {
  // Mock files are left out of the deployed site and the offline cache (dev only).
  const mock = await import('./mock/mock.js').catch(() => null);
  if (mock) {
    mock.install({ fault: params.get('fault') });
    document.documentElement.classList.add('is-mock');
  } else localStorage.removeItem(LS.mock);
}
if (params.has('mock') || params.has('fault')) {
  params.delete('mock'); params.delete('fault');
  history.replaceState(null, '', location.pathname + (params.toString() ? `?${params}` : '') + location.hash);
}

// ---- finish sign-in if Spotify redirected back here ----
const redirect = await auth.handleRedirect();
if (redirect.error) setNotice(redirect.code || 'failed', redirect.error);

// ---- routes (views load on demand) ----
const v = (name) => () => import(`./views/${name}.js`);
const music = () => ({ label: 'Music', hash: '#/' });
router.route('/', v('home'));
router.route('/artists', v('artists'), { back: music });
router.route('/albums', v('albums'), { back: music });
router.route('/covers', v('covers'), { area: 'pane', back: () => ({ label: 'Albums', hash: '#/albums' }) });
const LISTS = { artists: 'Artists', songs: 'Songs', playlists: 'Playlists', genres: 'Genres', albums: 'Albums' };
router.route('/covers/:kind', v('covers'), { area: 'pane', back: (p) => ({ label: LISTS[p.kind] || 'Albums', hash: LISTS[p.kind] ? `#/${p.kind}` : '#/albums' }) });
router.route('/songs', v('songs'), { back: music });
router.route('/playlists', v('playlists'), { back: music });
router.route('/genres', v('genres'), { back: music });
router.route('/genre/:name', v('genre'), { back: () => ({ label: 'Genres', hash: '#/genres' }) });
router.route('/search', v('search'), { back: music });
router.route('/settings', v('settings'), { back: music });
router.route('/artist/:id', v('artist'), { area: 'pane', back: () => ({ label: 'Artists', hash: '#/artists' }) });
router.route('/artist/:id/songs', v('artist-songs'), { area: 'pane', back: (p) => ({ label: library.getArtist(p.id)?.name || 'Artist', hash: `#/artist/${p.id}` }) });
const artistBack = (p) => ({ label: library.getArtist(p.id)?.name || 'Artist', hash: `#/artist/${p.id}` });
router.route('/artist/:id/releases', v('artist-releases'), { area: 'pane', back: artistBack });
router.route('/artist/:id/more', v('artist-releases'), { area: 'pane', back: artistBack }); // old hash (v1.3 "More on Spotify")
router.route('/artist/:id/popular', v('artist-popular'), { area: 'pane', back: artistBack });
router.route('/track/:id', v('song'), { area: 'pane', back: () => ({ label: 'Songs', hash: '#/songs' }) });
router.route('/album/:id', v('album'), { area: 'pane', back: () => ({ label: 'Albums', hash: '#/albums' }) });
router.route('/playlist/:id', v('playlist'), { area: 'pane', back: () => ({ label: 'Playlists', hash: '#/playlists' }) });
router.route('/now', v('nowplaying'), { area: 'np', back: music });
router.route('/queue', v('queue'), { area: 'np', back: () => ({ label: 'Now Playing', hash: '#/now' }) });
router.route('/setup', v('setup'), { bare: true });

const ready = () => !!auth.getClientId() && auth.isSignedIn();
let started = false;
async function startSession() {
  if (started || !ready()) return;
  started = true;
  auth.scheduleRefresh();
  await library.load().catch(() => false);
  library.syncIfStale()?.catch(errorToast);
  player.start();
  await sdk.start();
  promptForSdkScopes();
}
// An older grant lacks the scopes the browser player needs: ask once (per missing set), calmly.
// Settings keeps a Reconnect button for later.
function promptForSdkScopes() {
  if (!sdk.needsReconnect() || !auth.missingSdkScopes().length) return;
  const key = auth.missingSdkScopes().join(' ');
  if (localStorage.getItem('shelf.scopePrompt') === key) return;
  localStorage.setItem('shelf.scopePrompt', key);
  toast('Shelf needs one more permission to play in this browser.', { timeout: 0, action: { label: 'Reconnect Spotify', fn: () => auth.signIn(location.hash || '#/') } });
}
await startSession();

mountBar(document.getElementById('bar'));
router.start({
  app: document.getElementById('app'),
  menu: document.getElementById('menu'),
  pane: document.getElementById('pane'),
  layer: document.getElementById('np-layer'),
}, {
  guard: (path) => {
    if (ready()) { startSession(); return null; }
    return path === '/setup' ? null : '#/setup';
  },
});
installGestures(document.getElementById('np-layer'));

// ---- app-wide events ----
bus.on('auth:required', () => {
  started = false;
  player.stop();
  sdk.stop();
  setNotice('session-ended');
  router.navigate('#/setup', { replace: true });
});
bus.on('auth:signed-out', () => { started = false; });
bus.on('player:need-device', (d) => openDevicePicker(d));
bus.on('toast', ({ message }) => toast(message));
let lastPlayerError = '';
bus.on('player:error', (e) => {
  if (e.message === lastPlayerError) return; // don't repeat the same polling error
  lastPlayerError = e.message;
  if (e.code !== 'OFFLINE') errorToast(e);
});
bus.on('player:state', () => { lastPlayerError = ''; });
bus.on('api:rate-limited', ({ seconds }) => toast(`Spotify is busy. Trying again in ${Math.max(1, Math.round(seconds))} second${Math.round(seconds) === 1 ? '' : 's'}.`));
// Toast only when the screen isn't already showing the calm quota state (no saying it twice).
bus.on('api:quota', ({ blocked }) => {
  if (!blocked) return;
  setTimeout(() => {
    if (document.querySelector('.screen:not(.out-fade):not(.out-back):not(.out-fwd) .quota-state')) return;
    toast('Spotify’s request limit is reached. Your saved library still works; Shelf won’t retry on its own.', { timeout: 8000 });
  }, 300);
});
const setOffline = (off) => {
  const was = document.documentElement.classList.contains('offline');
  document.documentElement.classList.toggle('offline', off);
  if (was !== off) bus.emit('net:changed', off);
};
bus.on('net:offline', () => setOffline(true));
bus.on('net:online', () => setOffline(false));
addEventListener('offline', () => setOffline(true));
addEventListener('online', () => { setOffline(false); if (ready()) player.refresh(); });
if (!navigator.onLine) setOffline(true);
document.addEventListener('visibilitychange', () => { if (!document.hidden && ready()) library.syncIfStale()?.catch(errorToast); });

// ---- live region: "Now playing: X by Y", debounced 1s ----
const live = document.getElementById('live');
let liveTimer = 0;
let liveId = '';
bus.on('player:state', (s) => {
  const it = s?.item;
  if (!it || it.id === liveId) return;
  liveId = it.id;
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => { live.textContent = `Now playing: ${it.name} by ${it.artists.map((a) => a.name).join(', ')}`; }, 1000);
});
document.getElementById('skip-link').addEventListener('click', (e) => {
  e.preventDefault();
  const t = router.isDesktop() ? document.getElementById('np-skip-d') : document.getElementById('np-skip');
  t?.focus();
});

// ---- keyboard map (§4.2) ----
const typing = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) && !(el.type === 'range' || el.type === 'checkbox');
const openNow = () => router.openNowPlaying();
const SHORTCUTS = [
  ['↑ ↓', 'Move the selection'], ['Page Up / Down, Home / End', 'Jump a screen, or to the first or last item'],
  ['Enter or →', 'Open, or play a song'], ['Backspace, Esc or ←', 'Back'], ['Space', 'Play / pause'],
  ['Ctrl/⌘ + → / ←', 'Next or previous track'], ['Ctrl/⌘ + ↑ / ↓', 'Volume up or down'],
  ['Shift + → / ←', 'Seek 10 seconds'], ['/', 'Search'], ['Letters', 'Jump to an item in a list'], ['Shift + O', 'Output picker'],
  ['Shift + N', 'Now Playing'], ['Shift + Q', 'Up next'], ['Shift + S / R', 'Shuffle / repeat'], ['Shift + L', 'Add or remove from library'],
  ['Shift + A', 'Sort albums (on Albums)'], ['?', 'This list'],
];
function showShortcuts() {
  openSheet({ title: 'Keyboard shortcuts', content: h('div.keys', SHORTCUTS.flatMap(([k, d]) => [h('kbd', k), h('span', d)])) });
}
function toggleCurrentInLibrary() {
  const it = player.state()?.item;
  if (!it?.id) return;
  const l = trackLib(trackForLibrary(it));
  toggleWithToast(l.isOn, l.set);
}
document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented) return;
  const t = e.target;
  // Modal sheets handle their own keys (Esc closes). The desktop popover is non-modal: global
  // shortcuts keep working unless focus is inside it.
  if (document.querySelector('dialog.sheet[open]:not(.closing)') || t.closest?.('dialog')) return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && !e.altKey && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
    if (typing(t)) return;
    e.preventDefault();
    if (e.key === 'ArrowLeft') player.previous().catch(errorToast);
    else if (e.key === 'ArrowRight') player.next().catch(errorToast);
    else {
      const vol = player.state()?.device?.volume;
      if (vol != null) player.setVolume(Math.max(0, Math.min(100, vol + (e.key === 'ArrowUp' ? 5 : -5)))).catch(errorToast);
    }
    return;
  }
  if (typing(t)) { if (e.key === 'Escape') t.blur(); return; }
  if (mod || e.altKey) return;
  if (e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    e.preventDefault();
    if (player.state()?.item) player.seek(player.position() + (e.key === 'ArrowRight' ? 10000 : -10000)).catch(errorToast);
    return;
  }
  // Character-key shortcuts (Shift+letters, /, ?) can be switched off in Settings (WCAG 2.1.4).
  // Arrows, Enter, Esc, Backspace and Space on a focused control stay; type-to-jump lives in the
  // lists themselves. Global Space play/pause is a shortcut too, so it goes off with them.
  if (e.key.length === 1 && prefs().shortcuts === false) return;
  const signedIn = ready();
  const inPane = !!t.closest?.('#pane');
  const layerOpen = document.getElementById('np-layer').classList.contains('open');
  switch (e.key) {
    case '/': if (!signedIn) return; e.preventDefault();
      if (router.current().menu.startsWith('#/search')) document.getElementById('search-input')?.focus();
      else router.navigate('#/search');
      return;
    case ' ':
      // On a focused control Space activates it natively; elsewhere it plays or pauses.
      if (!signedIn || t.closest?.('button, a[href], summary, input, select, [role="slider"], [role="switch"], [role="button"], [role="link"], [role="checkbox"], [role="menuitem"], [role="tab"]')) return;
      e.preventDefault(); player.toggle().catch(errorToast); return;
    // Single-key actions are Shift + letter (plain letters are type-to-jump in lists).
    case 'O': if (signedIn && e.shiftKey) { e.preventDefault(); openDevicePicker(); } return;
    case 'N': if (signedIn && e.shiftKey) { e.preventDefault(); openNow(); } return;
    case 'Q': if (signedIn && e.shiftKey) { e.preventDefault(); router.isDesktop() ? router.select('#/queue') : router.navigate('#/queue'); } return;
    case 'S': if (signedIn && e.shiftKey) { e.preventDefault(); player.setShuffle(!player.state()?.shuffle).catch(errorToast); } return;
    case 'R': if (signedIn && e.shiftKey) { e.preventDefault(); player.cycleRepeat().catch(errorToast); } return;
    case 'L': if (signedIn && e.shiftKey) { e.preventDefault(); toggleCurrentInLibrary(); } return;
    case 'A': if (signedIn && e.shiftKey) { const b = document.querySelector('#menu .screen:last-child .sort-btn'); if (b) { e.preventDefault(); b.click(); } } return;
    case '?': e.preventDefault(); showShortcuts(); return;
    case 'Escape': case 'Backspace': case 'ArrowLeft':
      if (!signedIn) return;
      if (e.key === 'ArrowLeft' && t.closest?.('input, [role="slider"]')) return;
      if (router.isDesktop()) {
        if (inPane) { e.preventDefault(); if (!router.restoreNpOpener()) router.focusMenu(); return; }
        if (router.current().menu && router.current().menu !== '#/') { e.preventDefault(); router.menuBack(); }
        return;
      }
      if (layerOpen || location.hash.replace(/\?.*/, '') !== '#/') { e.preventDefault(); router.back(); }
      return;
    case 'ArrowDown': case 'ArrowUp': {
      if (t.closest?.('[role="listbox"], .lb-list')) return;
      const scope = (router.isDesktop() && inPane) ? document.getElementById('pane') : layerOpen ? document.getElementById('np-layer') : document.getElementById('menu');
      const lb = [...scope.querySelectorAll('.screen:not(.out-fwd):not(.out-back):not(.out-fade) :is([role="listbox"], .lb-list [data-primary][tabindex="0"])')][0];
      if (lb) { e.preventDefault(); lb.focus(); }
      return;
    }
    default:
  }
});

// ---- service worker ----
if ('serviceWorker' in navigator) {
  var userAsked = false; // eslint-disable-line no-var -- shared by the toast and controllerchange below
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    // A new version waiting at launch: nothing is playing in this page yet, so switch now
    // (controllerchange below reloads once). Later in a session, offer it instead, so
    // music playing in this browser isn't cut off.
    const launch = performance.now() < 15000;
    const offer = (w) => {
      if (!w || !navigator.serviceWorker.controller) return;
      const playingHere = player.sdkActive() && player.state()?.isPlaying;
      if (launch && performance.now() < 15000 && !playingHere) { w.postMessage('skipWaiting'); return; }
      toast('A new version of Shelf is ready.', { timeout: 0, action: { label: 'Reload', fn: () => { userAsked = true; w.postMessage('skipWaiting'); } } });
    };
    if (reg.waiting) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
    });
    // Installed apps and pinned tabs can stay open for days: look for updates when Shelf comes back into view.
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
  // Reload only when an updated worker replaces an existing one (not on first install).
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  // userAsked: the toast's Reload also reloads a tab that started without a controller (first visit).
  navigator.serviceWorker.addEventListener('controllerchange', () => { if ((hadController || userAsked) && !reloading) { reloading = true; location.reload(); } });
}
export { NOTICE_KEY };
