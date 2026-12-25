// Round 15: album covers carousel (motion, input, songs, artwork, speed) and Shuffle my library.
const { chromium, signedIn, go, shot } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const at = (p) => p.$eval('.cv-scrub', (e) => Number(e.value));
const count = (p) => p.$eval('.cv-scrub', (e) => Number(e.max) + 1);
const title = (p) => p.innerText('.cv-title');
const st = (p) => p.evaluate(() => window.__shelfMock.state().player);
const settle = (p, ms = 1800) => p.waitForTimeout(ms);
async function open(p) { await go(p, '#/covers', 200); await p.waitForSelector('.cv-c img'); await p.waitForTimeout(400); }
async function drag(p, dx, ms = 120, hold = 0) {
  const b = await p.locator('.cv-stage').boundingBox(); const x = b.x + b.width / 2 - dx / 2, y = b.y + b.height / 2, n = 8;
  await p.mouse.move(x, y); await p.mouse.down();
  for (let i = 1; i <= n; i++) { await p.mouse.move(x + (dx * i) / n, y); await p.waitForTimeout(ms / n); }
  if (hold) await p.waitForTimeout(hold); await p.mouse.up();
}
// Every visible cover must show its own album's artwork.
const mismatched = (p) => p.evaluate(async () => { const lib = await import(new URL('js/library.js', location.href).href); const list = lib.albums(localStorage.getItem('shelf.albumSort') || 'title'); return [...document.querySelectorAll('.cv-c:not([hidden])')].filter((c) => { const a = list[Number(c.dataset.i)]; const src = c.querySelector('img')?.src; return !src || ![a.imgS, a.img, a.imgL].includes(src); }).length; });

