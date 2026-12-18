import { h, add, fill } from '../ui/dom.js';
import { header } from './common.js';
import { syncStatus } from '../ui/sync-status.js';
import { toast, errorToast } from '../ui/toast.js';
import { attribution } from '../ui/rows.js';
import { prefs, setPref, isMock, LS, SCOPES } from '../config.js';
import { go } from '../router.js';
import * as library from '../library.js';
import * as auth from '../auth.js';
import * as api from '../api.js';
import * as sdk from '../sdk.js';
import * as install from '../ui/install.js';
import * as session from '../session.js';
import * as bus from '../bus.js';

const checkbox = (label, key, onChange) => {
  const input = h('input', { type: 'checkbox', checked: !!prefs()[key], on: { change: () => { setPref(key, input.checked); onChange?.(input.checked); } } });
  return h('label.setting-toggle', input, ` ${label}`);
};

export default async function settings(el) {
  header(el, 'Settings');
  const m = library.meta();
  const status = syncStatus({ withButton: true });
  const blocks = api.anyQuotaBlock();
  const sdkLine = h('p.note');
  const paintSdk = () => { sdkLine.textContent = sdk.status() === 'ready' ? 'This browser is available as a Spotify device.' : sdk.errorText() || (sdk.status() === 'loading' ? 'Starting…' : ''); };
  paintSdk();
  const installBox = h('div.install-box');
  const paintInstall = () => {
    fill(installBox, 
      install.isStandalone() ? h('p.note', 'Shelf is installed.')
        : install.canPrompt() ? h('button.btn', { type: 'button', on: { click: () => install.prompt().then(paintInstall) } }, 'Install Shelf')
          : install.isIOS() ? h('p.note', 'To install on iPhone or iPad: tap Share, then “Add to Home Screen”.')
            : h('p.note', 'Use your browser’s menu to install Shelf as an app.'));
  };
  paintInstall();

  add(el, 
    h('section.section',
      h('h2.section-title', 'Account'),
      h('p', m?.displayName ? `Signed in as ${m.displayName}` : auth.isSignedIn() ? 'Signed in' : 'Not signed in'),
      auth.missingScopes().length ? h('p.note.warn', 'Shelf needs new permissions. Sign out and sign in again.') : null,
      h('button.btn.btn-signout', { type: 'button', on: { click: async () => { await session.signOut(); toast('Signed out. Data on this device was cleared.'); go('#/setup'); } } }, 'Sign out')),
    h('section.section',
      h('h2.section-title', 'Library'),
      status,
      h('button.btn', { type: 'button', on: { click: () => library.sync({ full: true }).catch(errorToast) } }, 'Full re-sync'),
      checkbox('Include songs from saved albums in Songs', 'includeAlbumTracks'),
      h('p.note', 'Your library index is stored only on this device and is deleted when you sign out.')),
    h('section.section',
      h('h2.section-title', 'Playback'),
      checkbox('Play in this browser (desktop, Premium)', 'useBrowserPlayer', (on) => {
        if (on) { localStorage.removeItem(LS.sdkBlocked); sdk.start(); } else sdk.stop();
        setTimeout(paintSdk, 50);
      }),
      sdkLine,
      h('p.note', 'Playback control needs Spotify Premium.')),
    blocks.length ? h('section.section',
      h('h2.section-title', 'Request quota'),
      h('p.note.warn', `Some features are paused because the app reached its Spotify request quota (until about ${new Date(Math.max(...blocks.map((b) => b[1]))).toLocaleTimeString()}).`),
      h('button.btn', { type: 'button', on: { click: () => { api.clearQuotaBlocks(); toast('Quota pause lifted. Shelf will try again when you use those features.'); } } }, 'Try again now')) : null,
    h('section.section', h('h2.section-title', 'Install'), installBox),
    h('section.section',
      h('h2.section-title', 'Spotify app'),
      h('p.note', `Client ID: ${auth.getClientId() || 'not set'}`),
      h('button.btn', { type: 'button', on: { click: () => go('#/setup?edit=1') } }, 'Change Client ID'),
      h('details', h('summary', 'Permissions Shelf requests'), h('ul.scope-list', SCOPES.map((s) => h('li', h('code', s)))))),
    h('section.section.about',
      h('h2.section-title', 'About'),
      h('p', 'Shelf is a personal, non-commercial front end for your own Spotify library. Music, artwork and metadata are provided by Spotify.'),
      attribution()),
  );
  const offs = [bus.on('sdk:status', paintSdk), bus.on('install:available', paintInstall)];
  if (isMock()) {
    const { controlsPanel } = await import('../mock/controls.js');
    add(el, controlsPanel());
  }
  return () => { offs.forEach((o) => o()); status.destroy(); };
}
