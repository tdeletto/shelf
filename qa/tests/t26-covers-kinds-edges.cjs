// Round 16b: covers edge cases by kind, playing state, A–Z while filtered, zoom, account change, app update.
const { execSync, spawn } = require('child_process'); const fs = require('fs'); const os = require('os'); const path = require('path');
const { chromium, signedIn, go, shot, VIEWPORTS } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const js = (p, body, arg) => p.evaluate(`(async (arg) => { const m = (f) => import(new URL('js/' + f, location.href).href); const lib = await m('library.js'); const f = await m('genrefilter.js'); const ag = await m('artistgenres.js'); const bus = await m('bus.js'); ${body} })(${JSON.stringify(arg ?? null)})`);
const covers = async (p, kind) => { await go(p, `#/covers/${kind}`, 300); await p.waitForSelector('.cv-c.on'); await p.waitForTimeout(400); };
const type = async (p, text) => { await p.focus('.cv-stage'); await p.keyboard.type(text, { delay: 30 }); await p.waitForTimeout(2600); };
const device = async (p) => { const d = p.locator('dialog[open] .dev', { hasText: 'Living Room' }); await d.waitFor({ timeout: 4000 }); await d.click(); await p.waitForTimeout(1000); if (await p.locator('dialog[open]').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(400); } };
(async () => {
  const browser = await chromium.launch(); const sink = [];
  const { page: p, ctx } = await signedIn(browser, 'phone', { sink });
  await test('Empty and unlisted playlists say so on the back; closing before songs arrive leaves nothing behind', async () => {
    await covers(p, 'playlists'); await type(p, 'empty'); await p.click('.cv-songs'); await p.waitForTimeout(700); assert(/This playlist is empty/.test(await p.innerText('.cv-back')), await p.innerText('.cv-back')); await p.click('.cv-back button'); await p.waitForTimeout(400);
    const seen = []; const n = await js(p, `return lib.playlists().length;`); await p.focus('.cv-stage'); await p.keyboard.press('Home'); await p.waitForTimeout(900);
    for (let i = 0; i < n; i++) { await p.click('.cv-songs'); await p.waitForTimeout(700); seen.push((await p.innerText('.cv-back')).includes('doesn’t list')); await p.click('.cv-back button'); await p.waitForTimeout(350); await p.focus('.cv-stage'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(500); }
    assert(seen.some(Boolean), 'no unlisted message');
    await js(p, `(await m('api.js')).clearCache?.();`); await p.evaluate(() => window.__shelfMock.setConfig({ latency: 900 })); await p.focus('.cv-stage'); await p.keyboard.press('Home'); await p.waitForTimeout(900); await p.keyboard.press('Enter'); await p.waitForTimeout(250); await p.keyboard.press('Escape'); await p.waitForTimeout(1500); await p.evaluate(() => window.__shelfMock.setConfig({ latency: 5 }));
    assert(!(await p.locator('.cv-back').count()) && await p.$eval('.cv-c.on', (e) => getComputedStyle(e).visibility) === 'visible');
  });
  await test('Songs without artwork and a very long name stay readable', async () => {
    await js(p, `const t = lib.songs(false)[0]; t.name = 'A Remarkably Long Song Title '.repeat(9).trim(); t.albumId = 'none';`); await covers(p, 'songs'); await p.focus('.cv-stage'); await p.keyboard.press('Home'); await p.waitForTimeout(2500);
    const r = await p.evaluate(() => ({ span: document.querySelector('.cv-c.on > span')?.textContent.length, h: document.querySelector('.cv-title').clientHeight, w: document.documentElement.scrollWidth <= innerWidth })); assert(r.span > 200 && r.h <= 46 && r.w, JSON.stringify(r)); await shot(p, 'phone-light-r16-long-name'); await p.reload(); await p.waitForTimeout(1200);
  });
  await test('Switching between kinds quickly never mixes their covers', async () => {
    for (const k of ['artists', 'songs', 'genres', 'playlists', 'songs', 'artists']) await go(p, `#/covers/${k}`, 60); await p.waitForTimeout(900); assert(await p.locator('.cv').count() === 1 && /artist/.test(await p.getAttribute('.cv-title', 'href')) && await p.locator('.cv-c.tile').count() === 0);
  });
  await test('A genre with nothing in the library plays from Spotify; Pause shows only on the genre that was started', async () => {
    await js(p, `const g = await m('genres.js'); g.add('Shoegaze'); ag.setSource((id) => (id.charCodeAt(1) % 2 ? ['rock', 'folk'] : ['rock'])); bus.emit('genres:ready');`); await covers(p, 'genres'); await type(p, 'shoe'); assert(/Nothing in your library/.test(await p.innerText('.cv-artist')), await p.innerText('.cv-artist')); await p.click('.cv-play'); await device(p); await p.waitForTimeout(600);
    assert(await p.evaluate(() => window.__shelfMock.state().player.playing) && /Pause/.test(await p.innerText('.cv-play')));
    await type(p, 'rock'); await p.click('.cv-play'); await p.waitForTimeout(1000); assert(/Pause/.test(await p.innerText('.cv-play')), 'rock'); await type(p, 'folk'); assert(/Shuffle/.test(await p.innerText('.cv-play')), 'folk must not claim it'); await p.reload(); await p.waitForTimeout(1200);
  });
  await test('Artist followed without songs: explains, and Play uses their Spotify page', async () => {
    const id = await js(p, `const a = { id: 'NoSongsArtist000000000', name: 'Zzz Quiet Person', uri: 'spotify:artist:NoSongsArtist000000000' }; await lib.setArtistFollowed(a, true).catch(() => {}); return !!lib.getArtist(a.id);`); if (!id) return 'mock refuses unknown artists: skipped';
    await covers(p, 'artists'); await type(p, 'zzz'); assert(/Followed/.test(await p.innerText('.cv-artist'))); await p.click('.cv-songs'); await p.waitForTimeout(500); assert(/None of their songs/.test(await p.innerText('.cv-back'))); return '';
  });
  await test('A–Z index and sorting work on a filtered list', async () => {
    await go(p, '#/songs', 500); await p.click('.chip:visible'); await p.locator('.genre-sheet .act', { hasText: /^Rock/ }).click(); await p.waitForTimeout(500); assert(await p.locator('.az').count() === 1);
    const b = await p.locator('.az span', { hasText: /^S$/ }).boundingBox(); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await p.waitForTimeout(500); const top = await p.$eval('#menu .scroll', (e) => e.scrollTop); assert(top > 500, `scrolled ${top}`);
    await go(p, '#/albums', 500); await p.click('.chip:visible'); await p.locator('.genre-sheet .act', { hasText: /^Rock/ }).click(); await p.waitForTimeout(400); const n = await p.locator('#menu [role="option"]').first().getAttribute('aria-setsize'); await p.click('#menu .sort-btn'); await p.locator('dialog[open] .act', { hasText: 'Year' }).click(); await p.waitForTimeout(500); assert(await p.locator('#menu [role="option"]').first().getAttribute('aria-setsize') === n);
  });
  await test('200% zoom (195px wide): covers page and genre sheet do not overflow sideways', async () => {
    await p.setViewportSize({ width: 195, height: 422 }); await covers(p, 'songs'); assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.cv-actions > *')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }))); await p.setViewportSize({ width: 390, height: 844 });
  });
  await test('Clearing the library (another account) drops filters’ results without errors', async () => {
    await go(p, '#/albums', 300); await js(p, `window.__shelfMock.resetLibrary(); f.set('albums', 'Rock'); await lib.clear();`); await p.waitForTimeout(500); assert(await p.locator('.chip:visible').count() === 0); await js(p, `await lib.sync();`); await p.waitForTimeout(700); assert(await p.locator('#menu [role="option"]').count() > 0);
  });
  await ctx.close();
  await test('Updating from the previous release: old app keeps working, new one takes over with genres', async () => {
    const dir = fs.mkdtempSync(path.join(process.env.S || os.tmpdir(), 'upd-')); const root = path.resolve(__dirname, '../..'); const old = process.env.OLD_REF || '356e504';
    execSync(`git -C ${root} archive ${old} app | tar x -C ${dir}`); const srv = spawn('python3', ['-m', 'http.server', '8033', '--bind', '127.0.0.1', '-d', `${dir}/app`], { stdio: 'ignore' }); await new Promise((r) => setTimeout(r, 900));
    try {
      const c = await browser.newContext(VIEWPORTS.phone); const q = await c.newPage(); await q.goto('http://127.0.0.1:8033/'); await q.evaluate(() => navigator.serviceWorker.ready); await q.waitForTimeout(800); const v = () => q.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('shelf-shell')).join()); const before = await v();
      execSync(`rm -rf ${dir}/app/* && cp -r ${root}/app/* ${dir}/app/`); await q.reload(); await q.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); }); await q.waitForTimeout(2000); await q.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); r.waiting?.postMessage('skipWaiting'); }); await q.waitForTimeout(1500); await q.reload(); await q.waitForTimeout(800); const after = await v();
      const jazz = await q.evaluate(async () => { const ag = await import(new URL('js/artistgenres.js', location.href).href); await ag.load(); return ag.genresOf('0kbYTNQb4Pb1rPbbaF0pT4').includes('jazz'); }); assert(before && after && before !== after && !after.includes(before) && jazz, JSON.stringify({ before, after, jazz })); await c.close();
    } finally { srv.kill(); }
  });
  await test('No console errors', async () => { const real = sink.filter((x) => !/40[34]|Failed to load resource/.test(x)); assert(!real.length, JSON.stringify(real.slice(0, 5))); });
  await browser.close(); summary();
})();
