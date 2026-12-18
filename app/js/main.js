// Boot: mock switch, sign-in callback, routes, global keys, service worker.
import { LS, isMock } from './config.js';
import * as auth from './auth.js';
import * as bus from './bus.js';
import * as router from './router.js';
import * as library from './library.js';
import * as player from './player.js';
import * as sdk from './sdk.js';
import { toast, errorToast } from './ui/toast.js';
import { mountMiniPlayer } from './ui/miniplayer.js';
import { openDevicePicker } from './views/devices.js';
import { NOTICE_KEY } from './views/setup.js';
import './ui/install.js';

// ---- mock mode (?mock=1 turns it on and remembers it, ?mock=0 turns it off) ----
const params = new URLSearchParams(location.search);
if (params.get('mock') === '1') localStorage.setItem(LS.mock, '1');
if (params.get('mock') === '0') localStorage.removeItem(LS.mock);
if (isMock()) {
  const mock = await import('./mock/mock.js');
  mock.install({ fault: params.get('fault') });
  document.documentElement.classList.add('is-mock');
}
if (params.has('mock') || params.has('fault')) {
  params.delete('mock'); params.delete('fault');
  history.replaceState(null, '', location.pathname + (params.toString() ? `?${params}` : '') + location.hash);
}

// ---- finish sign-in if Spotify redirected back here ----
const redirect = await auth.handleRedirect();
if (redirect.error) sessionStorage.setItem(NOTICE_KEY, redirect.error);

// ---- routes (views load on demand) ----
const v = (name) => () => import(`./views/${name}.js`);
router.route('/', v('home'));
router.route('/artists', v('artists'));
router.route('/artist/:id', v('artist'));
router.route('/albums', v('albums'));
router.route('/album/:id', v('album'));
router.route('/songs', v('songs'));
router.route('/genres', v('genres'));
router.route('/genre/:name', v('genre'));
router.route('/playlists', v('playlists'));
router.route('/playlist/:id', v('playlist'));
router.route('/search', v('search'));
router.route('/now', v('nowplaying'));
router.route('/settings', v('settings'));
router.route('/setup', v('setup'));

const ready = () => !!auth.getClientId() && auth.isSignedIn();
let started = false;
async function startSession() {
  if (started || !ready()) return;
  started = true;
  auth.scheduleRefresh();
  await library.load().catch(() => false);
  library.syncIfStale()?.catch(errorToast);
  player.start();
  sdk.start();
}
await startSession();

mountMiniPlayer(document.getElementById('miniplayer'));
document.getElementById('back-btn').addEventListener('click', () => router.back());
router.start(document.getElementById('main'), {
  guard: (path) => {
    if (ready()) { startSession(); return null; }
    return path === '/setup' ? null : '/setup';
  },
});

// ---- app-wide events ----
bus.on('auth:required', () => {
  started = false;
  player.stop();
  sdk.stop();
  sessionStorage.setItem(NOTICE_KEY, 'Your Spotify session has ended. Please sign in again.');
  router.go('#/setup');
});
bus.on('auth:signed-out', () => { started = false; });
bus.on('player:need-device', (d) => openDevicePicker(d));
bus.on('toast', ({ message, kind }) => toast(message, { kind }));
let lastPlayerError = '';
bus.on('player:error', (e) => {
  if (e.message === lastPlayerError) return; // don't repeat the same polling error
  lastPlayerError = e.message;
  if (e.code !== 'OFFLINE') errorToast(e);
});
bus.on('player:state', () => { lastPlayerError = ''; });
bus.on('api:quota', ({ blocked }) => { if (blocked) toast('Some features are temporarily unavailable: the app reached its Spotify request quota. See Settings.', { kind: 'error', timeout: 10000 }); });
const banner = document.getElementById('banner');
const setOffline = (off) => { document.body.classList.toggle('is-offline', off); banner.hidden = !off; };
bus.on('net:offline', () => setOffline(true));
bus.on('net:online', () => setOffline(false));
addEventListener('offline', () => setOffline(true));
addEventListener('online', () => { setOffline(false); if (ready()) player.refresh(); });
if (!navigator.onLine) setOffline(true);
document.addEventListener('visibilitychange', () => { if (!document.hidden && ready()) library.syncIfStale()?.catch(errorToast); });

// ---- keyboard ----
const typing = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
function moveInNav(delta) {
  const active = document.activeElement;
  const nav = active?.closest('[data-nav]') || document.querySelector('#main [data-nav]');
  if (!nav) {
    const vl = document.querySelector('#main .vlist');
    if (vl) { vl.querySelector('.vrow a, .vrow button')?.focus(); return true; }
    return false;
  }
  const rows = [...nav.querySelectorAll('.row-main')];
  if (!rows.length) return false;
  const i = rows.indexOf(active);
  rows[i < 0 ? 0 : Math.max(0, Math.min(rows.length - 1, i + delta))].focus();
  return true;
}
document.addEventListener('keydown', (e) => {
  if (e.defaultPrevented) return;
  const t = e.target;
  if (document.querySelector('dialog[open]') && e.key !== 'Escape') return;
  if ((e.metaKey || e.ctrlKey) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
    if (typing(t)) return;
    e.preventDefault();
    (e.key === 'ArrowLeft' ? player.previous() : player.next()).catch(errorToast);
    return;
  }
  if (typing(t) || e.metaKey || e.ctrlKey || e.altKey) {
    if (e.key === 'Escape' && typing(t)) t.blur();
    return;
  }
  if (e.key === '/') {
    e.preventDefault();
    if (router.parse().path !== '/search') router.go('#/search');
    else document.getElementById('search-input')?.focus();
  } else if (e.key === ' ' && !t.closest('button, a, summary')) {
    e.preventDefault();
    player.toggle().catch(errorToast);
  } else if (e.key === 'Escape' || e.key === 'Backspace') {
    if (router.parse().path !== '/') { e.preventDefault(); router.back(); }
  } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !t.closest('.vlist')) {
    if (moveInNav(e.key === 'ArrowDown' ? 1 : -1)) e.preventDefault();
  } else if (e.key === 'ArrowRight' && t.matches('a.row-main')) {
    t.click();
  } else if (e.key === 'ArrowLeft' && router.parse().path !== '/') {
    e.preventDefault();
    router.back();
  }
});

// ---- service worker ----
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then((reg) => {
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) {
          toast('A new version of Shelf is ready.', { timeout: 0, action: { label: 'Reload', fn: () => w.postMessage('skipWaiting') } });
        }
      });
    });
  }).catch(() => {});
  // Reload only when an updated worker replaces an existing one (not on first install).
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloading) { reloading = true; location.reload(); } });
}
