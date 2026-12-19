// Settings: Appearance, Library, Account, Playback, Spotify app, About (cards, menu style).
import { h, icon } from '../ui/dom.js';
import { screen } from '../ui/screen.js';
import { toast, errorToast } from '../ui/toast.js';
import { attribution, copyText, uriText, DASHBOARD } from '../ui/rows.js';
import { ago } from '../ui/format.js';
import { isMock, LS, redirectUri, prefs, setPref } from '../config.js';
import * as router from '../router.js';
import * as library from '../library.js';
import * as auth from '../auth.js';
import * as api from '../api.js';
import * as sdk from '../sdk.js';
import * as theme from '../theme.js';
import * as install from '../ui/install.js';
import * as session from '../session.js';
import { openSheet } from '../ui/sheet.js';
import * as bus from '../bus.js';

const row = (title, { val = '', cls = '', onClick, href, lead, trail, external } = {}) => {
  const kids = [lead ? icon(lead, 'lead') : null, h('div.txt', h('div.t', title)), val ? h('span.val', val) : null, external ? icon('external', 'chev') : null, trail ? icon(trail, 'chev') : null];
  if (href) return h('a.row', { href, class: cls, ...(external ? { target: '_blank', rel: 'noopener' } : {}) }, kids);
  if (onClick) return h('button.row', { type: 'button', class: cls, on: { click: onClick } }, kids);
  return h('div.row.static', { class: cls }, kids);
};

