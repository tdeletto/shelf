// Touch gestures via CDP: left-edge swipe back, swipe down to close Now Playing / sheet, pull-to-refresh, long-press menu.
const { chromium, signedIn, go, shot } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
async function swipe(cdp, x0, y0, x1, y1, steps = 10, ms = 200) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
  for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / steps, y: y0 + (y1 - y0) * i / steps }] }); await new Promise((r) => setTimeout(r, ms / steps)); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
(async () => {
  const browser = await chromium.launch();
  const sink = [];
  const { ctx, page } = await signedIn(browser, 'phone', { sink, label: 'touch' });
  const cdp = await ctx.newCDPSession(page);
  await test('Left-edge swipe goes back (Artists → Home)', async () => {
    await go(page, '#/', 300); await go(page, '#/artists', 700);
    await swipe(cdp, 5, 400, 250, 405);
    await page.waitForTimeout(700);
    const h = await page.evaluate(() => location.hash);
    assert(h === '#/' || h === '', `after edge swipe: ${h}`);
  });
  await test('Long-press (500ms) on a song opens the ⋯ menu', async () => {
    await go(page, '#/songs', 700);
    const box = await page.locator('#menu .screen:last-child [role="option"]').nth(2).boundingBox();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + 100, y: box.y + 20 }] });
    await page.waitForTimeout(700);
    const openMid = await page.locator('dialog[open]').count();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(400);
    const open = await page.locator('dialog[open]').count();
    globalThis.lp = `menu open while held=${openMid}, after lifting finger=${open}`;
    const st = await page.evaluate(() => window.__shelfMock.state().player.playing);
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    assert(open === 1 && !st, `${globalThis.lp}; started playing=${st}`);
  });
  await test('Pull-to-refresh on Albums triggers a library refresh', async () => {
    await go(page, '#/albums', 700);
    const n = await page.evaluate(() => window.__shelfMock.log.length);
    await swipe(cdp, 200, 150, 200, 450, 12, 400);
    await page.waitForTimeout(1500);
    const calls = await page.evaluate((k) => window.__shelfMock.log.slice(k).map((e) => e[1].split('?')[0]), n);
    assert(calls.includes('/me/albums'), `calls: ${calls.join(',')}`);
  });
  await test('Swipe down closes Now Playing', async () => {
    await go(page, '#/', 300);
    await go(page, '#/now', 900);
    await swipe(cdp, 195, 250, 195, 700, 10, 150);
    await page.waitForTimeout(700);
    const open = await page.evaluate(() => document.getElementById('np-layer').classList.contains('open'));
    assert(!open, 'still open');
  });
  await test('Swipe down closes the output sheet', async () => {
    await page.click('#np-layer button[aria-label="Close Now Playing"]').catch(() => {}); await page.waitForTimeout(500);
    await go(page, '#/', 500);
    await page.click('.npbar .pill-hit'); await page.waitForTimeout(800);
    const box = await page.locator('dialog[open]').boundingBox();
    await swipe(cdp, 195, box.y + 10, 195, box.y + 400, 10, 150);
    await page.waitForTimeout(700);
    const open = await page.locator('dialog[open]').count();
    assert(open === 0, 'sheet still open');
  });
  await test('Tap on compact bar (outside buttons) opens Now Playing', async () => {
    const b = await page.locator('.npbar .txt').boundingBox();
    await page.touchscreen.tap(b.x + 20, b.y + 10); await page.waitForTimeout(800);
    assert(/#\/now/.test(page.url()), page.url());
  });
  console.log('console:', JSON.stringify(sink));
  await browser.close();
  process.exit(summary() ? 1 : 0);
})();
