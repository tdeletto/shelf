// Screenshot every screen at a given viewport + scheme. Usage: node shots.cjs phone light
const { chromium, signedIn, go, shot } = require('./lib.cjs');
const [vp = 'phone', scheme = 'light'] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch();
  const sink = [];
  const { page } = await signedIn(browser, vp, { colorScheme: scheme, sink, reducedMotion: 'reduce' });
  const p = (n) => `${vp}-${scheme}-${n}`;
  const desk = vp === 'desktop' || vp === 'wide';
  await page.waitForTimeout(300);
  await shot(page, p('01-home'));
  await go(page, '#/artists'); await shot(page, p('02-artists'));
  const firstArtist = await page.evaluate(() => [...document.querySelectorAll('#menu [role="option"]')].map(o => o.id)[3]);
  // artist via click
  await page.locator('#menu .screen:last-child [role="option"]').nth(3).click(); await page.waitForTimeout(700);
  await shot(page, p('03-artist'));
  const artistHash = await page.evaluate(() => location.hash);
  const aid = (artistHash.match(/artist\/([^/?]+)/) || [])[1];
  if (aid) {
    await go(page, `#/artist/${aid}/songs`, 600); await shot(page, p('04-artist-songs'));
    await go(page, `#/artist/${aid}/more`, 800); await shot(page, p('05-artist-more'));
  }
  await go(page, '#/albums'); await shot(page, p('06-albums'));
  await page.locator('#menu .screen:last-child [role="option"]').nth(1).click(); await page.waitForTimeout(800);
  await shot(page, p('07-album'));
  await shot(page, p('07b-album-full'), { fullPage: true });
  await go(page, '#/songs'); await shot(page, p('08-songs'));
  await go(page, '#/genres'); await shot(page, p('09-genres'));
  await go(page, '#/genre/Folk', 900); await shot(page, p('10-genre'));
  await go(page, '#/playlists'); await shot(page, p('11-playlists'));
  await page.locator('#menu .screen:last-child [role="option"]').nth(0).click(); await page.waitForTimeout(900);
  await shot(page, p('12-playlist'));
  await go(page, '#/search', 500); await shot(page, p('13-search-empty'));
  await page.fill('#search-input', 'the'); await page.waitForTimeout(900); await shot(page, p('14-search-all'));
  await page.click('[role="tab"]:has-text("Albums")'); await page.waitForTimeout(700); await shot(page, p('15-search-albums'));
  await go(page, '#/settings', 500); await shot(page, p('16-settings')); await shot(page, p('16b-settings-full'), { fullPage: true });
  // play something
  await go(page, '#/albums'); await page.locator('#menu .screen:last-child [role="option"]').nth(1).click(); await page.waitForTimeout(800);
  await page.click('button:has-text("Play")'); await page.waitForTimeout(900);
  await shot(page, p('17-picker-nodevice'));
  const dev = page.locator('.dev').filter({ hasText: 'Living Room' }).first();
  if (await dev.count()) { await dev.click(); await page.waitForTimeout(1500); }
  await shot(page, p('18-picker-after'));
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  await shot(page, p('19-playing-bar'));
  if (desk) await page.keyboard.press('Shift+N'); else await go(page, '#/now', 800);
  await page.waitForTimeout(800); await shot(page, p('20-nowplaying'));
  if (desk) await page.keyboard.press('Shift+Q'); else await go(page, '#/queue', 800);
  await page.waitForTimeout(800); await shot(page, p('21-queue'));
  console.log('console:', JSON.stringify(sink, null, 1));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