export default async function settings(ctx) {
  const { scroll } = screen(ctx, { title: 'Settings' });

  // Appearance
  const seg = h('div.seg', { role: 'radiogroup', 'aria-label': 'Appearance' });
  const paintSeg = () => seg.replaceChildren(...[['system', 'Match system', null], ['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']].map(([k, l, ic]) =>
    h('button', { type: 'button', role: 'radio', 'aria-checked': String(theme.get() === k), on: { click: () => { theme.set(k); paintSeg(); } } }, ic ? icon(ic) : null, l)));
  paintSeg();

  // Library
  const lastVal = h('span.val');
  const paintLib = () => { lastVal.textContent = library.syncing() ? 'Updating…' : ago(library.meta()?.lastSync); };
  paintLib();
  const libCard = h('div.card',
    h('div.row.static', h('div.txt', h('div.t', 'Last updated')), lastVal),
    row('Refresh library', { cls: 'accent btn-sync', onClick: () => library.sync().then(() => toast('Library updated')).catch(errorToast) }),
    row('Clear cached library', { onClick: async () => { await library.clear(); api.clearMemoryCache(); (await import('../catalog.js')).clearCatalogCache(); toast('Cached library cleared'); library.sync({ full: true }).catch(errorToast); } }));

  // Quota (only while a request-limit stop is active; never retried automatically)
  const blocks = api.anyQuotaBlock();
  const quotaCard = blocks.length ? [h('h2.sect', 'Request limit'), h('div.card',
    h('p.note.fine-card', 'Spotify’s request limit is reached for some features. Your saved library still works. Shelf won’t retry on its own.'),
    row('Try again now', { cls: 'accent', onClick: () => { api.clearQuotaBlocks(); toast('Shelf will try again when you use those features.'); router.rerender(); } }))] : [];

  // Account (the Personal tier's /me has no email or product, so they aren't shown)
  const m = library.meta();
  const name = m?.displayName || 'Spotify account';
  const avatar = m?.avatar
    ? h('img.avatar', { src: m.avatar, alt: '', decoding: 'async', referrerpolicy: 'no-referrer' })
    : h('span.avatar', { 'aria-hidden': 'true' }, name.slice(0, 1).toUpperCase());
  const doSignOut = async () => { await session.signOut(); toast('Signed out. Shelf’s data on this device was cleared.'); router.navigate('#/setup', { replace: true }); };
  const confirmSignOut = () => {
    const s2 = openSheet({ title: 'Sign out of Shelf?', className: 'confirm', content: [
      h('p.note', 'Your cached library and settings on this device are cleared.'),
      h('div.btn-row',
        h('button.btn.solid.btn-confirm-signout', { type: 'button', on: { click: () => { s2.close(); doSignOut(); } } }, 'Sign out'),
        h('button.btn.outline', { type: 'button', on: { click: () => s2.close() } }, 'Cancel')),
    ] });
  };
  const accountCard = h('div.card',
    h('div.row.static.account', avatar, h('div.txt', h('div.t', name), h('div.s', 'Signed in to Spotify'))),
    h('p.acct-note', 'Playback control needs Spotify Premium on this account. Browsing works without it.'),
    auth.missingScopes().length && !(ctx.desktop && sdk.needsReconnect()) ? row('Reconnect to grant new permissions', { cls: 'accent', onClick: () => auth.signIn('#/settings') }) : null,
    row('Sign out', { trail: 'sign-out', cls: 'btn-signout', onClick: confirmSignOut }));

  // Playback (desktop browser player)
  // Status and advice wrap in full: actionable copy is never truncated.
  const sdkLine = h('div.s.wrap#sdk-status', { role: 'status' });
  const sdkReconnect = row('Reconnect Spotify', { cls: 'accent btn-sdk-reconnect', onClick: () => auth.signIn('#/settings') });
  const paintSdk = () => {
    sdkLine.textContent = sdk.status() === 'ready' ? 'Ready: “This browser” is in the output list' : sdk.errorText() || (sdk.status() === 'loading' ? 'Starting…' : 'Off');
    sdkReconnect.hidden = !sdk.needsReconnect();
  };
  paintSdk();
  const sdkToggle = h('input', { type: 'checkbox', checked: prefs().useBrowserPlayer, 'aria-label': 'Play in this browser' });
  sdkToggle.addEventListener('change', () => {
    setPref('useBrowserPlayer', sdkToggle.checked);
    if (sdkToggle.checked) { localStorage.removeItem(LS.sdkBlocked); sdk.start(); } else sdk.stop();
    setTimeout(paintSdk, 50);
  });
  const playbackCard = ctx.desktop ? [h('h2.sect', 'Playback'), h('div.card', h('label.row.wrap-row', h('div.txt', h('div.t', 'Play in this browser'), sdkLine), sdkToggle), sdkReconnect)] : [];

  // Keyboard: single-key (character) shortcuts can be turned off (WCAG 2.1.4).
  const keysOn = () => prefs().shortcuts !== false;
  const keysSwitch = h('button.row.switch-row#pref-shortcuts', { type: 'button', role: 'switch', 'aria-checked': String(keysOn()), 'aria-labelledby': 'pref-shortcuts-label', 'aria-describedby': 'pref-shortcuts-help', on: { click: () => {
    setPref('shortcuts', !keysOn()); keysSwitch.setAttribute('aria-checked', String(keysOn()));
  } } },
  h('div.txt', h('div.t#pref-shortcuts-label', 'Keyboard shortcuts'), h('div.s.wrap#pref-shortcuts-help', 'Single-key shortcuts like Shift+S and /. Turn off if you use speech input or they get in your way.')),
  h('span.switch', { 'aria-hidden': 'true' }));
  const keysCard = [h('h2.sect', 'Keyboard'), h('div.card', keysSwitch)];

  // Spotify app
  const cid = auth.getClientId();
  const uri = redirectUri();
  const copyBtn = h('button.btn.outline.sm', { type: 'button', on: { click: async () => { if (await copyText(uri, 'Redirect URI copied')) { copyBtn.lastChild.textContent = 'Copied'; setTimeout(() => { copyBtn.lastChild.textContent = 'Copy'; }, 2000); } } } }, icon('copy'), h('span', 'Copy'));
  const appCard = h('div.card',
    h('div.row.static', h('div.txt', h('div.t', 'Client ID'), h('div.s', cid ? `•••• ${cid.slice(-4)}` : 'Not set')),
      h('a.btn.outline.sm', { href: '#/setup?edit=1' }, 'Change')),
    h('div.uri-row', h('div.t.field-l', 'Redirect URI'), h('div.uri', uriText(uri), copyBtn)),
    row('Open developer dashboard', { href: DASHBOARD, external: true, cls: 'accent' }),
    h('p.note.fine-card', 'Up to 5 extra people can use your app. Add them under User Management.'));

  // Install
  const installCard = h('div.card');
  const paintInstall = () => installCard.replaceChildren(
    install.isStandalone() ? row('Shelf is installed')
      : install.canPrompt() ? row('Install Shelf', { cls: 'accent', onClick: () => install.prompt().then(paintInstall) })
        : row(install.isIOS() ? 'To install: Share, then Add to Home Screen' : 'Install from your browser’s menu'));
  paintInstall();

  scroll.append(
    h('h1.vh', 'Settings'),
    h('h2.sect', 'Appearance'), h('div.card', seg),
    h('h2.sect', 'Library'), libCard,
    ...quotaCard,
    h('h2.sect', 'Account'), accountCard,
    ...playbackCard,
    ...keysCard,
    h('h2.sect', 'Spotify app'), appCard,
    h('h2.sect', 'Install'), installCard,
    h('h2.sect', 'About'), h('div.card',
      h('div.row.static', h('div.txt', h('div.t', 'Shelf 1.0'))),
      h('div.row.static', h('div.txt', h('div.t', 'Content from Spotify')), h('img.sp-logo', { src: 'img/spotify-logo.svg', alt: 'Spotify', width: 88, height: 24 })),
      row('Open Spotify', { href: 'https://open.spotify.com/', external: true, cls: 'accent' }),
      h('p.fine.fine-card', 'Shelf is not made by Spotify. Album art and metadata belong to their owners.')));

  const offs = [
    ...['library:sync-start', 'library:sync-end', 'library:changed'].map((t) => bus.on(t, paintLib)),
    bus.on('sdk:status', paintSdk), bus.on('install:available', paintInstall),
  ];
  if (isMock()) {
    const { controlsPanel } = await import('../mock/controls.js');
    scroll.append(h('h2.sect', 'Mock mode'), controlsPanel());
  }
  return () => offs.forEach((o) => o());
}
export { attribution };
