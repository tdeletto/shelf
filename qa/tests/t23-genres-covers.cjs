// Round 16: genre filters, Shuffle a genre, covers for artists, songs, playlists and genres.
const { chromium, signedIn, go, shot } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const js = (p, body, arg) => p.evaluate(`(async (arg) => { const m = (f) => import(new URL('js/' + f, location.href).href); const lib = await m('library.js'); const f = await m('genrefilter.js'); const ag = await m('artistgenres.js'); ${body} })(${JSON.stringify(arg ?? null)})`);
const st = (p) => p.evaluate(() => window.__shelfMock.state().player);
const pick = async (p, name) => { await p.click('.chip:visible'); await p.locator('.genre-sheet .act', { hasText: new RegExp(`^${name}`) }).first().click(); await p.waitForTimeout(500); };
const device = async (p) => { const d = p.locator('dialog[open] .dev', { hasText: 'Living Room' }); await d.waitFor({ timeout: 4000 }); await d.click(); await p.waitForTimeout(1000); if (await p.locator('dialog[open]').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(400); } };
const total = (p) => p.locator('#menu .lb [role="option"]').first().getAttribute('aria-setsize').then(Number);
(async () => {
  const browser = await chromium.launch(); const sink = [];
  const { page: p, ctx } = await signedIn(browser, 'phone', { sink });
  await test('Genre names: families match, look-alikes do not', async () => {
    const bad = await js(p, `return arg.filter(([g, n, want]) => ag.covers(g, n) !== want);`, [['Folk', 'indie folk', true], ['Folk', 'folk music', true], ['Hip hop', 'gangsta rap', true], ['Hip hop', 'hip-hop', true], ['Blues', 'rhythm and blues', false], ['R&B', 'contemporary R&B', true], ['R&B', 'rhythm and blues', true], ['Reggae', 'dubstep', false], ['Reggae', 'dub', true], ['Rock', 'krautrock', true], ['Electronic', 'deep house', true], ['Pop', 'K-pop', true], ['Hip hop', 'trapeze', false], ['Metal', 'rock music', false], ['Singer-songwriter', 'singer-songwriter', true], ['Latin', 'bossa nova', true]]);
    assert(!bad.length, JSON.stringify(bad));
  });
  for (const kind of ['albums', 'songs', 'artists']) {
    await test(`${kind}: filter narrows to the genre, the count matches, clearing restores`, async () => {
      await go(p, `#/${kind}`, 600); const before = await total(p); await pick(p, 'Folk'); const after = await total(p);
      const want = await js(p, `const list = arg === 'songs' ? lib.songs(false) : lib[arg](); const g = (as) => { for (const a of as) { const t = ag.genresOf(a.id); if (t.length) return t; } return []; };
        return list.filter((x) => { let as = arg === 'artists' ? [x] : x.artists; let t = g(as); if (!t.length && arg === 'albums') t = [...new Set(lib.albumTracks(x.id).flatMap((s) => s.artists).flatMap((a) => ag.genresOf(a.id)))]; return t.includes('folk'); }).length;`, kind);
      assert(after > 0 && after < before && after === want, JSON.stringify({ before, after, want })); await shot(p, `phone-light-r16-${kind}-folk`);
      await p.click('.chip-x'); await p.waitForTimeout(400); assert(await total(p) === before, 'cleared'); return JSON.stringify({ before, after });
    });
  }
  await test('Playlists: songs are read once, unlisted ones are left out and explained, then cached', async () => {
    await js(p, `const bus = await m('bus.js'); ag.setSource((id) => (id.charCodeAt(0) % 3 ? ['rock'] : ['folk'])); bus.emit('genres:ready');`); await go(p, '#/playlists', 500); const n = await total(p); await p.click('.chip:visible'); await p.waitForSelector('.gp-list .act'); const note = await p.innerText('.gp-note'); const opt = p.locator('.genre-sheet .act').nth(1); const name = (await opt.innerText()).split('\n')[0]; await shot(p, 'phone-light-r16-genre-sheet'); await opt.click(); await p.waitForTimeout(400);
    const k = await total(p); assert(k >= 1 && k <= n && /quarter/.test(note), JSON.stringify({ n, k, note }));
    const calls = await js(p, `const a = performance.now(); let c = 0; const t = (await m('transport.js')).transport; const o = t.fetch; t.fetch = (...x) => { c++; return o(...x); }; await f.loadPlaylists(); t.fetch = o; return c;`); assert(calls === 0, `refetched ${calls}`); await p.click('.chip-x'); await p.reload(); await p.waitForTimeout(1200); return `${name} ${k}/${n}: ${note}`;
  });
  await test('Filter carries into covers and back, and covers show only matching albums', async () => {
    await go(p, '#/albums', 500); await pick(p, 'Jazz'); const n = await total(p); await p.click('.covers-view'); await p.waitForSelector('.cv-c.on'); assert(Number(await p.getAttribute('.cv-scrub', 'max')) + 1 === n); await p.click('.chip-x'); await p.waitForTimeout(400); assert(await p.getAttribute('.cv-scrub', 'max') === '399');
  });
  await test('A genre with no matches says so and can be cleared, in the list and in covers', async () => {
    await js(p, `f.set('albums', 'Zydeco');`); await p.waitForTimeout(300); assert(/No Zydeco albums/.test(await p.innerText('#menu'))); await go(p, '#/albums', 500); assert(/No Zydeco albums/.test(await p.innerText('#menu'))); await p.click('.empty .btn'); await p.waitForTimeout(400); assert(await total(p) === 400);
  });
  await test('Shuffle a genre: 100 songs, all of that genre', async () => {
    await go(p, '#/', 500); const bodies = []; await p.exposeFunction('__qaPlay', (b) => bodies.push(b)); await js(p, `const t = (await m('transport.js')).transport; const o = t.fetch; t.fetch = (u, x) => { if (/me\\/player\\/play/.test(u) && x?.body) window.__qaPlay(x.body); return o(u, x); };`);
    await p.locator('#menu [role="option"]', { hasText: 'Shuffle a genre' }).click(); await p.locator('.genre-sheet .act', { hasText: /^Rock/ }).click(); await device(p);
    const uris = JSON.parse(bodies.filter((b) => /uris/.test(b)).pop()).uris; const off = await js(p, `return arg.filter((u) => { const t = lib.getTrack(u.split(':')[2]); const known = t.artists.map((a) => ag.genresOf(a.id)).find((g) => g.length) || []; return !known.some((n) => ag.covers('Rock', n)); }).length;`, uris);
    assert(uris.length > 20 && uris.length <= 100 && new Set(uris).size === uris.length && off === 0, JSON.stringify({ n: uris.length, off })); return `${uris.length} songs`;
  });
  for (const [kind, one] of [['artists', 'artist'], ['songs', 'song'], ['playlists', 'playlist'], ['genres', 'genre']]) {
    await test(`${kind} covers: open from the list, move, ${kind === 'songs' ? 'tap plays' : 'turn over, play a song'}, Play/Pause, remembered from Home`, async () => {
      await go(p, `#/${kind}`, 500); await p.click('.covers-view'); await p.waitForSelector('.cv-c.on'); await p.waitForTimeout(500); assert(p.url().endsWith(`#/covers/${kind}`));
      await p.focus('.cv-stage'); await p.keyboard.press('Home'); await p.waitForTimeout(1800); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(1000); assert(await p.inputValue('.cv-scrub') === '2'); await shot(p, `phone-light-r16-covers-${kind}`);
      if (kind === 'songs') { const b = await p.locator('.cv-stage').boundingBox(); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); } else {
        await p.keyboard.press('Enter'); await p.waitForSelector('.cv-back .trk:not(.sk-trk)'); await p.waitForTimeout(400); await shot(p, `phone-light-r16-covers-${kind}-songs`); await p.locator('.cv-back .trk').nth(1).click(); }
      await p.waitForTimeout(1000); assert((await st(p)).playing && /Pause/.test(await p.innerText('.cv-play')), `${JSON.stringify(await st(p))} ${await p.innerText('.cv-play')}`);
      if (kind !== 'songs') { await p.focus('.cv-back .tracks'); await p.keyboard.press('Escape'); await p.waitForTimeout(500); }
      await p.click('.cv-play'); await p.waitForTimeout(800); assert(!(await st(p)).playing, 'paused'); await p.focus('.cv-stage'); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(900); await p.click('.cv-play'); await p.waitForTimeout(1000); assert((await st(p)).playing, 'plays next');
      await go(p, '#/', 400); await p.locator('#menu [role="option"]', { hasText: new RegExp(`^${kind}`, 'i') }).first().click(); await p.waitForTimeout(500); assert(p.url().endsWith(`#/covers/${kind}`), 'remembered'); await p.click('.list-view'); await p.waitForTimeout(500); assert(p.url().endsWith(`#/${kind}`), `list ${p.url()}`);
    });
  }
  await test('Songs covers: 5,000 songs, long flings at 4x slower processor', async () => {
    await go(p, '#/covers/songs', 800); const c = await ctx.newCDPSession(p); await c.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await p.evaluate(() => { window.__f = []; let l = performance.now(); const t = (n) => { window.__f.push(n - l); l = n; if (window.__f.length < 700) requestAnimationFrame(t); }; requestAnimationFrame(t); });
    const b = await p.locator('.cv-stage').boundingBox(); for (let k = 0; k < 4; k++) { await p.mouse.move(b.x + 330, b.y + 150); await p.mouse.down(); await p.mouse.move(b.x + 60, b.y + 150, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(700); }
    const f = await p.evaluate(() => window.__f.slice(2).sort((x, y) => x - y)); await c.send('Emulation.setCPUThrottlingRate', { rate: 1 }); const r = { p50: f[f.length >> 1], p95: f[Math.floor(f.length * 0.95)] }; assert(r.p50 < 18 && r.p95 < 34, JSON.stringify(r)); return JSON.stringify(r);
  });
  await test('320px and landscape: chip, section and controls do not collide', async () => {
    for (const [w, hh] of [[320, 568], [740, 360]]) { await p.setViewportSize({ width: w, height: hh }); await js(p, `f.set('songs', 'Singer-songwriter');`); await p.waitForTimeout(500);
      const r = await p.evaluate(() => { const R = (s) => { const e = document.querySelector(s); return e && e.offsetParent ? e.getBoundingClientRect() : null; }; const c = R('.cv-top .chips'); const s = R('.cv-sect'); const on = R('.cv-c.on'); const g = R('.cv-stage'); const rg = document.createRange(); if (s) rg.selectNodeContents(document.querySelector('.cv-sect')); const t = s && rg.getBoundingClientRect(); return { clash: !!(t && t.width && c.right > t.left), fit: on.top >= g.top - 1 && on.bottom <= g.bottom + 1, cover: Math.round(on.width) }; });
      await shot(p, `phone-light-r16-covers-${w}`); assert(!r.clash && r.fit, `${w}: ${JSON.stringify(r)}`); }
  });
  await ctx.close();
  await test('Desktop dark: every covers pane and the genre sheet are axe clean; filter reaches the pane', async () => {
    const { page: q, ctx: c } = await signedIn(browser, 'desktop', { sink, colorScheme: 'dark' }); const src = require('fs').readFileSync(require.resolve('axe-core/axe.min.js', { paths: [__dirname, `${__dirname}/..`] }), 'utf8'); const axe = (s) => q.evaluate(async (x) => (await axe.run(x, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 140)}`), s);
    await q.evaluate(src);
    for (const k of ['artists', 'songs', 'playlists', 'genres']) { await go(q, `#/${k}`, 500); await q.click('#menu .covers-view'); await q.waitForSelector('#pane .cv-c.on'); await q.waitForTimeout(700); await shot(q, `desktop-dark-r16-covers-${k}`); const v = [...await axe('#pane'), ...await axe('#menu')]; assert(!v.length, `${k}: ${v.join(' | ')}`); }
    await go(q, '#/artists', 500); await q.click('#menu .covers-view'); await q.waitForSelector('#pane .cv-c.on'); await q.click('#menu .chip'); await q.waitForSelector('.gp-list .act'); const v = await axe('dialog.genre-sheet'); assert(!v.length, v.join(' | ')); await q.locator('.genre-sheet .act', { hasText: /^Folk/ }).click(); await q.waitForTimeout(600); assert(Number(await q.getAttribute('.cv-scrub', 'max')) + 1 === await total(q), 'pane follows'); await c.close();
  });
  await test('No console errors', async () => assert(!sink.length, JSON.stringify(sink.slice(0, 5))));
  await browser.close(); summary();
})();
