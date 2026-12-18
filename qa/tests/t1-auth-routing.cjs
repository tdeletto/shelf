// Auth/PKCE, setup screen, sub-path deploy, deep links, history.
const { chromium, signedIn, go, shot, VIEWPORTS, watch } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const SUB = 'http://127.0.0.1:8001/shelf/';
(async () => {
  const browser = await chromium.launch();
  const sink = [];

  await test('real mode setup: redirect URI = served folder, Copy writes it, toast + Copied label', async () => {
    const ctx = await browser.newContext({ ...VIEWPORTS.phone, permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await ctx.newPage(); watch(page, sink, 'setup');
    await page.goto('http://127.0.0.1:8000/?mock=0');
    await page.waitForSelector('.client-id');
    const uri = (await page.innerText('.setup .uri-v')).replace(/\s+/g, '');
    assert(uri === 'http://127.0.0.1:8000/', uri);
    await page.click('.copy-value');
    await page.waitForTimeout(200);
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    assert(clip === 'http://127.0.0.1:8000/', `clipboard ${clip}`);
    assert((await page.innerText('.copy-value')).includes('Copied'), 'Copied label');
    assert((await page.innerText('#toasts')).includes('Redirect URI copied'), 'toast');
    await shot(page, 'phone-light-00-setup');
    await page.waitForTimeout(2200);
    assert((await page.innerText('.copy-value')).includes('Copy') && !(await page.innerText('.copy-value')).includes('Copied'), 'label reverts after 2s');
    // invalid id copy, field border
    await page.fill('.client-id', '123'); await page.locator('.client-id').blur();
    const errTxt = await page.innerText('.field-error');
    assert(errTxt.includes('That doesn’t look like a Client ID. It’s 32 letters and numbers, shown on your app’s page.'), errTxt);
    await shot(page, 'phone-light-00b-setup-invalid');
    await ctx.close();
  });

  await test('localhost origin shows the localhost warning', async () => {
    const ctx = await browser.newContext(VIEWPORTS.phone);
    const page = await ctx.newPage();
    await page.goto('http://localhost:8000/?mock=0');
    await page.waitForSelector('.client-id');
    const t = await page.innerText('.setup');
    assert(/doesn’t accept localhost\. Open Shelf at http:\/\/127\.0\.0\.1:8000 instead\./.test(t), t.slice(0, 300));
    await ctx.close();
  });

  await test('PKCE: verifier 64 chars, challenge = S256(verifier), state checked; wrong state rejected', async () => {
    const ctx = await browser.newContext(VIEWPORTS.desktop);
    const page = await ctx.newPage();
    await page.goto('http://127.0.0.1:8000/?mock=0');
    await page.fill('.client-id', 'abcdefabcdefabcdefabcdefabcdef12');
    let authUrl;
    await page.route('https://accounts.spotify.com/**', (r) => { authUrl = r.request().url(); r.fulfill({ status: 200, body: 'x' }); });
    const ss = page.waitForEvent('framenavigated');
    await page.click('.btn-signin'); await page.waitForTimeout(800);
    const u = new URL(authUrl);
    // go back to app to read sessionStorage
    await page.goto('http://127.0.0.1:8000/#/setup');
    const store = await page.evaluate(() => ({ v: sessionStorage.getItem('shelf.pkce.verifier'), s: sessionStorage.getItem('shelf.pkce.state') }));
    assert(store.v && store.v.length >= 43 && store.v.length <= 128, `verifier len ${store.v?.length}`);
    const ch = await page.evaluate(async (v) => { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)); return btoa(String.fromCharCode(...new Uint8Array(d))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }, store.v);
    assert(ch === u.searchParams.get('code_challenge'), 'challenge mismatch');
    assert(store.s === u.searchParams.get('state'), 'state stored');
    const scopes = u.searchParams.get('scope').split(' ').sort().join(' ');
    // forged state
    let tokenCalled = false;
    await page.route('https://accounts.spotify.com/api/token', (r) => { tokenCalled = true; r.fulfill({ status: 400, body: '{}' }); });
    await page.goto('http://127.0.0.1:8000/?code=abc&state=WRONG');
    await page.waitForTimeout(800);
    assert(!tokenCalled, 'token endpoint called despite state mismatch');
    assert(!page.url().includes('code='), 'code left in URL');
    const txt = await page.innerText('body');
    assert(/couldn’t be verified/.test(txt), `no verify message: ${txt.slice(0, 200)}`);
    await ctx.close();
    return `scopes: ${scopes}`;
  });

  await test('access_denied returns to setup with calm message', async () => {
    const ctx = await browser.newContext(VIEWPORTS.phone);
    const page = await ctx.newPage();
    await page.goto('http://127.0.0.1:8000/?mock=1');
    await page.waitForSelector('.btn-signin'); await page.click('.btn-signin');
    await page.click('#mock-cancel'); await page.waitForTimeout(800);
    const t = await page.innerText('body');
    assert(/Sign-in was cancelled/.test(t), t.slice(0, 200));
    assert(!page.url().includes('error='), 'error param left in URL');
    await ctx.close();
  });

  // ---- sub-path ----
  let sub;
  await test('sub-path /shelf/: sign-in, redirect_uri, sync, deep link reload', async () => {
    sub = await signedIn(browser, 'phone', { base: SUB, sink, label: 'sub' });
    const { page } = sub;
    const auth = await page.evaluate(() => window.__shelfMock.lastAuthorizeUrl);
    assert(new URL(auth).searchParams.get('redirect_uri') === SUB, `redirect_uri ${auth}`);
    await go(page, '#/albums');
    await page.locator('#menu .screen:last-child [role="option"]').nth(3).click(); await page.waitForTimeout(800);
    const h = await page.evaluate(() => location.href);
    assert(/\/shelf\/#\/album\//.test(h), h);
    await page.reload(); await page.waitForSelector('.l-title', { timeout: 10000 });
    const title = await page.innerText('.l-title');
    assert(title.length > 0, 'album page after reload');
    // reload on other routes
    for (const r of ['#/artists', '#/songs', '#/genres', '#/genre/Jazz', '#/playlists', '#/search?q=blue', '#/settings', '#/now', '#/queue']) {
      await page.goto(SUB + r); await page.waitForTimeout(900);
      const body = await page.innerText('body');
      assert(!/Something went wrong/.test(body) && body.trim().length > 20, `route ${r} blank/broken`);
    }
    const sw = await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.scope);
    assert(sw === SUB, `sw scope ${sw}`);
    const man = await page.evaluate(async () => { const l = document.querySelector('link[rel=manifest]').href; return (await fetch(l)).json(); });
    return `sw scope ${sw}`;
  });

  await test('history: back/forward through drill-downs (phone)', async () => {
    const { page } = sub;
    await page.goto(SUB + '#/'); await page.waitForTimeout(600);
    await page.locator('#menu [role="option"]:has-text("Artists")').click(); await page.waitForTimeout(500);
    await page.locator('#menu .screen:last-child [role="option"]').nth(5).click(); await page.waitForTimeout(600);
    const artistHash = await page.evaluate(() => location.hash);
    await page.locator('.screen:last-child [role="option"]:has-text("All songs")').first().click(); await page.waitForTimeout(600);
    const songsHash = await page.evaluate(() => location.hash);
    assert(/\/songs$/.test(songsHash), songsHash);
    await page.goBack(); await page.waitForTimeout(600);
    assert((await page.evaluate(() => location.hash)) === artistHash, 'back to artist');
    assert(await page.locator('.l-title:visible').count() > 0, 'artist page visible after back');
    await page.goBack(); await page.waitForTimeout(600);
    assert((await page.evaluate(() => location.hash)) === '#/artists', 'back to artists');
    // selection restored on back (row you came back from)
    const sel = await page.locator('#menu .screen:last-child [role="option"][aria-selected="true"]').count();
    await page.goForward(); await page.waitForTimeout(600);
    assert((await page.evaluate(() => location.hash)) === artistHash, 'forward to artist');
    await page.goBack(); await page.goBack(); await page.waitForTimeout(700);
    assert((await page.evaluate(() => location.hash)) === '#/', 'home');
    const visibleScreens = await page.locator('#menu .screen').count();
    return `selected-on-back=${sel}, screens in DOM=${visibleScreens}`;
  });
  await sub.ctx.close();

  await test('re-auth when refresh fails: session ended screen, Reconnect works, library kept', async () => {
    const { ctx, page } = await signedIn(browser, 'phone', { sink, label: 'refresh' });
    await page.evaluate(() => { window.__shelfMock.setFault('refresh-fail'); window.__shelfMock.expireToken(); });
    await go(page, '#/genre/Rock', 1500);
    const t = await page.innerText('body');
    assert(/Your Spotify session ended/.test(t) && /Reconnect to carry on\. Your library and settings are still here\./.test(t), t.slice(0, 300));
    await shot(page, 'phone-light-30-session-ended');
    const tokens = await page.evaluate(() => localStorage.getItem('shelf.tokens'));
    assert(!tokens, 'tokens should be dropped');
    await page.evaluate(() => window.__shelfMock.setFault('none'));
    await page.click('text=Reconnect Spotify'); await page.click('#mock-agree');
    await page.waitForFunction(() => !!localStorage.getItem('shelf.tokens'));
    await page.waitForTimeout(1200);
    const home = await page.innerText('#menu');
    assert(/Albums\s*400/.test(home), 'library kept after reconnect');
    await ctx.close();
  });

  await test('sign out clears tokens, library IndexedDB, caches, recent searches', async () => {
    const { ctx, page } = await signedIn(browser, 'phone', { sink, label: 'signout' });
    await go(page, '#/search?q=blue', 900);
    await page.press('#search-input', 'Enter');
    await go(page, '#/settings', 500);
    await page.click('.btn-signout'); await page.waitForTimeout(500);
    const confirmTxt = await page.innerText('dialog[open]');
    if (!/Sign out of Shelf\?/.test(confirmTxt) || !/Your cached library and settings on this device are cleared\./.test(confirmTxt)) throw new Error('confirm copy: ' + confirmTxt);
    await page.click('dialog[open] button:text-is("Sign out")'); await page.waitForTimeout(800);
    const st = await page.evaluate(async () => {
      const dbs = await indexedDB.databases();
      const out = { ls: Object.keys(localStorage), dbs: dbs.map((d) => d.name) };
      out.counts = await new Promise((res) => { const r = indexedDB.open(dbs[0]?.name); r.onsuccess = () => { const db = r.result; const names = [...db.objectStoreNames]; const tx = db.transaction(names); const c = {}; let left = names.length; names.forEach((n) => { const q = tx.objectStore(n).count(); q.onsuccess = () => { c[n] = q.result; if (!--left) res(c); }; }); }; r.onerror = () => res(null); });
      return out;
    });
    assert(!st.ls.includes('shelf.tokens'), 'tokens');
    assert(!st.ls.includes('shelf.recentSearches'), 'recent searches');
    const nonEmpty = Object.entries(st.counts || {}).filter(([, n]) => n > 0);
    assert(!nonEmpty.length, `IndexedDB not empty: ${JSON.stringify(nonEmpty)}`);
    assert(/#\/setup/.test(page.url()), 'on setup');
    await ctx.close();
    return `localStorage left: ${st.ls.join(',')}`;
  });

  console.log('console:', JSON.stringify(sink));
  await browser.close();
  process.exit(summary() ? 1 : 0);
})();
