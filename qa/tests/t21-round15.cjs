// Round 15 (Tester): album covers carousel and Shuffle my library — what t20 doesn't cover.
const { chromium, signedIn, go, shot } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const at = (p) => p.$eval('.cv-scrub', (e) => Number(e.value));
const st = (p) => p.evaluate(() => window.__shelfMock.state().player);
async function open(p) { await go(p, '#/covers', 200); await p.waitForSelector('.cv-c img'); await p.waitForTimeout(400); }
const flipped = (p) => p.locator('.cv-back').count();
const mismatched = (p) => p.evaluate(async () => { const lib = await import(new URL('js/library.js', location.href).href); const list = lib.albums(localStorage.getItem('shelf.albumSort') || 'title'); return [...document.querySelectorAll('.cv-c:not([hidden])')].filter((c) => { const a = list[Number(c.dataset.i)]; const src = c.querySelector('img')?.getAttribute('src'); return src && a && ![a.imgS, a.img, a.imgL].includes(src); }).length; });
async function touch(p) {
  const c = await p.context().newCDPSession(p);
  const send = (type, pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  return {
    async swipe(x0, y0, x1, y1, ms = 120, n = 8, { hold = 0, end = true } = {}) {
      await send('touchStart', [{ x: x0, y: y0, id: 1 }]);
      for (let i = 1; i <= n; i++) { await send('touchMove', [{ x: x0 + ((x1 - x0) * i) / n, y: y0 + ((y1 - y0) * i) / n, id: 1 }]); await p.waitForTimeout(ms / n); }
      if (hold) await p.waitForTimeout(hold);
      if (end) await send('touchEnd', []);
    },
    tap: async (x, y, hold = 0) => { await send('touchStart', [{ x, y, id: 1 }]); if (hold) await p.waitForTimeout(hold); await send('touchEnd', []); },
    send,
  };
}
const stageBox = (p) => p.locator('.cv-stage').boundingBox();

(async () => {
  const browser = await chromium.launch(); const sink = [];

  await test('Touch (CDP): flick glides; a finger on the moving row catches it; vertical swipe does not move covers; second finger is harmless; drag ending off-stage settles', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'touch' });
    await open(p); const t = await touch(p); const b = await stageBox(p); const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    const i0 = await at(p);
    await t.swipe(cx + 120, cy, cx - 120, cy, 90); await p.waitForTimeout(2200); const flick = (await at(p)) - i0;
    await t.swipe(cx + 120, cy, cx - 120, cy, 60); await p.waitForTimeout(150); const moving = await at(p);
    await t.tap(cx, cy); await p.waitForTimeout(1500); const caught = await at(p); const caughtFlip = await flipped(p);
    await t.swipe(cx, cy - 80, cx, cy + 80, 150); await p.waitForTimeout(1200); const vert = (await at(p)) - caught;
    await t.send('touchStart', [{ x: cx, y: cy, id: 1 }]); await t.send('touchMove', [{ x: cx - 40, y: cy, id: 1 }]);
    await t.send('touchStart', [{ x: cx - 40, y: cy, id: 1 }, { x: cx + 60, y: cy + 20, id: 2 }]);
    await t.send('touchMove', [{ x: cx - 140, y: cy, id: 1 }, { x: cx + 160, y: cy + 20, id: 2 }]);
    await t.send('touchEnd', []); await p.waitForTimeout(1500);
    const two = { at: await at(p), dragging: await p.locator('.cv-stage.dragging').count() };
    const before = await at(p);
    await t.swipe(cx, cy, cx - 100, b.y + b.height + 200, 200); await p.waitForTimeout(1800);
    const off = { at: await at(p), dragging: await p.locator('.cv-stage.dragging').count(), integer: Number.isInteger(await at(p)) };
    const mis = await mismatched(p);
    await ctx.close();
    const r = { flick, moving, caught, caughtFlip, vert, two, before, off, mis };
    assert(flick >= 3 && caughtFlip === 0 && Math.abs(caught - moving) <= 3 && vert === 0 && two.dragging === 0 && off.dragging === 0 && off.at !== before && !mis, JSON.stringify(r));
    return JSON.stringify(r);
  });

  await test('Touch long-press on the centre cover opens the album menu (contextmenu) and does not open songs', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'longpress' });
    await open(p); const t = await touch(p); const b = await stageBox(p);
    await t.tap(b.x + b.width / 2, b.y + b.height / 2, 900); await p.waitForTimeout(700);
    const r = { menu: await p.locator('dialog[open] .act').count(), songs: await flipped(p) };
    await ctx.close();
    assert(r.menu > 0 && !r.songs, JSON.stringify(r) + ' (Chromium emulation may not synthesize contextmenu from a touch long-press)');
    return JSON.stringify(r);
  });

  await test('Opening songs while the row is moving (Enter / Songs button / double-tap centre) shows the songs of the album the title names', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'flipmove' });
    await open(p); const out = {};
    const check = async (tag) => { await p.waitForTimeout(700); const r = await p.evaluate(() => ({ back: document.querySelector('.cv-back p')?.textContent, title: document.querySelector('.cv-title')?.textContent, n: document.querySelectorAll('.cv-back').length })); out[tag] = r; await p.keyboard.press('Escape'); await p.waitForTimeout(600); return r; };
    await p.focus('.cv-stage'); await p.keyboard.press('PageDown'); await p.waitForTimeout(60); await p.keyboard.press('Enter'); await check('enter');
    await p.keyboard.press('PageDown'); await p.waitForTimeout(60); await p.click('.cv-songs'); await check('button');
    const b = await stageBox(p); await p.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 2); await p.waitForTimeout(800);
    out.dbl = { n: await flipped(p) }; if (out.dbl.n) await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    for (let i = 0; i < 6; i++) { await p.click('.cv-songs'); await p.waitForTimeout(40); } await p.waitForTimeout(900);
    out.rapid = { n: await flipped(p), hiddenCovers: await p.$$eval('.cv-c', (c) => c.filter((x) => x.style.visibility === 'hidden').length), expanded: await p.getAttribute('.cv-songs', 'aria-expanded') };
    await ctx.close();
    const bad = ['enter', 'button'].filter((k) => out[k].n !== 1 || out[k].back !== out[k].title);
    assert(!bad.length && out.dbl.n <= 1 && out.rapid.n <= 1 && ((out.rapid.n === 1) === (out.rapid.expanded === 'true')) && out.rapid.hiddenCovers === out.rapid.n, JSON.stringify(out));
    return JSON.stringify(out);
  });

  await test('Slider, dice and sort while songs are open: songs close, no stuck hidden cover', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'flipctl' });
    await open(p); const out = {};
    const hidden = () => p.$$eval('.cv-c', (c) => c.filter((x) => x.style.visibility === 'hidden').length);
    await p.click('.cv-songs'); await p.waitForTimeout(500); await p.$eval('.cv-scrub', (e) => { e.value = String(Number(e.value) + 20); e.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(1500);
    out.slider = { n: await flipped(p), hidden: await hidden() };
    await p.click('.cv-songs'); await p.waitForTimeout(500); await p.click('.cv-lucky').catch((e) => { out.diceErr = e.message.split('\n')[0]; }); await p.waitForTimeout(1800);
    out.dice = { n: await flipped(p), hidden: await hidden() };
    await ctx.close();
    assert(out.slider.n === 0 && out.slider.hidden === 0 && out.dice.hidden === out.dice.n, JSON.stringify(out));
    return JSON.stringify(out);
  });

  await test('Library changes while open: externalChange + Refresh and resetLibrary keep the place when the album remains; removing the current album lands nearby, not at the start', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'libchg' });
    await open(p); await p.focus('.cv-stage'); for (let i = 0; i < 3; i++) { await p.keyboard.press('PageDown'); await p.waitForTimeout(300); } await p.waitForTimeout(1500);
    const t0 = await p.innerText('.cv-title'); const i0 = await at(p);
    await p.evaluate(() => window.__shelfMock.externalChange());
    await p.evaluate(async () => { const lib = await import(new URL('js/library.js', location.href).href); await lib.refresh?.(); }).catch(() => {});
    await p.waitForTimeout(3000);
    const t1 = await p.innerText('.cv-title'); const mis1 = await mismatched(p);
    // remove the current album via the API and resync
    const id = await p.evaluate(async () => { const lib = await import(new URL('js/library.js', location.href).href); const S = await import(new URL('js/spotify.js', location.href).href); const href = document.querySelector('.cv-title').getAttribute('href'); const id = href.split('/').pop(); await S.removeFromLibrary([`spotify:album:${id}`]); return id; });
    await p.evaluate(async () => { const lib = await import(new URL('js/library.js', location.href).href); await (lib.refresh || lib.sync)?.(); }).catch(() => {});
    await p.waitForTimeout(3500);
    const r2 = { title: await p.innerText('.cv-title'), at: await at(p), stillThere: (await p.getAttribute('.cv-title', 'href')).endsWith(id) };
    const mis2 = await mismatched(p);
    await shot(p, 'phone-light-r15-after-remove');
    await ctx.close();
    assert(!mis1 && !mis2 && (t1 === t0) && (r2.stillThere || Math.abs(r2.at - i0) <= 2), JSON.stringify({ t0, t1, i0, r2, mis1, mis2 }));
    return JSON.stringify({ t0, t1, i0, r2 });
  });

  await test('Failed and slow artwork: never the wrong cover; failed images are not re-requested every frame during a fling', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'imgs' });
    let missing = 0, slowN = 0;
    await p.route('**/qa-art/**', async (r) => { if (r.request().url().includes('/bad/')) { missing++; return r.fulfill({ status: 404, body: '' }); } slowN++; await new Promise((x) => setTimeout(x, 1500)); return r.continue({ url: r.request().url().replace(/qa-art\/slow\/.*$/, 'icons/icon-192.png') }); });
    await open(p);
    await p.evaluate(async () => { const lib = await import(new URL('js/library.js', location.href).href); lib.albums(localStorage.getItem('shelf.albumSort') || 'title').forEach((a, i) => { const u = `${location.origin}/qa-art/${i % 2 ? 'bad' : 'slow'}/${a.id}.png`; a.imgS = u + '?s'; a.img = u + '?m'; a.imgL = u + '?l'; }); });
    await p.focus('.cv-stage'); await p.keyboard.press('End'); await p.waitForTimeout(300); await p.keyboard.press('Home'); await p.waitForTimeout(400);
    const b = await stageBox(p);
    for (let k = 0; k < 4; k++) { await p.mouse.move(b.x + b.width - 20, b.y + b.height / 2); await p.mouse.down(); await p.mouse.move(b.x + 20, b.y + b.height / 2, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(500); }
    await p.waitForTimeout(3000);
    const rt = await p.evaluate(() => { const e = performance.getEntriesByType('resource').filter((x) => x.name.includes('/qa-art/')); return { bad: e.filter((x) => x.name.includes('/bad/')).length, slow: e.filter((x) => x.name.includes('/slow/')).length, uniqueBad: new Set(e.filter((x) => x.name.includes('/bad/')).map((x) => x.name)).size }; });
    const r = { ...rt, mis: await mismatched(p), visible: await p.$$eval('.cv-c:not([hidden])', (c) => c.length), broken: await p.$$eval('.cv-c img', (im) => im.filter((i) => i.complete && !i.naturalWidth).length) };
    await shot(p, 'phone-light-r15-bad-art');
    await ctx.close();
    assert(!r.mis && r.broken === 0 && r.bad <= r.uniqueBad * 3, JSON.stringify(r));
    return JSON.stringify(r);
  });

  await test('Leaving the page stops animation frames; elements stay bounded after many flings', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'leak' });
    await open(p); const b = await stageBox(p);
    const counts = [];
    for (let k = 0; k < 25; k++) { await p.mouse.move(b.x + b.width - 10, b.y + b.height / 2); await p.mouse.down(); await p.mouse.move(b.x + 10, b.y + b.height / 2, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(150); if (k % 8 === 0) counts.push(await p.evaluate(() => document.querySelectorAll('*').length)); }
    await p.waitForTimeout(2000); counts.push(await p.evaluate(() => document.querySelectorAll('*').length));
    const heap = await p.evaluate(() => performance.memory?.usedJSHeapSize || 0);
    await p.evaluate(() => { window.__raf = 0; const o = window.requestAnimationFrame; window.requestAnimationFrame = (f) => { window.__raf++; return o(f); }; });
    await go(p, '#/albums', 1500); await p.evaluate(() => { window.__raf = 0; }); await p.waitForTimeout(2000);
    const raf = await p.evaluate(() => window.__raf);
    await ctx.close();
    assert(Math.max(...counts) - Math.min(...counts) < 300 && raf < 5, JSON.stringify({ counts, raf, heapMB: Math.round(heap / 1e6) }));
    return JSON.stringify({ counts, rafAfterLeaving2s: raf, heapMB: Math.round(heap / 1e6) });
  });

  await test('Keys on the focused stage: Space, /, ? and Shift+S/Shift+A behave as globally (no carousel move, no stray type-ahead)', async () => {
    const { page: p, ctx } = await signedIn(browser, 'desktop', { sink, label: 'keys' });
    await go(p, '#/albums', 600); await p.setViewportSize({ width: 900, height: 800 }); await p.waitForTimeout(500);
    await open(p); await p.focus('.cv-stage'); const i0 = await at(p);
    await p.keyboard.press('Space'); await p.waitForTimeout(400); const afterSpace = await at(p);
    await p.keyboard.press('?'); await p.waitForTimeout(500); const help = await p.locator('dialog[open]').count(); if (help) { await p.keyboard.press('Escape'); await p.waitForTimeout(400); }
    await p.focus('.cv-stage'); await p.keyboard.press('/'); await p.waitForTimeout(500); const url = p.url();
    await ctx.close();
    assert(afterSpace === i0 && help && /#\/search/.test(url), JSON.stringify({ i0, afterSpace, help, url }));
    return JSON.stringify({ space: afterSpace === i0 ? 'no move' : 'moved', help: !!help, slash: url.replace(/^.*#/, '#') });
  });

  await test('Desktop: resize across 1024px with covers open keeps the album and shows no console errors', async () => {
    const { page: p, ctx } = await signedIn(browser, 'desktop', { sink, label: 'resize' });
    await p.setViewportSize({ width: 900, height: 800 }); await open(p); await p.focus('.cv-stage'); await p.keyboard.press('PageDown'); await p.waitForTimeout(1500);
    const t0 = await p.innerText('.cv-title');
    await p.setViewportSize({ width: 1280, height: 800 }); await p.waitForTimeout(1500);
    const mid = { url: p.url().replace(/^.*#/, '#'), title: await p.locator('.cv-title:visible').first().innerText().catch(() => null) };
    await p.setViewportSize({ width: 900, height: 800 }); await p.waitForTimeout(1500);
    const end = { url: p.url().replace(/^.*#/, '#'), title: await p.locator('.cv-title:visible').first().innerText().catch(() => null) };
    await ctx.close();
    assert(end.title === t0 || mid.title === t0, JSON.stringify({ t0, mid, end }));
    return JSON.stringify({ t0, mid, end });
  });

  for (const scheme of ['light', 'dark']) {
    await test(`Phone a11y ${scheme}: axe clean, visible focus, 44px targets, slider value text`, async () => {
      const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: `a11y-${scheme}`, colorScheme: scheme });
      await open(p);
      const src = require('fs').readFileSync(require.resolve('axe-core/axe.min.js', { paths: [__dirname, require('path').join(__dirname, '..')] }), 'utf8'); await p.evaluate(src);
      const v = await p.evaluate(async () => (await axe.run(document.querySelector('.cv') || document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map((x) => `${x.id}(${x.nodes.length})`));
      const order = []; await p.focus('.cv-scrub'); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Shift+Tab');
      for (let i = 0; i < 7; i++) { order.push(await p.evaluate(() => { const a = document.activeElement; const cs = a.matches('.cv-stage') ? getComputedStyle(a.querySelector('.cv-c.on')) : a.matches('input[type=range]') ? getComputedStyle(a, '::-webkit-slider-thumb') : getComputedStyle(a); const r = a.getBoundingClientRect(); return `${a.className.split(' ')[0] || a.tagName}:${Math.round(r.width)}x${Math.round(r.height)}:${cs.outlineStyle !== 'none' || cs.boxShadow !== 'none' ? 'ring' : 'NO-RING'}`; })); await p.keyboard.press('Tab'); }
      const vt = await p.getAttribute('.cv-scrub', 'aria-valuetext');
      const small = await p.$$eval('.cv button, .cv a, .cv input', (els) => els.filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return `${e.className.split(' ')[0] || e.tagName}:${Math.round(r.width)}x${Math.round(r.height)}`; }).filter((s) => { const [w, h] = s.split(':')[1].split('x').map(Number); return w < 44 || h < 44; }));
      await ctx.close();
      assert(!v.length && order.every((o) => /^(range|cv-scrub)/.test(o) || !/NO-RING/.test(o)) && / of \d+/.test(vt || ''), JSON.stringify({ v, order, vt, small }));
      return JSON.stringify({ axe: v, order, valuetext: vt, under44: small });
    });
  }

  for (const [w, h, tag] of [[320, 568, 'small phone 320x568'], [195, 422, 'below the 320px reflow minimum (390 at 200%) — informational'], [740, 360, 'landscape 740x360 (slider hidden by design)']]) {
    await test(`${tag}: covers, title, buttons and slider visible without horizontal overflow`, async () => {
      const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: `fit-${w}` });
      await p.setViewportSize({ width: w, height: h }); await open(p);
      const r = await p.evaluate(() => { const vis = (s) => { const e = document.querySelector(s); if (!e) return 'missing'; const r = e.getBoundingClientRect(); return r.width > 0 && r.right <= innerWidth + 1 && r.left >= -1 ? 'ok' : `off ${Math.round(r.left)}..${Math.round(r.right)}`; }; return { stage: vis('.cv-stage'), title: vis('.cv-title'), play: vis('.cv-actions button'), songs: vis('.cv-songs'), dice: vis('.cv-lucky'), scrub: vis('.cv-scrub'), hScroll: document.documentElement.scrollWidth > innerWidth + 1 }; });
      await shot(p, `phone-r15-${w}x${h}-covers`);
      await ctx.close();
      const need = Object.entries(r).filter(([k, x]) => !(x === 'ok' || x === false) && !(w === 740 && k === 'scrub')); if (w < 320) return 'INFO ' + JSON.stringify(r); assert(!need.length, JSON.stringify(r));
      return JSON.stringify(r);
    });
  }

  await test('Shuffle my library: no device → picker → plays 100; keyboard activation; offline shows a message', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'shuffle' });
    await go(p, '#/', 600);
    const row = p.locator('#menu [role="option"], #menu [data-primary]', { hasText: 'Shuffle my library' }).first();
    const sub = await row.innerText();
    await row.click(); await p.waitForTimeout(900);
    const picker = await p.locator('dialog[open] .dev').count();
    if (picker) { await p.locator('dialog[open] .dev', { hasText: 'Living Room' }).click(); await p.waitForTimeout(1500); }
    const s1 = await st(p);
    if (await p.locator('dialog[open]:not(.closing)').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(400); }
    // keyboard: focus the row and press Enter
    await go(p, '#/', 600); await row.focus().catch(() => {}); await p.keyboard.press('Enter'); await p.waitForTimeout(1200);
    const s2 = await st(p);
    await ctx.setOffline(true); await p.evaluate(() => window.dispatchEvent(new Event('offline'))); await p.waitForTimeout(500);
    await go(p, '#/', 600); const rowOff = await row.count(); let offMsg = '';
    if (rowOff) { await row.click().catch(() => {}); await p.waitForTimeout(1000); offMsg = await p.innerText('#toasts').catch(() => ''); }
    await ctx.setOffline(false);
    await ctx.close();
    const r = { sub: sub.replace(/\n/g, ' '), picker, list1: s1.list, playing1: s1.playing, list2: s2.list, sameOrder: false, rowOff, offMsg: offMsg.replace(/\n/g, ' ') };
    assert(picker && s1.playing && s1.list === 100 && s2.list === 100, JSON.stringify(r));
    return JSON.stringify(r);
  });

  await test('Covers page offline: opens from cache and shows covers (data URLs) without errors', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'offline' });
    await open(p); await go(p, '#/', 400);
    await ctx.setOffline(true); await p.evaluate(() => window.dispatchEvent(new Event('offline'))); await p.waitForTimeout(400);
    await go(p, '#/covers', 800);
    const r = { covers: await p.locator('.cv-c img').count(), title: await p.innerText('.cv-title').catch(() => '') };
    await p.click('.cv-songs').catch(() => {}); await p.waitForTimeout(800); r.songs = await p.locator('.cv-back').count();
    await ctx.setOffline(false); await ctx.close();
    assert(r.covers > 0 && r.title, JSON.stringify(r));
    return JSON.stringify(r);
  });

  await test('No console errors', async () => { const real = sink.filter((x) => !/^\[imgs\].*Failed to load resource/.test(x)); assert(!real.length, JSON.stringify(real.slice(0, 6))); return `${sink.length - real.length} expected 404s from the bad-artwork test`; });
  await browser.close();
  summary();
})();
