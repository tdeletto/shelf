// First run (no top bar): connect your own Spotify app with PKCE. Also the "session ended" and
// sign-in error states. The Redirect URI is shown in full (wraps, never truncated) with Copy.
import { h, icon } from '../ui/dom.js';
import { screen } from '../ui/screen.js';
import { toast } from '../ui/toast.js';
import { emptyState, attribution, uriText, copyText, DASHBOARD, centered } from '../ui/rows.js';
import { redirectUri } from '../config.js';
import * as router from '../router.js';
import * as auth from '../auth.js';

export const NOTICE_KEY = 'shelf.notice';
export function setNotice(code, message = '') { sessionStorage.setItem(NOTICE_KEY, JSON.stringify({ code, message })); }
function takeNotice() {
  const raw = sessionStorage.getItem(NOTICE_KEY);
  sessionStorage.removeItem(NOTICE_KEY);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return { code: 'failed', message: raw }; }
}

function copyButton(value) {
  const label = h('span', 'Copy');
  const btn = h('button.btn.outline.sm.copy-value', { type: 'button', 'aria-label': 'Copy Redirect URI', on: { click: async () => {
    if (await copyText(value, 'Redirect URI copied')) { label.textContent = 'Copied'; setTimeout(() => { label.textContent = 'Copy'; }, 2000); }
  } } }, icon('copy'), label);
  return btn;
}
export const uriTile = (uri) => h('div.uri', uriText(uri), copyButton(uri));

function hostWarning() {
  const { hostname, port, protocol } = location;
  if (hostname === 'localhost') return h('p.uri-warn', `Spotify doesn’t accept localhost. Open Shelf at http://127.0.0.1${port ? `:${port}` : ':PORT'} instead.`);
  const loopback = hostname === '127.0.0.1' || hostname === '[::1]';
  if (protocol !== 'https:' && !loopback) return h('p.uri-warn', 'Spotify needs an HTTPS address (or http://127.0.0.1). Host Shelf over HTTPS.');
  return null;
}

export default function setup(ctx) {
  const notice = takeNotice();
  const editing = !!ctx.query.edit;
  if (auth.getClientId() && auth.isSignedIn() && !editing) { router.navigate('#/', { replace: true }); return null; }
  const uri = redirectUri();

  // Session ended: one calm step.
  if (notice?.code === 'session-ended' && auth.getClientId() && !editing) {
    const s = screen(ctx, { title: '', wordmark: true, back: false });
    centered(s.scroll, h('div',
      emptyState({ icon: 'sign-out', title: 'Your Spotify session ended', body: 'Reconnect to carry on. Your library and settings are still here.' }),
      h('div.btn-col', h('button.btn.solid.btn-signin', { type: 'button', 'data-autofocus': '', on: { click: () => auth.signIn('#/') } }, 'Reconnect Spotify'))));
    return null;
  }
  if (notice?.code === 'redirect') {
    const s = screen(ctx, { title: '', wordmark: true, back: false });
    centered(s.scroll, emptyState({ icon: 'alert', role: 'alert', wide: true, title: 'Spotify didn’t accept the Redirect URI', body: 'Add this address under Redirect URIs in your app’s settings, exactly as shown, then try again.', extra: h('div.uri-block', uriTile(uri)), action: { label: 'Try again', solid: true, fn: () => auth.signIn('#/') } }));
    return null;
  }
  if (notice?.code === 'client') {
    const s = screen(ctx, { title: '', wordmark: true, back: false });
    centered(s.scroll, emptyState({ icon: 'alert', role: 'alert', title: 'Spotify doesn’t recognise this Client ID', body: 'Check it on your app’s page in the developer dashboard and paste it again.', action: { label: 'Change Client ID', solid: true, fn: () => router.navigate('#/setup?edit=1', { replace: true }) } }));
    return null;
  }

  const s = screen(ctx, { noBar: true, title: 'Set up' });
  s.scroll.classList.add('setup');
  const input = h('input.field.client-id#cid', { type: 'text', value: auth.getClientId(), placeholder: '32 letters and numbers', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', maxlength: 64, inputmode: 'text', 'aria-describedby': 'cid-err' });
  const err = h('p.field-error#cid-err', { role: 'alert', hidden: true }, icon('alert'), h('span', 'That doesn’t look like a Client ID. It’s 32 letters and numbers, shown on your app’s page.'));
  const connect = h('button.btn.solid.block.btn-signin', { type: 'submit' }, 'Connect Spotify');
  const valid = () => auth.isValidClientId(input.value);
  const paint = () => { connect.disabled = !valid(); if (valid()) { err.hidden = true; input.classList.remove('invalid'); input.removeAttribute('aria-invalid'); } };
  input.addEventListener('input', paint);
  input.addEventListener('blur', () => { if (input.value.trim() && !valid()) { err.hidden = false; input.classList.add('invalid'); input.setAttribute('aria-invalid', 'true'); } });
  paint();
  const form = h('form.setup-form', { on: { submit: (e) => {
    e.preventDefault();
    if (!valid()) { err.hidden = false; input.classList.add('invalid'); input.focus(); return; }
    auth.setClientId(input.value);
    auth.signIn('#/');
  } } },
  h('label.field-l', { for: 'cid' }, 'Client ID'), input, err, connect);

  const ext = (text) => h('a', { href: DASHBOARD, target: '_blank', rel: 'noopener' }, text, ' ', icon('external'));
  s.scroll.append(h('div.setup-in',
    h('div.setup-head', h('h1.wordmark.xl', 'Shelf'), h('p.tag', 'Your music library, and nothing else.')),
    notice?.message ? h('p.note', { role: 'status' }, notice.message) : null,
    h('div.card.pad',
      h('h2.h2', 'Connect your Spotify account'),
      h('p.body2', 'Shelf uses a small Spotify app that you own. It takes about two minutes, once.'),
      h('ol.steps',
        h('li', h('span.sn', '1'), h('div', 'Open the ', ext('Spotify Developer Dashboard'), ' and choose ', h('b', 'Create app'), '.')),
        h('li', h('span.sn', '2'), h('div', 'Name it anything. Under APIs, tick ', h('b', 'Web API'), ' and ', h('b', 'Web Playback SDK'), '.')),
        h('li', h('span.sn', '3'), h('div', 'Add this Redirect URI, exactly:', uriTile(uri), hostWarning())),
        h('li', h('span.sn', '4'), h('div', 'Save, then copy the app’s ', h('b', 'Client ID'), ' into the box below.'))),
      form,
      h('p.fine', 'Sharing with your household? Add their Spotify emails on the app’s ', h('b', 'User Management'), ' page (up to 5 people). The account that owns the app needs Premium.')),
    attribution(null, { center: true })));
  if (editing && auth.isSignedIn()) s.scroll.firstChild.prepend(h('button.back', { type: 'button', on: { click: () => router.back() } }, icon('chevron-left'), h('span', 'Settings')));
  return null;
}
export { toast };
