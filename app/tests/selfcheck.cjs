// Builder self-checks (the Tester keeps its own suite in /qa). Runs the app in Playwright against
// mock mode (plus one real-mode check of the authorize URL) and requires zero console errors.
// Usage: node app/tests/selfcheck.cjs
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');

const PORT = 8000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}/`;
const results = [];
const consoleErrors = [];
let server;

async function test(name, fn) {
  const t = Date.now();
  try { await fn(); results.push(['PASS', name, Date.now() - t]); }
  catch (e) { results.push(['FAIL', name, Date.now() - t, e.message.split('\n')[0]]); }
}
const assert = (c, msg) => { if (!c) throw new Error(msg); };

function watch(page, label) {
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`[${label}] ${m.text()}`); });
  page.on('pageerror', (e) => consoleErrors.push(`[${label}] pageerror: ${e.message}`));
}
const count = (page, re) => page.evaluate((src) => window.__shelfMock.log.filter((e) => new RegExp(src).test(`${e[0]} ${e[1]}`)).length, re.source);
const fault = (page, f) => page.evaluate((x) => window.__shelfMock.setFault(x), f);
const go = async (page, hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(250); };
const toastText = (page) => page.locator('#toasts').innerText();

(async () => {
  server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: path.join(__dirname, '..'), stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch();

  // ---------- real mode: setup screen + authorize URL ----------
  await test('setup screen shows computed redirect URI and validates Client ID', async () => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    watch(page, 'real');
    await page.goto(BASE);
    await page.waitForSelector('.client-id');
    const uri = await page.inputValue('.copy-value');
    assert(uri === BASE, `redirect uri ${uri}`);
    await page.fill('.client-id', 'nope');
    await page.click('.setup-form button[type=submit]');
    assert((await page.innerText('.field-error')).includes('32'), 'invalid id error');
    await page.fill('.client-id', 'abcdefabcdefabcdefabcdefabcdef12');
    await page.click('.setup-form button[type=submit]');
    await page.waitForSelector('.btn-signin');
    let authUrl = null;
    await page.route('https://accounts.spotify.com/**', (route) => { authUrl = route.request().url(); route.fulfill({ status: 200, body: 'ok' }); });
    await page.click('.btn-signin');
    await page.waitForTimeout(800);
    assert(authUrl, 'no navigation to accounts.spotify.com');
    const u = new URL(authUrl);
    const p = u.searchParams;
    assert(u.pathname === '/authorize', 'path');
    assert(p.get('response_type') === 'code', 'response_type');
    assert(p.get('code_challenge_method') === 'S256', 'S256');
    assert(p.get('code_challenge').length === 43, 'challenge length');
    assert(p.get('redirect_uri') === BASE, 'redirect_uri');
    assert(p.get('client_id') === 'abcdefabcdefabcdefabcdefabcdef12', 'client_id');
    assert(p.get('state')?.length >= 16, 'state');
    const scopes = p.get('scope').split(' ');
    for (const s of ['user-library-read', 'user-library-modify', 'user-follow-read', 'user-follow-modify', 'playlist-read-private', 'user-read-playback-state', 'user-modify-playback-state', 'streaming']) assert(scopes.includes(s), `scope ${s}`);
    assert(!scopes.includes('user-read-private') && !scopes.includes('user-read-email'), 'no unneeded user scopes');
    await ctx.close();
  });

  // ---------- mock mode ----------
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  watch(page, 'mock');
  await page.goto(`${BASE}?mock=1`);
  await page.waitForFunction(() => !!window.__shelfMock);
  await page.evaluate(() => window.__shelfMock.setConfig({ latency: 5 }));

  await test('mock boot shows sign-in; consent shows correct params; sign-in completes', async () => {
    await page.waitForSelector('.btn-signin');
    await page.click('.btn-signin');
    await page.waitForSelector('#mock-agree');
    const url = new URL(await page.innerText('.authorize-url'));
    assert(url.searchParams.get('code_challenge_method') === 'S256', 'S256');
    await page.click('#mock-agree');
    await page.waitForURL(/#\/$/);
    assert(!page.url().includes('code='), 'code stripped from URL');
    await page.waitForFunction(() => !!localStorage.getItem('shelf.tokens'));
  });

  await test('first library sync completes with expected counts', async () => {
    await page.waitForFunction(() => /Library synced/.test(document.querySelector('.sync-status')?.innerText || ''), null, { timeout: 60000 });
    const text = await page.innerText('nav.menu');
    assert(/Albums\s*400/.test(text), `albums: ${text}`);
    assert(/Songs\s*5,000/.test(text), 'songs');
    assert(/Playlists\s*6/.test(text), 'playlists');
    const artists = Number(text.match(/Artists\s*([\d,]+)/)[1].replace(/,/g, ''));
    assert(artists >= 150, `artists ${artists}`);
  });

  await test('artists list is virtualized, A–Z rail and type-to-jump work, back restores', async () => {
    await page.click('text=Artists');
    await page.waitForSelector('.vlist .vrow');
    const rows = await page.locator('.vlist .vrow').count();
    assert(rows > 5 && rows < 80, `rendered rows ${rows}`);
    await page.click('.az-letter:has-text("M")');
    await page.waitForTimeout(200);
    const focused = await page.evaluate(() => document.activeElement?.innerText || '');
    assert(/^M|^The M/i.test(focused.trim()), `A–Z jump focused "${focused}"`);
    await page.keyboard.type('s');
    await page.waitForTimeout(100);
    const f2 = await page.evaluate(() => document.activeElement?.innerText || '');
    assert(/^(The )?S/i.test(f2.trim()), `type-to-jump "${f2}"`);
    await page.keyboard.press('Enter');
    await page.waitForURL(/#\/artist\//);
    await page.waitForSelector('.artist-catalog .album-row');
    assert(await page.locator('.artist-library .section-title').count() >= 1, 'library sections');
    await page.keyboard.press('Escape');
    await page.waitForURL(/#\/artists$/);
  });

  await test('albums sort + album page + play opens output picker (no active device) and plays', async () => {
    await go(page, '#/albums');
    await page.selectOption('.sort-select', 'year');
    await page.locator('.vrow .row-main').first().click();
    await page.waitForSelector('.track-list .track-row');
    await page.click('.btn-play');
    await page.waitForSelector('dialog.sheet-devices .device-main');
    assert((await page.innerText('.picker-note')).includes('No active'), 'needs-device note');
    await page.click('dialog.sheet-devices .device-main:has-text("Living Room")');
    await page.waitForFunction(() => document.querySelector('.mini-device')?.innerText.includes('Living Room'), null, { timeout: 5000 });
    assert(!(await page.locator('#miniplayer').getAttribute('class')).includes('is-empty'), 'mini player shows track');
  });

  await test('now playing: next, pause/resume, shuffle, repeat, volume', async () => {
    await go(page, '#/now');
    await page.waitForSelector('.np-title');
    const t1 = await page.innerText('.np-title');
    await page.click('.np-next');
    await page.waitForFunction((t) => document.querySelector('.np-title').innerText !== t, t1, { timeout: 5000 });
    await page.click('.np-play');
    await page.waitForFunction(() => document.querySelector('.np-play').getAttribute('aria-label') === 'Play');
    await page.keyboard.press('Space');
    await page.waitForFunction(() => document.querySelector('.np-play').getAttribute('aria-label') === 'Pause');
    await page.click('.np-shuffle');
    await page.click('.np-repeat');
    await page.waitForTimeout(1000);
    const st = await page.evaluate(() => window.__shelfMock.state().player);
    assert(st.shuffle === true && st.repeat === 'context', `shuffle/repeat ${JSON.stringify(st)}`);
  });

  await test('device transfer: sleeping speaker fails clearly, then works; this browser listed', async () => {
    await page.click('.mini-device');
    await page.waitForSelector('dialog.sheet-devices .device-main:has-text("Kitchen")');
    assert(await page.locator('dialog.sheet-devices .device-main:has-text("This browser")').count() === 1, 'SDK device listed');
    await page.click('dialog.sheet-devices .device-main:has-text("Kitchen")');
    await page.waitForTimeout(400);
    assert((await toastText(page)).includes('asleep'), 'sleeping speaker message');
    await page.click('dialog.sheet-devices .device-main:has-text("Kitchen")');
    await page.waitForFunction(() => document.querySelector('.mini-device')?.innerText.includes('Kitchen'), null, { timeout: 5000 });
  });

  await test('this browser (Web Playback SDK) takes over via SDK events', async () => {
    await page.click('.mini-device');
    await page.click('dialog.sheet-devices .device-main:has-text("This browser")');
    await page.waitForFunction(() => document.querySelector('.mini-device')?.innerText.includes('Shelf (this browser)'), null, { timeout: 5000 });
    const before = await count(page, /GET \/me\/player$/);
    await page.click('.mini-play'); // pause via SDK, no Web API call
    await page.waitForTimeout(800);
    const after = await count(page, /GET \/me\/player$/);
    assert(after === before, `polling while SDK active (${before} -> ${after})`);
    assert(await page.evaluate(() => navigator.mediaSession?.metadata?.title?.length > 0), 'media session metadata');
  });

  await test('songs list, genres browse with load more, playlists (owned + forbidden)', async () => {
    await go(page, '#/songs');
    await page.waitForSelector('.vlist-songs .vrow');
    await go(page, '#/genres');
    await page.click('.menu-row >> text=Rock');
    await page.waitForSelector('.section .artist-row');
    const n1 = await page.locator('.section').first().locator('.artist-row').count();
    await page.locator('.section').first().locator('.btn-more').click();
    await page.waitForFunction((n) => document.querySelectorAll('.section')[0].querySelectorAll('.artist-row').length > n, n1);
    assert(await count(page, /GET \/search\?q=genre%3A%22rock%22/) >= 2, 'genre search used');
    await go(page, '#/playlists');
    await page.click('.vrow >> text=Deep Focus');
    await page.waitForSelector('.vlist-songs .vrow');
    await go(page, '#/playlists');
    await page.click('.vrow >> text=Someone Else');
    await page.waitForSelector('.state-error');
    assert((await page.innerText('.state-error')).includes('own or collaborate'), 'forbidden playlist message');
  });

  await test('search: "/" focuses, results, save album updates library index immediately', async () => {
    await go(page, '#/');
    await page.keyboard.press('/');
    await page.waitForSelector('#search-input');
    await page.waitForTimeout(150);
    assert(await page.evaluate(() => document.activeElement?.id === 'search-input'), 'search focused');
    await page.keyboard.type('light');
    await page.waitForSelector('.search-results .album-row');
    const btn = page.locator('.search-results .album-row .btn-save:not(.is-on)').first();
    await btn.click();
    await page.waitForTimeout(500);
    await go(page, '#/');
    assert(/Albums\s*401/.test(await page.innerText('nav.menu')), 'album count 401');
  });

  await test('incremental sync picks up changes made elsewhere (adds + removal via total check)', async () => {
    await page.evaluate(() => window.__shelfMock.externalChange());
    const before = await count(page, /GET \/me\/tracks/);
    await page.evaluate(() => import('./js/library.js').then((l) => l.sync()));
    const text = await page.innerText('nav.menu');
    assert(/Songs\s*5,003/.test(text), `songs ${text}`);
    assert(/Albums\s*400/.test(text), 'album removal detected');
    const used = (await count(page, /GET \/me\/tracks/)) - before;
    assert(used <= 2, `incremental used ${used} track pages`);
  });

  await test('429 QUOTA_EXCEEDED stops calls to the endpoint, no auto retry; manual retry lifts it', async () => {
    await fault(page, '429-quota');
    await go(page, '#/search?q=zzqa');
    await page.waitForSelector('.state-error');
    assert((await page.innerText('.state-error')).includes('quota'), 'quota message');
    const n = await count(page, /GET \/search/);
    await page.click('.state-error button');
    await page.waitForTimeout(300);
    assert((await count(page, /GET \/search/)) === n, 'blocked endpoint not called again');
    await fault(page, 'none');
    await go(page, '#/settings');
    await page.click('text=Try again now');
    await go(page, '#/search?q=river');
    await page.waitForSelector('.search-results .section');
  });

  await test('429 rate limit waits Retry-After and retries', async () => {
    await fault(page, '429-retry');
    await go(page, '#/search?q=echo');
    await page.waitForSelector('.search-results .section', { timeout: 8000 });
  });

  await test('403 not-on-allowlist and 5xx show clear messages', async () => {
    await fault(page, '403-allowlist');
    await go(page, '#/search?q=paper');
    await page.waitForSelector('.state-error');
    assert((await page.innerText('.state-error')).includes('allowlist'), '403 allowlist message');
    await fault(page, '500');
    await go(page, '#/search?q=paper%20moon');
    await page.waitForSelector('.state-error', { timeout: 8000 });
    assert((await page.innerText('.state-error')).includes('trouble'), '5xx message');
    await fault(page, 'none');
  });

  await test('403 Premium required on playback shows Premium message', async () => {
    await page.click('.mini-device'); // move off "this browser" so commands use the Web API
    await page.click('dialog.sheet-devices .device-main:has-text("Living Room")');
    await page.waitForFunction(() => document.querySelector('.mini-device')?.innerText.includes('Living Room'));
    await fault(page, '403-premium');
    await go(page, '#/now');
    await page.click('.np-next').catch(() => {});
    await page.waitForTimeout(500);
    await fault(page, 'none');
    assert((await toastText(page)).includes('Premium'), 'premium toast');
  });

  await test('401 once: token refreshed transparently', async () => {
    await page.evaluate(() => window.__shelfMock.expireToken());
    const before = await count(page, /POST \/api\/token/);
    await go(page, '#/search?q=stone');
    await page.waitForSelector('.search-results .section');
    assert((await count(page, /POST \/api\/token/)) > before, 'refresh happened');
  });

  await test('offline: banner shows, cached library still browsable', async () => {
    await fault(page, 'offline');
    await go(page, '#/search?q=offline%20test');
    await page.waitForSelector('#banner:not([hidden])');
    await go(page, '#/albums');
    await page.waitForSelector('.vlist-albums .vrow');
    await fault(page, 'none');
  });

  await test('refresh failure sends the user back to sign in', async () => {
    await fault(page, 'refresh-fail');
    await page.evaluate(() => window.__shelfMock.expireToken());
    await go(page, '#/search?q=wolves');
    await page.waitForURL(/#\/setup/, { timeout: 8000 });
    await page.waitForSelector('.notice');
    await page.click('.btn-signin');
    await page.click('#mock-agree');
    await page.waitForURL(/#\/$/);
  });

  await test('sign out clears tokens and the on-device library', async () => {
    await go(page, '#/settings');
    await page.click('.btn-signout');
    await page.waitForURL(/#\/setup/);
    const left = await page.evaluate(async () => {
      const db = await new Promise((r) => { const q = indexedDB.open('shelf'); q.onsuccess = () => r(q.result); });
      const n = await new Promise((r) => { const q = db.transaction('tracks').objectStore('tracks').count(); q.onsuccess = () => r(q.result); });
      return { n, tokens: localStorage.getItem('shelf.tokens') };
    });
    assert(left.n === 0 && !left.tokens, `left ${JSON.stringify(left)}`);
  });

  await browser.close();
  server.kill();
  for (const r of results) console.log(r[0], r[1], `${r[2]}ms`, r[3] ? `— ${r[3]}` : '');
  const fails = results.filter((r) => r[0] === 'FAIL').length;
  console.log(consoleErrors.length ? `CONSOLE ERRORS:\n${consoleErrors.join('\n')}` : 'Console errors: 0');
  console.log(`${results.length - fails}/${results.length} passed`);
  process.exit(fails || consoleErrors.length ? 1 : 0);
})().catch((e) => { console.error(e); server?.kill(); process.exit(1); });