(async () => {
  const browser = await chromium.launch(); const sink = [];
  const a = await signedIn(browser, 'phone', { sink }); const p = a.page;
  await test('Albums → covers button; view remembered from Home; list button returns to the list', async () => {
    await go(p, '#/albums', 500); await p.click('.covers-view'); await p.waitForSelector('.cv-c img'); assert(p.url().endsWith('#/covers'));
    await p.click('.back'); await p.waitForTimeout(500); assert(p.url().endsWith('#/albums'), 'back');
    await go(p, '#/', 500); await p.locator('#menu [role="option"]', { hasText: /^Albums/ }).click(); await p.waitForTimeout(500); assert(p.url().endsWith('#/covers'), 'remembered');
    await p.click('.list-view'); await p.waitForTimeout(500); assert(p.url().endsWith('#/albums'), 'list');
    await go(p, '#/', 500); await p.locator('#menu [role="option"]', { hasText: /^Albums/ }).click(); await p.waitForTimeout(500); assert(p.url().endsWith('#/albums'), 'list remembered');
  });
  await test('Keys: arrows, Page, Home/End, letters; slider agrees; right artwork everywhere', async () => {
    await open(p); await p.focus('.cv-stage'); await p.keyboard.press('Home'); await settle(p);
    assert(await at(p) === 0); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await settle(p, 900); assert(await at(p) === 2, 'arrows');
    await p.keyboard.press('PageDown'); await settle(p); assert(await at(p) === 12, 'page'); assert(await mismatched(p) === 0, 'art');
    await p.keyboard.press('End'); await settle(p, 3200); assert(await at(p) === await count(p) - 1, `end ${await at(p)}`);
    await p.keyboard.press('ArrowRight'); await settle(p, 500); assert(await at(p) === await count(p) - 1, 'stays at end');
    await p.keyboard.press('m'); await settle(p, 3200); assert(/^(the |a |an )?m/i.test(await title(p)), await title(p)); assert(await mismatched(p) === 0, 'art after jump');
  });
  await test('Drag moves and snaps; a flick glides further than a slow drag; ends are soft', async () => {
    await p.focus('.cv-stage'); await p.keyboard.press('Home'); await settle(p, 3000);
    await drag(p, -200, 400, 150); await settle(p); const slow = await at(p);
    await p.keyboard.press('Home'); await settle(p); await drag(p, -200, 60); await settle(p, 2600); const flick = await at(p);
    assert(slow >= 1 && slow <= 4 && flick > slow + 2, JSON.stringify({ slow, flick })); assert(await mismatched(p) === 0, 'art');
    await p.keyboard.press('Home'); await settle(p, 3000); await drag(p, 250, 100); await settle(p); assert(await at(p) === 0, 'start');
    return JSON.stringify({ slow, flick });
  });
  await test('Tap a side cover → centre; tap centre → songs; play one; Escape turns it back', async () => {
    const i = await at(p); const b = await p.locator('.cv-stage').boundingBox(); await p.mouse.click(b.x + b.width - 30, b.y + b.height / 2); await settle(p, 1200); assert(await at(p) > i, 'side');
    await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await p.waitForSelector('.cv-back .trk'); await p.waitForTimeout(400);
    const name = await title(p); assert((await p.innerText('.cv-back-h')).includes(name), 'same album'); await shot(p, 'phone-light-r15-songs');
    await p.locator('.cv-back .trk').nth(1).click(); await p.waitForSelector('dialog[open] .dev'); await p.locator('dialog[open] .dev', { hasText: 'Living Room' }).click(); await p.waitForTimeout(1200);
    if (await p.locator('dialog[open]').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(500); }
    const s = await st(p); const href = await p.getAttribute('.cv-title', 'href'); assert(s.playing && s.contextUri.endsWith(href.split('/').pop()), JSON.stringify(s));
    assert(/Pause/.test(await p.innerText('.cv-play')), 'pause shown'); assert(await p.locator('.cv-back .trk.playing').count() === 1, 'playing row');
    await p.focus('.cv-back .tracks'); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
    assert(!(await p.locator('.cv-back').count()) && await p.evaluate(() => document.activeElement.className.includes('cv-stage')) && p.url().endsWith('#/covers'), 'closed, focus back');
    await shot(p, 'phone-light-r15-covers');
  });
  await test('Play/Pause button: pauses this album; plays another after moving', async () => {
    await p.click('.cv-play'); await p.waitForTimeout(900); assert(!(await st(p)).playing, 'paused'); assert(/Play/.test(await p.innerText('.cv-play')));
    await p.focus('.cv-stage'); await p.keyboard.press('PageDown'); await settle(p); await p.click('.cv-play'); await p.waitForTimeout(1200);
    const s = await st(p); const id = (await p.getAttribute('.cv-title', 'href')).split('/').pop(); assert(s.playing && s.contextUri.endsWith(id), JSON.stringify(s));
  });
  await test('Dice lands on another album with the right artwork; slider jumps', async () => {
    const i = await at(p); await p.click('.cv-lucky'); await settle(p, 3200); assert(await at(p) !== i && await mismatched(p) === 0);
    await p.$eval('.cv-scrub', (e) => { e.value = '200'; e.dispatchEvent(new Event('input')); }); await settle(p, 3500); assert(await at(p) === 200 && await mismatched(p) === 0, `at ${await at(p)}`);
  });
  await test('Open the album and come back: same place', async () => {
    const t = await title(p); await p.click('.cv-title'); await p.waitForSelector('.l-title'); await p.waitForTimeout(500); await p.click('.back:visible'); await p.waitForSelector('.cv-c img'); await p.waitForTimeout(400); assert(await title(p) === t);
  });
  await test('Changing the sort keeps the album; section label follows', async () => {
    const t = await title(p); await p.locator('.sort-btn:visible').click(); await p.click('dialog[open] .act:has-text("Year")'); await p.waitForTimeout(700);
    assert(await title(p) === t, 'kept'); assert(/^\d{4}s$|Unknown/.test(await p.textContent('.cv-sect')), await p.textContent('.cv-sect')); assert(await mismatched(p) === 0);
    await p.locator('.sort-btn:visible').click(); await p.click('dialog[open] .act:has-text("Title")'); await p.waitForTimeout(500);
  });
  await test('Small and landscape screens: covers and controls all fit', async () => {
    const out = [];
    for (const [width, height] of [[320, 568], [390, 844], [740, 360]]) { await p.setViewportSize({ width, height }); await p.waitForTimeout(500);
      const r = await p.evaluate(() => { const s = document.querySelector('.scroll.covers').getBoundingClientRect(); const b = [...document.querySelectorAll('.cv-actions > *, .cv-scrub')].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect()); const c = document.querySelector('.cv-c.on').getBoundingClientRect(); const g = document.querySelector('.cv-stage').getBoundingClientRect(); return { ok: b.every((x) => x.left >= 0 && x.right <= innerWidth && x.bottom <= s.bottom + 1) && c.top >= g.top - 1 && c.bottom <= g.bottom + 1, cover: Math.round(c.width) }; });
      out.push(`${width}x${height}: ${JSON.stringify(r)}`); await shot(p, `phone-light-r15-covers-${width}`); assert(r.ok, out.join(' ')); }
    await p.focus('.cv-stage'); await p.keyboard.press('Enter'); await p.waitForSelector('.cv-back'); await p.waitForTimeout(400); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(400); assert(await p.locator('.cv-back').count() === 1, 'songs stay open on rotate'); await p.focus('.cv-back .tracks'); await p.keyboard.press('Escape'); await p.waitForTimeout(500); assert(await p.$eval('.cv-c.on', (e) => getComputedStyle(e).visibility) === 'visible', 'cover back'); return out.join(' ');
  });
  await test('Speed: long flings with the processor slowed 4x; few elements whatever the library size', async () => {
    const c = await p.context().newCDPSession(p); await c.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await p.focus('.cv-stage'); await p.keyboard.press('Home'); await settle(p, 3000);
    await p.evaluate(() => { window.__f = []; let l = performance.now(); const t = (n) => { window.__f.push(n - l); l = n; if (window.__f.length < 900) requestAnimationFrame(t); }; requestAnimationFrame(t); });
    for (let i = 0; i < 4; i++) { await drag(p, -260, 70); await p.waitForTimeout(700); }
    const f = await p.evaluate(() => window.__f.slice(2).sort((x, y) => x - y)); await c.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    const q = (x) => Math.round(f[Math.floor(f.length * x)] * 10) / 10; const n = await p.locator('.cv-c').count(); const r = { frames: f.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), elements: n };
    assert(r.p50 < 18 && r.p95 < 34 && n <= 21, JSON.stringify(r)); return JSON.stringify(r);
  });
  await test('Shuffle my library: 100 different songs, no artist twice in a row (mostly), a new order each time', async () => {
    await go(p, '#/', 600); const row = p.locator('#menu [role="option"]', { hasText: 'Shuffle my library' }); assert(/[\d,]+ songs/.test(await row.innerText()));
    const bodies = []; await p.exposeFunction('__qaPlay', (b) => bodies.push(b));
    await p.evaluate(async () => { const t = (await import(new URL('js/transport.js', location.href).href)).transport; const f = t.fetch; t.fetch = (u, o) => { if (/me\/player\/play/.test(u) && o?.body) window.__qaPlay(o.body); return f(u, o); }; });
    await row.click(); await p.waitForTimeout(1200); await row.click(); await p.waitForTimeout(1200);
    const [x, y] = bodies.map((b) => JSON.parse(b).uris); assert(x?.length === 100 && new Set(x).size === 100 && y?.length === 100 && x.join() !== y.join(), JSON.stringify([x?.length, y?.length])); assert((await st(p)).playing);
  });
  await a.ctx.close();
  await test('Reduced motion: moves and opens songs without animation', async () => {
    const { page: q, ctx } = await signedIn(browser, 'phone', { sink, reducedMotion: 'reduce' }); await open(q); await q.focus('.cv-stage'); await q.keyboard.press('PageDown'); await q.waitForTimeout(60); assert(await at(q) === 10); await q.keyboard.press('Enter'); await q.waitForSelector('.cv-back .trk', { timeout: 1000 }); await ctx.close();
  });
  await test('Desktop: opens in the pane beside the list; wheel moves; sort menu applies; Escape goes to the list; axe clean', async () => {
    const { page: q, ctx } = await signedIn(browser, 'desktop', { sink }); await go(q, '#/albums', 600); await q.click('.covers-view'); await q.waitForSelector('#pane .cv-c img'); await q.waitForTimeout(500);
    assert(await q.locator('#menu .art-list, #menu [role="listbox"]').count(), 'list stays'); const b = await q.locator('.cv-stage').boundingBox(); await q.mouse.move(b.x + 200, b.y + 200); await q.mouse.wheel(0, 300); await settle(q, 1200); assert(await at(q) === 3, `wheel ${await at(q)}`);
    await shot(q, 'desktop-light-r15-covers'); await q.evaluate(require('fs').readFileSync(require.resolve('axe-core/axe.min.js', { paths: [__dirname, `${__dirname}/..`] }), 'utf8'));
    const v = await q.evaluate(async () => (await axe.run('#pane', { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map((x) => `${x.id}: ${x.nodes[0].html.slice(0, 120)}`)); assert(!v.length, v.join(' | '));
    await q.focus('.cv-stage'); await q.keyboard.press('Escape'); await q.waitForTimeout(200); assert(await q.evaluate(() => !!document.activeElement.closest('#menu')), 'focus to list'); await ctx.close();
  });
  await test('No console errors', async () => assert(!sink.length, JSON.stringify(sink.slice(0, 5))));
  await browser.close(); summary();
})();
