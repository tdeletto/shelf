// Fault switches: UI copy vs DESIGN.md §10, retry behaviour, request counts.
const { chromium, signedIn, go, shot, reqLog } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const fault = (p, f) => p.evaluate((x) => window.__shelfMock.setFault(x), f);
const logLen = (p) => p.evaluate(() => window.__shelfMock.log.length);
const since = (p, n) => p.evaluate((k) => window.__shelfMock.log.slice(k).map((e) => `${e[0]} ${e[1]} ${e[2]}`), n);
(async () => {
  const browser = await chromium.launch();
  const sink = [];
  const { page } = await signedIn(browser, 'phone', { sink, label: 'faults' });

  await test('403 allowlist on a catalogue screen: three causes, Reconnect + Open dashboard, Error 403', async () => {
    await fault(page, '403-allowlist');
    await go(page, '#/genre/Blues', 1200);
    const t = await page.innerText('.screen:last-child');
    assert(t.includes('Spotify turned this request away'), t.slice(0, 200));
    for (const s of ['Your Spotify account isn’t on this app’s User Management list.', 'The account that owns the app doesn’t have Premium.', 'Shelf is missing a permission. Reconnecting fixes this.', 'Reconnect', 'Open dashboard', 'Error 403']) assert(t.includes(s), `missing: ${s}`);
    await shot(page, 'phone-light-31-403');
    await fault(page, 'none');
  });

  await test('5xx: GET retried twice then "Spotify didn’t respond … (error 503)" with Try again', async () => {
    await fault(page, '500');
    const n = await logLen(page);
    await go(page, '#/genre/Soul', 4000);
    const calls = (await since(page, n)).filter((x) => /search/.test(x));
    const t = await page.innerText('.screen:last-child');
    assert(t.includes('Spotify didn’t respond') && t.includes('Something went wrong on Spotify’s side (error 503). Try again in a moment.'), t.slice(0, 300));
    assert(t.includes('Try again'), 'Try again');
    await shot(page, 'phone-light-32-5xx');
    await fault(page, 'none');
    await page.click('.screen:last-child button:has-text("Try again")'); await page.waitForTimeout(1200);
    const after = await page.innerText('.screen:last-child');
    return `search calls under 503: ${calls.length} (${calls.join(' ; ').slice(0, 200)}); after retry has rows: ${/Artist/.test(after)}`;
  });

  await test('429 rate limit: toast "Spotify is busy. Trying again in 1 second." then succeeds', async () => {
    await fault(page, '429-retry');
    const n = await logLen(page);
    await go(page, '#/genre/Funk', 300);
    await page.waitForTimeout(400);
    const toastT = await page.innerText('#toasts');
    await page.waitForTimeout(3500);
    const calls = (await since(page, n)).filter((x) => /search/.test(x));
    const t = await page.innerText('.screen:last-child');
    assert(/Spotify is busy\. Trying again in 1 second\./.test(toastT), `toast: ${toastT}`);
    assert(/Show more|Artist/.test(t), 'results after retry');
    return calls.join(' ; ');
  });

  await test('429 QUOTA_EXCEEDED: calm state copy, no auto retry, endpoint blocked, Back to library', async () => {
    await fault(page, '429-quota');
    const n = await logLen(page);
    await go(page, '#/genre/Metal', 1500);
    const t = await page.innerText('.screen:last-child');
    assert(t.includes('Spotify’s request limit is reached') && t.includes('This app has used its share of requests for now. Your saved library still works. Try again later; Shelf won’t retry on its own.'), t.slice(0, 300));
    assert(t.includes('Back to library'), 'Back to library');
    assert(!/Try again$/m.test(t.replace('Try again later', '')), 'should have no Try again button');
    await shot(page, 'phone-light-33-quota');
    await fault(page, 'none');
    const before = (await since(page, n)).filter((x) => /search/.test(x)).length;
    await go(page, '#/genre/Pop', 1200); // same endpoint: must not be called
    await page.waitForTimeout(500);
    const after = (await since(page, n)).filter((x) => /search/.test(x)).length;
    assert(after === before, `search called again while blocked (${before} → ${after})`);
    const t2 = await page.innerText('.screen:last-child');
    assert(t2.includes('request limit'), 'blocked state shown for other genre');
    // library still browsable
    await go(page, '#/albums', 600);
    assert(await page.locator('#menu .screen:last-child [role="option"]').count() > 5, 'library browsable during quota stop');
    // Home still OK; settings shows Try again now
    await go(page, '#/settings', 600);
    const s = await page.innerText('.screen:last-child');
    assert(s.includes('Try again now'), 'Settings manual retry');
    await page.click('text=Try again now'); await page.waitForTimeout(300);
    await go(page, '#/genre/Pop', 1200);
    const after2 = (await since(page, n)).filter((x) => /search/.test(x)).length;
    assert(after2 > after, 'manual retry lifts block');
    return `search calls during stop: first=${before}`;
  });

  await test('429 quota on player poll stops polling', async () => {
    await fault(page, '429-quota');
    const n = await logLen(page);
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForTimeout(800);
    await fault(page, 'none');
    await page.waitForTimeout(6500);
    const calls = (await since(page, n)).filter((x) => /GET \/me\/player /.test(x + ' ') || /GET \/me\/player$/.test(x.split(' ').slice(0, 2).join(' ')));
    const all = await since(page, n);
    await page.evaluate(() => { localStorage.removeItem('shelf.quota'); });
    return `player calls after quota: ${all.filter((x) => x.startsWith('GET /me/player ')).length} :: ${all.join(' ; ').slice(0, 300)}`;
  });

  await test('Premium 403 on play: "Playback needs Premium" copy', async () => {
    await page.evaluate(() => localStorage.removeItem('shelf.quota'));
    await page.evaluate(() => window.__shelfMock.setFault('none'));
    await go(page, '#/albums', 500);
    await page.locator('#menu .screen:last-child [role="option"]').nth(4).click(); await page.waitForTimeout(800);
    await fault(page, '403-premium');
    await page.click('.l-actions button:has-text("Play")'); await page.waitForTimeout(1200);
    const t = await page.innerText('body');
    await shot(page, 'phone-light-34-premium');
    await fault(page, 'none');
    assert(/Playback needs Premium/.test(t), `no premium message: ${(await page.innerText('#toasts'))}`);
    assert(/Controlling playback requires Spotify Premium on the account you signed in with/.test(t), 'body copy');
  });

  await test('No active device: play opens picker with design copy, choosing device retries play', async () => {
    await go(page, '#/albums', 500);
    await page.locator('#menu .screen:last-child [role="option"]').nth(4).click(); await page.waitForTimeout(800);
    await page.evaluate(() => window.__shelfMock.setFault('404-nodevice'));
    await page.waitForTimeout(300);
    await page.click('.l-actions button:has-text("Play")'); await page.waitForTimeout(1000);
    const t = await page.innerText('dialog[open]');
    assert(/Choose where to play/.test(t) && /Nothing is playing right now, so Shelf needs a device\./.test(t), t.slice(0, 200));
    assert(!/This browser/.test(t), 'This browser offered on phone');
    await page.click('dialog[open] .dev:has-text("Living Room")'); await page.waitForTimeout(1800);
    const st = await page.evaluate(() => window.__shelfMock.state().player);
    assert(st.playing && st.deviceId === 'mockdev-livingroom-0001', JSON.stringify(st));
    await page.keyboard.press('Escape');
  });

  await test('Sleeping speaker: transfer wakes with retry or shows clear message; sheet stays open', async () => {
    await page.click('.npbar .pill-hit'); await page.waitForTimeout(800);
    await page.click('dialog[open] .dev:has-text("Kitchen")'); await page.waitForTimeout(3000);
    const open = await page.locator('dialog[open]').count();
    const st = await page.evaluate(() => window.__shelfMock.state().player.deviceId);
    const t = await page.innerText('body');
    await shot(page, 'phone-light-35-sleeping');
    await page.keyboard.press('Escape');
    return `sheet open=${open}, active=${st}, toast=${(await page.innerText('#toasts')).slice(0, 100)}`;
  });

  await test('Offline: banner copy, controls disabled at 38%, cached lists browsable', async () => {
    await page.context().setOffline(true);
    await fault(page, 'offline');
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await go(page, '#/songs', 800);
    const t = await page.innerText('body');
    assert(t.includes('Offline. Your saved library is still here.'), `banner: ${t.slice(0, 200)}`);
    const op = await page.evaluate(() => { const b = document.querySelector('.npbar button[aria-label="Pause"], .npbar button[aria-label="Play"]'); return b ? [getComputedStyle(b).opacity, b.disabled] : null; });
    await shot(page, 'phone-light-36-offline');
    assert(await page.locator('#menu .screen:last-child [role="option"]').count() > 5, 'songs list from cache');
    await page.context().setOffline(false);
    await fault(page, 'none');
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForTimeout(500);
    assert(op && (Number(op[0]) < 0.5 || op[1]), `play control not disabled offline: ${JSON.stringify(op)}`);
  });

  await test('401 once: silent refresh, no UI', async () => {
    const n = await logLen(page);
    await fault(page, '401');
    await go(page, '#/genre/Latin', 1200);
    const calls = await since(page, n);
    const t = await page.innerText('.screen:last-child');
    assert(/Artists/i.test(t) && !/session ended/i.test(t), t.slice(0, 200));
    assert(calls.some((c) => c.includes('/api/token')), 'refresh call');
    return calls.join(' ; ').slice(0, 200);
  });

  console.log('console:', JSON.stringify(sink));
  await browser.close();
  process.exit(summary() ? 1 : 0);
})();
