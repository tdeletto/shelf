// Mock mode: swaps the transport (fetch), the authorize navigation and the SDK loader.
// Everything above those seams (auth, api, library, player, views) runs unchanged.
import { transport } from '../transport.js';
import * as auth from '../auth.js';
import * as artistGenres from '../artistgenres.js';
import * as sdk from '../sdk.js';
import * as server from './server.js';
import { h, add, fill } from '../ui/dom.js';

export function install({ fault } = {}) {
  server.init();
  if (fault) server.setConfig({ fault });
  transport.set(server.mockFetch);
  artistGenres.setSource(server.artistGenres);
  auth.setNavigator(showConsent);
  sdk.setLoader(async () => { await import('./sdk.js'); });
  if (!auth.getClientId()) auth.setClientId('0123456789abcdef0123456789abcdef');
  window.__shelfMock = {
    setFault: (f) => server.setConfig({ fault: f }),
    config: server.config,
    setConfig: server.setConfig,
    state: server.debugState,
    log: server.log,
    externalChange: server.externalChange,
    expireToken: server.expireAccessToken,
    resetLibrary: server.resetLibrary,
    dropScopes: server.dropScopes,
    removeDevice: server.removeDevice,
    addDevice: server.addDevice,
    activateDevice: server.activateDevice,
    get ids() { return server.ids(); },
    get lastAuthorizeUrl() { return sessionStorage.getItem('shelf.mock.lastAuthorizeUrl'); },
  };
}

/** Fake Spotify consent page: shows the real authorize parameters, then redirects like Spotify. */
function showConsent(url) {
  sessionStorage.setItem('shelf.mock.lastAuthorizeUrl', url);
  const u = new URL(url);
  const p = u.searchParams;
  const problems = [];
  if (p.get('response_type') !== 'code') problems.push('response_type must be code');
  if (p.get('code_challenge_method') !== 'S256') problems.push('code_challenge_method must be S256');
  if ((p.get('code_challenge') || '').length !== 43) problems.push('code_challenge must be 43 chars');
  if (/localhost/.test(p.get('redirect_uri') || '')) problems.push('redirect_uri must not use localhost');
  if (!p.get('state')) problems.push('state missing');
  const back = (q) => { location.assign(`${p.get('redirect_uri')}?${new URLSearchParams(q)}`); };
  const agree = () => {
    const code = `mockcode${Math.random().toString(36).slice(2)}`;
    server.rememberCode(code, { client_id: p.get('client_id'), redirect_uri: p.get('redirect_uri'), code_challenge: p.get('code_challenge'), scope: p.get('scope') || '' });
    back({ code, state: p.get('state') });
  };
  const page = h('div.mock-consent', { role: 'dialog', 'aria-label': 'Mock Spotify sign-in' },
    h('h1', 'Mock Spotify'),
    h('p', 'Mock mode: no real Spotify account is used. Shelf would now open:'),
    h('p', h('code.authorize-url', url)),
    h('ul', ['client_id', 'response_type', 'redirect_uri', 'code_challenge_method', 'scope'].map((k) => h('li', h('strong', `${k}: `), p.get(k) || '—'))),
    problems.length ? h('p.warn', `Problems: ${problems.join('; ')}`) : null,
    h('div.actions',
      h('button.btn.btn-primary', { type: 'button', id: 'mock-agree', disabled: problems.length > 0, on: { click: agree } }, 'Agree'),
      h('button.btn', { type: 'button', id: 'mock-cancel', on: { click: () => back({ error: 'access_denied', state: p.get('state') }) } }, 'Cancel')));
  fill(document.body, page);
}
