// Round 14: remove/add playlists: page toggle, menus, Undo, delete confirmation, permission on first use, failure.
const { chromium, signedIn, go, shot } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const SCOPE = 'playlist-modify-public';
const rows = (p) => p.$$eval('#menu [role="option"]', (r) => r.map((x) => x.innerText.split('\n')[0]));
const saved = (p) => p.evaluate(() => window.__shelfMock.state().playlists.length);
const toasts = (p) => p.innerText('#toasts').catch(() => '');
const TOG = 'button[aria-label^="Add "][aria-label$=" to library"]:visible';
async function openPl(p, name) {
  await go(p, '#/playlists', 600);
  await p.locator('#menu [role="option"]', { hasText: name }).first().click();
  await p.waitForSelector(`.l-actions ${TOG}`); await p.waitForTimeout(500);
}
const toggle = (p) => p.locator(`.l-actions ${TOG}`).last();

(async () => {
  const browser = await chromium.launch(); const sink = [];
  await test('Someone else’s playlist: toggle removes at once, survives reload; list updates', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink });
    await openPl(p, 'Friends Mix'); await shot(p, 'phone-light-r14-playlist');
    assert(await toggle(p).getAttribute('aria-pressed') === 'true', 'pressed');
    const box = await toggle(p).boundingBox(); assert(box.width >= 44 && box.height >= 44, JSON.stringify(box));
    await toggle(p).click(); await p.waitForTimeout(500);
    assert(/Removed from your library/.test(await toasts(p)) && await saved(p) === 6, 'removed');
    assert(await toggle(p).getAttribute('aria-pressed') === 'false', 'unpressed');
    await go(p, '#/playlists', 600); assert(!(await rows(p)).includes('Friends Mix'), 'gone');
    await p.reload(); await p.waitForTimeout(1200); assert(!(await rows(p)).includes('Friends Mix'), 'gone after reload');
    await ctx.close();
  });
  await test('Undo puts it back in the same place', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink });
    await go(p, '#/playlists', 600); const before = await rows(p);
    await openPl(p, 'Friends Mix'); await toggle(p).click(); await p.click('#toasts .toast-act'); await p.waitForTimeout(500);
    await go(p, '#/playlists', 600); const after = await rows(p);
    assert(JSON.stringify(before) === JSON.stringify(after) && await saved(p) === 7, JSON.stringify({ before, after }));
    await ctx.close();
  });
  await test('Own playlist: asks first; Cancel keeps it; Delete removes it', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink });
    await openPl(p, 'Empty for Now'); await toggle(p).click(); await p.waitForSelector('.btn-delete-playlist'); await p.waitForTimeout(400);
    await shot(p, 'phone-light-r14-delete');
    await p.click('dialog[open] button:text-is("Cancel")'); await p.waitForTimeout(500); assert(await saved(p) === 7, 'kept');
    await toggle(p).click(); await p.click('.btn-delete-playlist'); await p.waitForTimeout(600); assert(await saved(p) === 6, 'deleted');
    assert(await toggle(p).getAttribute('aria-pressed') === 'false', 'repainted');
    await ctx.close();
  });
  await test('Desktop: right-click a row → Remove from library; own row says Delete playlist; page ⋯ menu repaints toggle', async () => {
    const { page: p, ctx } = await signedIn(browser, 'desktop', { sink });
    await go(p, '#/playlists', 600);
    const row = (n) => p.locator('#menu [role="option"]', { hasText: n }).first();
    await row('Road Trip').click({ button: 'right' }); await p.waitForSelector('dialog[open] .act');
    assert(/Delete playlist/.test(await p.innerText('dialog[open]')), 'own label'); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await openPl(p, 'Someone Else'); await p.locator('.l-actions button[aria-label="More"]:visible').click();
    await p.click('dialog[open] .act:has-text("Remove from library")'); await p.waitForTimeout(600);
    assert(await saved(p) === 6 && await toggle(p).getAttribute('aria-pressed') === 'false', 'menu removal');
    assert(!(await rows(p)).some((r) => /Someone Else/.test(r)), 'list column updated');
    await ctx.close();
  });
  await test('Older sign-in: nothing sent; permission sheet → consent → back on the playlist, then removal works', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink });
    await p.evaluate((s) => window.__shelfMock.dropScopes([s]), SCOPE);
    await openPl(p, 'Friends Mix'); await toggle(p).click(); await p.waitForSelector('.btn-playlist-scope'); await p.waitForTimeout(400);
    await shot(p, 'phone-light-r14-permission'); assert(await saved(p) === 7, 'untouched');
    await p.click('.btn-playlist-scope'); await p.waitForSelector('#mock-agree');
    assert((await p.innerText('.authorize-url')).includes(SCOPE), 'asks for scope'); await p.click('#mock-agree');
    await p.waitForURL(/#\/playlist\//); await p.waitForSelector(`.l-actions ${TOG}`); await p.waitForTimeout(600);
    await toggle(p).click(); await p.waitForTimeout(600); assert(await saved(p) === 6, 'removed');
    await ctx.close();
  });
  await test('Older sign-in: other 403s are not blamed on the playlist permission (unlisted playlist stays calm)', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink: [] });
    await p.evaluate((s) => window.__shelfMock.dropScopes([s]), SCOPE);
    await openPl(p, 'Private Radio'); await p.waitForTimeout(800);
    const t = await p.innerText('body'); assert(/doesn’t list these songs/.test(t) && !/missing a permission/.test(t), t.slice(0, 200));
    await ctx.close();
  });
  await test('Spotify error: playlist comes back, message shown', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink: [] });
    await openPl(p, 'Friends Mix'); await p.evaluate(() => window.__shelfMock.setFault('500'));
    await toggle(p).click(); await p.waitForFunction(() => /didn’t respond/.test(document.getElementById('toasts').innerText), null, { timeout: 15000 });
    assert(await toggle(p).getAttribute('aria-pressed') === 'true', 'restored');
    await ctx.close();
  });
  await test('320px: action row fits', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink });
    await p.setViewportSize({ width: 320, height: 640 }); await openPl(p, 'Friends Mix'); await shot(p, 'phone-320-light-r14-playlist');
    const over = await p.evaluate(() => { const a = [...document.querySelectorAll('.l-actions')].filter((e) => e.offsetParent).pop(); return Math.max(...[...a.children].map((c) => c.getBoundingClientRect().right)); });
    assert(over <= 320, over); await ctx.close();
  });
  await test('Playlist from search can be added', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink });
    await openPl(p, 'Friends Mix'); await toggle(p).click(); await p.waitForTimeout(500); const h = await p.evaluate(() => location.hash);
    await p.reload(); await p.waitForTimeout(1200); await go(p, h, 900); await toggle(p).click(); await p.waitForTimeout(500);
    assert(await saved(p) === 7 && /Added to your library/.test(await toasts(p)), 'added');
    await go(p, '#/playlists', 600); assert((await rows(p))[0] === 'Friends Mix', 'at the top'); await ctx.close();
  });
  await test('No console errors', async () => assert(!sink.length, JSON.stringify(sink.slice(0, 5))));
  await browser.close(); summary();
})();
