// Settings panel shown only in mock mode: fault switches for testing error paths.
import { h } from '../ui/dom.js';
import { toast } from '../ui/toast.js';
import * as server from './server.js';
import * as library from '../library.js';
import { LS } from '../config.js';
import * as session from '../session.js';

const FAULTS = {
  none: 'None',
  401: '401 once (token expired → refresh)',
  'refresh-fail': '401 + refresh fails (sign in again)',
  '403-allowlist': '403 not on allowlist',
  '403-premium': '403 Premium required (playback)',
  '429-quota': '429 QUOTA_EXCEEDED',
  '429-retry': '429 rate limit ×2 (Retry-After 1s)',
  '404-nodevice': 'No active device (one-shot)',
  offline: 'Offline (network errors)',
  500: '503 server errors',
  slow: 'Slow network (1.5 s)',
};

export function controlsPanel() {
  const cfg = server.config();
  const select = h('select#mock-fault', { 'aria-label': 'Simulated fault' }, Object.entries(FAULTS).map(([k, l]) => h('option', { value: k, selected: cfg.fault === k }, l)));
  const short = h('input#mock-short', { type: 'checkbox', checked: !!cfg.shortTokens });
  const noPremium = h('input#mock-nopremium', { type: 'checkbox', checked: !!localStorage.getItem('shelf.mock.sdkNoPremium') });
  const btn = (id, label, fn) => h(`button.btn.outline.sm${id ? '#' + id : ''}`, { type: 'button', on: { click: fn } }, label);
  return h('div.card.pad.mock-panel',
    h('p.note', 'Simulated Spotify. Faults apply to the next requests.'),
    h('div.mock-line', h('label', { for: 'mock-fault' }, 'Fault'), select,
      btn('mock-apply', 'Apply', () => { server.setConfig({ fault: select.value }); toast(`Fault: ${FAULTS[select.value]}`); })),
    h('div.mock-line', h('label', short, ' Short-lived tokens (90 s) to exercise refresh'),
      btn('', 'Save', () => { server.setConfig({ shortTokens: short.checked }); toast('Applies to the next token'); })),
    h('div.mock-line', h('label', noPremium, ' Browser player reports “Premium required”'),
      btn('', 'Save', () => { if (noPremium.checked) localStorage.setItem('shelf.mock.sdkNoPremium', '1'); else localStorage.removeItem('shelf.mock.sdkNoPremium'); toast('Reload to apply'); })),
    h('div.btn-row',
      btn('mock-expire', 'Expire access token', () => { server.expireAccessToken(); toast('Access token expired'); }),
      btn('mock-external', 'Simulate change in another app', () => { const r = server.externalChange(); toast(`Changed elsewhere: +${r.added.length} liked, −1 album. Refresh library to see it.`); }),
      btn('mock-reset', 'Reset mock library', async () => { server.resetLibrary(); await library.sync({ full: true }); toast('Mock library reset'); }),
      btn('mock-exit', 'Exit mock mode', async () => { await session.signOut(); localStorage.removeItem(LS.mock); location.assign('./?mock=0'); })));
}
