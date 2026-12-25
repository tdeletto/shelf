// Round 15b: covers and library shuffle with 0/1/2 albums, a tiny library, long titles, first sync still running.
const { chromium, signedIn, go, shot, watch, VIEWPORTS } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const lib = (p, fn, arg) => p.evaluate(`(async (arg) => { const lib = await import(new URL('js/library.js', location.href).href); const S = await import(new URL('js/spotify.js', location.href).href); return (${fn})(lib, S, arg); })(${JSON.stringify(arg ?? null)})`);
const row = (p) => p.locator('#menu [role="option"]', { hasText: 'Shuffle my library' });
(async () => {
  const browser = await chromium.launch(); const sink = [];
  const { page: p, ctx } = await signedIn(browser, 'phone', { sink });
  const keep = (n) => lib(p, async (l, S, n) => { await S.removeFromLibrary(l.albums('title').slice(n).map((a) => a.uri)); await l.sync(); return l.albums('title').length; }, n);
  await test('Very long title: one line, nothing overflows, full name in the tooltip', async () => {
    await lib(p, (l) => { l.albums('title')[0].name = 'An Extremely Long Album Title '.repeat(8).trim(); }); await go(p, '#/covers', 900); await p.focus('.cv-stage'); await p.keyboard.press('Home'); await p.waitForTimeout(3000);
    const r = await p.$eval('.cv-title', (e) => ({ h: e.clientHeight, right: e.getBoundingClientRect().right, tip: e.title.length })); assert(r.h <= 46 && r.right <= 390 && r.tip > 200, JSON.stringify(r));
  });
  await test('Two albums, then one: arrows, flick, dice, songs', async () => {
    assert(await keep(2) === 2); await p.waitForTimeout(400); await p.focus('.cv-stage'); await p.keyboard.press('End'); await p.waitForTimeout(700); assert(await p.$eval('.cv-scrub', (e) => e.value) === '1'); await p.click('.cv-lucky'); await p.waitForTimeout(900); assert(await p.$eval('.cv-scrub', (e) => e.value) === '0', 'dice');
    await p.focus('.cv-stage'); await p.keyboard.press('End'); await p.waitForTimeout(700);
    assert(await keep(1) === 1); await p.waitForTimeout(400); await p.click('.cv-lucky'); await p.focus('.cv-stage'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); await p.waitForSelector('.cv-back .trk'); await shot(p, 'phone-light-r15-one-album'); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    assert(await p.locator('.cv-c:not([hidden])').count() === 1);
  });
  await test('No albums: empty state while open; saving one brings the covers back', async () => {
    const uri = await lib(p, (l) => l.albums('title')[0].uri); await keep(0); await p.waitForTimeout(400); assert(/No saved albums/.test(await p.innerText('#menu'))); await shot(p, 'phone-light-r15-no-albums');
    await lib(p, (l, S, u) => l.setAlbumSaved(u.split(':').pop(), true), uri); await p.waitForSelector('.cv-c.on'); await keep(0);
  });
  await test('Shuffle my library: three songs all play; hidden when the library has no songs', async () => {
    await lib(p, async (l, S) => { await S.removeFromLibrary(l.songs(false).slice(3).map((t) => t.uri)); await l.sync(); }); await go(p, '#/', 700); assert(/3 songs/.test(await row(p).innerText()), await row(p).innerText());
    await row(p).click(); await p.waitForSelector('dialog[open] .dev'); await p.locator('dialog[open] .dev', { hasText: 'Living Room' }).click(); await p.waitForTimeout(1200); assert(await p.evaluate(() => { const s = window.__shelfMock.state().player; return s.playing && s.list === 3; }));
    await p.keyboard.press('Escape'); await lib(p, async (l, S) => { await S.removeFromLibrary(l.songs(false).map((t) => t.uri)); await l.sync(); }); await p.waitForTimeout(600); assert(await row(p).count() === 0, 'hidden');
  });
  await ctx.close();
  await test('Covers opened while the first sync runs: progress, then covers, keeping the place as albums arrive', async () => {
    const c = await browser.newContext(VIEWPORTS.phone); const q = await c.newPage(); watch(q, sink, 'early');
    await q.goto('http://127.0.0.1:8000/?mock=1'); await q.waitForFunction(() => !!window.__shelfMock); await q.evaluate(() => window.__shelfMock.setConfig({ latency: 250, fault: 'none' }));
    await q.click('.btn-signin'); await q.waitForSelector('#mock-agree'); await q.$eval('#mock-agree', (b) => b.click()); await q.waitForFunction(() => !!localStorage.getItem('shelf.tokens'));
    await go(q, '#/covers', 300); const early = await q.innerText('#menu'); await q.evaluate(() => window.__shelfMock.setConfig({ latency: 5 })); await q.waitForSelector('.cv-c img', { timeout: 60000 }); await q.waitForFunction(async () => (await import(new URL('js/library.js', location.href).href)).hasData(), null, { timeout: 60000 }); await q.waitForTimeout(500);
    assert(/Loading your library/.test(early) && await q.locator('.cv-c img').count() > 1 && await q.$eval('.cv-scrub', (e) => e.max) === '399', early.slice(0, 80)); await c.close();
  });
  await test('No console errors', async () => assert(!sink.length, JSON.stringify(sink.slice(0, 5))));
  await browser.close(); summary();
})();
