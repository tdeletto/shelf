// First-run setup (Client ID + redirect URI) and the sign-in screen.
import { h, add, fill } from '../ui/dom.js';
import { header } from './common.js';
import { toast } from '../ui/toast.js';
import { redirectUri } from '../config.js';
import { go } from '../router.js';
import * as auth from '../auth.js';

const DASHBOARD = 'https://developer.spotify.com/dashboard';
export const NOTICE_KEY = 'shelf.notice';

function hostWarning() {
  const { protocol, hostname, port } = location;
  if (hostname === 'localhost') {
    const fixed = `http://127.0.0.1${port ? `:${port}` : ''}${location.pathname}`;
    return h('p.note.warn', 'Spotify doesn’t accept “localhost” redirect URIs. Open Shelf at ', h('a', { href: fixed }, fixed), ' instead.');
  }
  const loopback = hostname === '127.0.0.1' || hostname === '[::1]';
  if (protocol !== 'https:' && !loopback) return h('p.note.warn', 'Spotify requires HTTPS for redirect URIs (except http://127.0.0.1). Host Shelf over HTTPS.');
  return null;
}

function copyField(value) {
  const input = h('input.input.copy-value', { type: 'text', readonly: true, value, 'aria-label': 'Redirect URI', on: { focus: (e) => e.target.select() } });
  const btn = h('button.btn.btn-copy', { type: 'button', on: { click: async () => {
    try { await navigator.clipboard.writeText(value); toast('Redirect URI copied'); }
    catch { input.select(); document.execCommand?.('copy'); toast('Redirect URI selected. Copy it with Ctrl/Cmd+C.'); }
  } } }, 'Copy');
  return h('div.copy-field', input, btn);
}

export default function setup(el, _params, query) {
  const notice = sessionStorage.getItem(NOTICE_KEY);
  sessionStorage.removeItem(NOTICE_KEY);
  const editing = !auth.getClientId() || query.edit;
  if (auth.getClientId() && auth.isSignedIn() && !query.edit) { go('#/'); return; }

  if (!editing) {
    header(el, 'Sign in');
    add(el, 
      notice && h('p.notice', { role: 'alert' }, notice),
      h('p', 'Sign in with your Spotify account to browse your library and control playback.'),
      h('button.btn.btn-primary.btn-signin', { type: 'button', on: { click: () => auth.signIn('#/') } }, 'Sign in with Spotify'),
      h('p.note', 'Shelf works for the Spotify app’s owner and up to 5 people added under User Management in the Spotify Developer Dashboard. The app owner needs Spotify Premium. Playback control needs Premium.'),
      h('p', h('a', { href: '#/setup?edit=1' }, 'Use a different Client ID')),
      hostWarning());
    return;
  }

  header(el, 'Set up Shelf');
  const uri = redirectUri();
  const input = h('input.input.client-id', { type: 'text', value: auth.getClientId(), placeholder: '32-character Client ID', 'aria-label': 'Spotify Client ID', autocomplete: 'off', spellcheck: false, maxlength: 64 });
  const err = h('p.field-error', { role: 'alert' });
  const form = h('form.setup-form', { on: { submit: (e) => {
    e.preventDefault();
    if (!auth.isValidClientId(input.value)) { err.textContent = 'That doesn’t look like a Client ID: it should be 32 letters and numbers.'; input.focus(); return; }
    auth.setClientId(input.value);
    toast('Client ID saved');
    go('#/setup');
  } } }, h('label.field-label', { for: 'client-id' }, 'Client ID'), input, err, h('button.btn.btn-primary', { type: 'submit' }, 'Save'));
  input.id = 'client-id';
  add(el, 
    notice && h('p.notice', { role: 'alert' }, notice),
    h('p', 'Shelf uses your own Spotify developer app. It takes about two minutes, once.'),
    hostWarning(),
    h('ol.setup-steps',
      h('li', 'Open the ', h('a', { href: DASHBOARD, target: '_blank', rel: 'noopener' }, 'Spotify Developer Dashboard'), ' and select “Create app”. Give it any name and description.'),
      h('li', 'Under “Which API/SDKs are you planning to use?”, tick ', h('strong', 'Web API'), ' and ', h('strong', 'Web Playback SDK'), '.'),
      h('li', 'Add this exact Redirect URI (in the app’s settings under Redirect URIs), then save:', copyField(uri)),
      h('li', 'Copy the app’s ', h('strong', 'Client ID'), ' from its settings and paste it below. No client secret is needed.'),
      h('li', 'To let others use your Shelf, add their Spotify account emails under ', h('strong', 'User Management'), ' (up to 5 people).')),
    form,
    h('p.note', 'The app owner’s account needs Spotify Premium. Your Client ID and library stay on this device.'));
}
