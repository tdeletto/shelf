// Round 14 (Tester): playlist add/remove edge cases beyond t18.
const { chromium, signedIn, go, shot, watch, VIEWPORTS } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const SCOPE = 'playlist-modify-public';
const saved = (p) => p.evaluate(() => window.__shelfMock.state().playlists);
const toasts = (p) => p.innerText('#toasts').catch(() => '');
const TOG = 'button[aria-label^="Add "][aria-label$=" to library"]:visible';
const toggle = (p) => p.locator(`.l-actions ${TOG}`).last();
const pressed = (p) => toggle(p).getAttribute('aria-pressed');
const confirmOpen = (p) => p.locator('dialog[open] .btn-delete-playlist').count();
const focusDesc = (p) => p.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName}${a.className ? '.' + String(a.className).split(' ')[0] : ''}|${(a.getAttribute('aria-label') || a.innerText || '').slice(0, 40)}` : 'none'; });
let PL = null; // [Road Trip(own), Deep Focus, Everything, Empty for Now, Friends Mix, Someone Else's, Private Radio]
const ORDER = ['Road Trip', 'Deep Focus', 'Everything, Ever', 'Empty for Now', 'Friends Mix', 'Someone Else’s Picks', 'Private Radio'];
async function ids(p) {
  if (PL) return PL;
  const m = await p.evaluate(async () => { const S = await import(new URL('js/spotify.js', location.href).href); const r = await S.myPlaylists(0); return Object.fromEntries(r.items.map((x) => [x.name, x.id])); });
  PL = ORDER.map((n) => m[n]); if (PL.some((x) => !x)) throw new Error('playlist ids: ' + JSON.stringify(m)); return PL;
}
async function openId(p, id) { await go(p, `#/playlist/${id}`, 400); await p.waitForSelector(`.l-actions ${TOG}`, { timeout: 15000 }); await p.waitForTimeout(500); }
async function axeDialog(p) {
  const src = require('fs').readFileSync(require.resolve('axe-core/axe.min.js', { paths: [__dirname, require('path').join(__dirname, '..')] }), 'utf8');
  await p.evaluate(src);
  return p.evaluate(async () => (await axe.run(document.querySelector('dialog[open]'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map((v) => `${v.id}(${v.nodes.length})`));
}

(async () => {
  const browser = await chromium.launch(); const sink = [];
  { const { page, ctx } = await signedIn(browser, 'phone', { sink, label: 'ids' }); await ids(page); await ctx.close(); }

  await test('Deep link to your own playlist while the first sync is still running: no toggle until its state is known, then the confirm', async () => {
    const ctx = await browser.newContext(VIEWPORTS.phone); const p = await ctx.newPage(); watch(p, sink, 'early');
    await p.goto('http://127.0.0.1:8000/?mock=1'); await p.waitForFunction(() => !!window.__shelfMock);
    await p.evaluate(() => window.__shelfMock.setConfig({ latency: 350, fault: 'none' }));
    await p.click('.btn-signin'); await p.waitForSelector('#mock-agree'); await p.$eval('#mock-agree', (b) => b.click());
    await p.waitForFunction(() => !!localStorage.getItem('shelf.tokens'));
    const own = PL ? PL[0] : 'unknown-yet';
    await go(p, `#/playlist/${own}`, 900);
    // Saved or not is unknown until the first sync ends: no toggle, then the right state appears in place.
    const early = { toggles: await p.locator(`.l-actions ${TOG}`).count(), has: await p.evaluate(async () => (await import(new URL('js/library.js', location.href).href)).hasData()) };
    await p.evaluate(() => window.__shelfMock.setConfig({ latency: 5 }));
    await p.waitForSelector(`.l-actions ${TOG}`, { timeout: 60000 });
    const late = { pressed: await pressed(p) };
    await toggle(p).click(); await p.waitForTimeout(700);
    late.confirm = await confirmOpen(p); late.saved = (await saved(p)).includes(own);
    await ctx.close();
    assert(!early.has && early.toggles === 0 && late.pressed === 'true' && late.confirm === 1 && late.saved, JSON.stringify({ early, late }));
    return JSON.stringify({ early, late });
  });

  await test('Search before the first sync finishes: playlist row menu offers no library change yet', async () => {
    const ctx = await browser.newContext(VIEWPORTS.desktop); const p = await ctx.newPage(); watch(p, sink, 'early-search');
    await p.goto('http://127.0.0.1:8000/?mock=1'); await p.waitForFunction(() => !!window.__shelfMock);
    await p.evaluate(() => window.__shelfMock.setConfig({ latency: 350, fault: 'none' }));
    await p.click('.btn-signin'); await p.waitForSelector('#mock-agree'); await p.$eval('#mock-agree', (b) => b.click());
    await p.waitForFunction(() => !!localStorage.getItem('shelf.tokens'));
    const own = PL ? PL[0] : 'unknown-yet';
    await go(p, '#/search', 400); await p.fill('#search-input', 'Road Trip'); await p.waitForTimeout(3500);
    const row = p.locator('[data-primary], [role="option"], [role="listitem"]', { hasText: 'Road Trip' }).first();
    await row.click({ button: 'right' }); await p.waitForSelector('dialog[open] .act', { timeout: 10000 });
    const label = await p.innerText('dialog[open]');
    const synced = await p.evaluate(async () => (await import(new URL('js/library.js', location.href).href)).hasData());
    await ctx.close();
    assert(!synced && !/Delete playlist|Remove from library|Add to library/.test(label) && /Open in Spotify/.test(label), JSON.stringify({ label, synced }));
    return label.replace(/\n+/g, ' / ');
  });

  for (const how of ['Cancel', 'Delete playlist']) {
    await test(`Shift+L on own row in Playlists → confirm; focus after ${how} stays in the list (not <body>)`, async () => {
      const { page: p, ctx } = await signedIn(browser, 'desktop', { sink, label: `shl-${how}` });
      await go(p, '#/playlists', 700);
      await p.locator('#menu [role="listbox"]').first().focus(); await p.keyboard.press('Home'); await p.waitForTimeout(200);
      for (let i = 0; i < 8; i++) { const selTxt = await p.evaluate(() => document.querySelector('#menu [role="option"][aria-selected="true"]')?.innerText || ''); if (/Road Trip/.test(selTxt)) break; await p.keyboard.press('ArrowDown'); await p.waitForTimeout(150); }
      await p.keyboard.press('Shift+L'); await p.waitForSelector('dialog[open] .btn-delete-playlist', { timeout: 5000 }); await p.waitForTimeout(300);
      const inSheet = await focusDesc(p);
      await p.click(`dialog[open] button:text-is("${how}")`); await p.waitForTimeout(800);
      const f = await focusDesc(p); const onBody = /^BODY/.test(f);
      const sv = (await saved(p)).length;
      await ctx.close();
      assert(!onBody && sv === (how === 'Cancel' ? 7 : 6), JSON.stringify({ inSheet, f, sv }));
      return `sheet focus ${inSheet}; after ${how}: ${f}; saved ${sv}`;
    });
  }

  await test('Rapid double-tap on the toggle (someone else’s playlist): UI and Spotify agree afterwards', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'dbl', latency: 150 });
    const id = (await ids(p))[4]; await openId(p, id);
    await toggle(p).dblclick(); await p.waitForTimeout(2000);
    const ui = await pressed(p); const sv = (await saved(p)).includes(id);
    await go(p, '#/playlists', 700); const listed = await p.locator('#menu [role="option"]', { hasText: 'Friends Mix' }).count();
    await ctx.close();
    assert((ui === 'true') === sv && (listed > 0) === sv, JSON.stringify({ ui, sv, listed }));
    return `after double-tap: UI pressed=${ui}, Spotify saved=${sv}, listed=${listed > 0}`;
  });

  await test('Remove during a library resync: removal sticks (resync does not bring it back)', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'sync', latency: 250 });
    const id = (await ids(p))[5]; await openId(p, id);
    await go(p, '#/', 600); await p.click('text=Refresh'); await p.waitForTimeout(150);
    await openId(p, id); await toggle(p).click(); await p.waitForTimeout(400);
    await p.waitForFunction(() => /Library updated just now/.test(document.body.innerText), null, { timeout: 60000 }).catch(() => {});
    await p.waitForTimeout(2500);
    await go(p, '#/playlists', 700); const listed = await p.locator('#menu [role="option"]', { hasText: 'Someone Else' }).count();
    const sv = (await saved(p)).includes(id);
    await ctx.close();
    assert(!sv && !listed, JSON.stringify({ sv, listed }));
    return 'removed and still gone after the resync';
  });

  await test('Undo after navigating away restores it in its old position', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'undo-away' });
    const id = (await ids(p))[5]; const before = await saved(p);
    await go(p, '#/playlists', 600); const rowsBefore = await p.$$eval('#menu [role="option"]', (r) => r.map((x) => x.innerText.split('\n')[0]));
    await openId(p, id); await toggle(p).click(); await p.waitForTimeout(300);
    await go(p, '#/albums', 800);
    await p.click('#toasts .toast-act'); await p.waitForTimeout(800);
    await go(p, '#/playlists', 700); const rowsAfter = await p.$$eval('#menu [role="option"]', (r) => r.map((x) => x.innerText.split('\n')[0]));
    const after = await saved(p);
    await ctx.close();
    assert(after.includes(id) && JSON.stringify(rowsBefore) === JSON.stringify(rowsAfter), JSON.stringify({ rowsBefore, rowsAfter, before, after }));
    return `Spotify order ${before.indexOf(id)} → ${after.indexOf(id)}; Shelf list order unchanged`;
  });

  await test('Old grant: Cancel at Spotify’s consent → back on the same playlist, still signed in, nothing changed, calm message', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'consent-cancel' });
    const id = (await ids(p))[5];
    await p.evaluate((s) => window.__shelfMock.dropScopes([s]), SCOPE); await p.reload(); await p.waitForTimeout(1500);
    await openId(p, id); await toggle(p).click(); await p.waitForSelector('.btn-playlist-scope');
    await p.click('.btn-playlist-scope'); await p.waitForSelector('#mock-cancel', { timeout: 10000 }); await p.click('#mock-cancel');
    await p.waitForTimeout(3000);
    const r = { url: p.url().replace(/^.*#/, '#'), signedIn: !!(await p.evaluate(() => localStorage.getItem('shelf.tokens'))), body: (await p.innerText('body')).slice(0, 200).replace(/\n/g, ' '), toast: await toasts(p), saved: (await saved(p)).includes(id) };
    await shot(p, 'phone-light-r14-consent-cancel');
    await ctx.close();
    assert(r.signedIn && r.saved && r.url.includes(id) && !/Connect your Spotify|Set up/i.test(r.body.slice(0, 60)), JSON.stringify(r));
    return JSON.stringify(r);
  });

  await test('Removing the playlist that is playing: playback continues, no error', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'playing' });
    const id = (await ids(p))[5]; await openId(p, id);
    await p.locator('button:text-is("Play"):visible').first().click(); await p.waitForTimeout(900);
    if (await p.locator('dialog[open] .dev').count()) { await p.locator('dialog[open] .dev', { hasText: 'Living Room' }).first().click(); await p.waitForTimeout(1500); }
    if (await p.locator('dialog[open]:not(.closing)').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(400); }
    const s0 = await p.evaluate(() => window.__shelfMock.state().player);
    await toggle(p).click(); await p.waitForTimeout(1500);
    const s1 = await p.evaluate(() => window.__shelfMock.state().player); const t = await toasts(p);
    await ctx.close();
    assert(s0.playing && s1.playing && s1.contextUri === s0.contextUri && /Removed from your library/.test(t), JSON.stringify({ s0: [s0.playing, s0.contextUri], s1: [s1.playing, s1.contextUri], t }));
    return `still playing ${s1.contextUri}`;
  });

  for (const [w, scheme] of [[320, 'light'], [320, 'dark'], [390, 'dark']]) {
    await test(`Confirm sheet with a long, special-character name at ${w}px ${scheme}: wraps, buttons fit, axe clean; permission sheet axe clean`, async () => {
      const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: `confirm-${w}-${scheme}`, colorScheme: scheme });
      await p.setViewportSize({ width: w, height: 760 });
      const own = (await ids(p))[0];
      const NAME = 'Late-night <b>drive</b> & “quotes” / 東京 🎵 — an extremely long playlist title that keeps going on and on';
      const ok = await p.evaluate(async ([id, name]) => { const lib = await import(new URL('js/library.js', location.href).href); const r = lib.getPlaylist(id); if (!r) return false; r.name = name; return true; }, [own, NAME]);
      await openId(p, own); await toggle(p).click(); await p.waitForSelector('dialog[open] .btn-delete-playlist'); await p.waitForTimeout(500);
      const r = await p.evaluate(() => { const d = document.querySelector('dialog[open]'); const t = d.querySelector('h2, h1, .sheet-title, [id$="title"]'); const btns = [...d.querySelectorAll('.btn-row .btn')].map((b) => b.getBoundingClientRect()); const dr = d.getBoundingClientRect(); return { title: t?.textContent, titleHtml: !!t?.querySelector('b'), titleOverflow: t ? t.scrollWidth > t.clientWidth + 1 : null, btnsFit: btns.every((b) => b.left >= dr.left - 1 && b.right <= Math.min(dr.right, innerWidth) + 1 && b.height >= 44), btnRows: new Set(btns.map((b) => Math.round(b.top))).size, hOverflow: d.scrollWidth > d.clientWidth + 1 }; });
      const v1 = await axeDialog(p);
      await shot(p, `phone-${w}-${scheme}-r14-confirm-long`);
      await p.click('dialog[open] button:text-is("Cancel")'); await p.waitForTimeout(400);
      await p.evaluate((s) => window.__shelfMock.dropScopes([s], { serverOnly: false }), SCOPE); await p.reload(); await p.waitForTimeout(1500);
      await openId(p, (await ids(p))[5]); await toggle(p).click(); await p.waitForSelector('.btn-playlist-scope'); await p.waitForTimeout(400);
      const v2 = await axeDialog(p);
      await shot(p, `phone-${w}-${scheme}-r14-permission`);
      await ctx.close();
      assert(ok && r.title?.includes('<b>drive</b>') && !r.titleHtml && !r.titleOverflow && r.btnsFit && !r.hOverflow && !v1.length && !v2.length, JSON.stringify({ ok, ...r, v1, v2 }));
      return JSON.stringify({ ...r, axeConfirm: v1, axePermission: v2 });
    });
  }

  for (const w of [320, 390]) {
    await test(`Album and playlist action rows on one line at ${w}px`, async () => {
      const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: `row-${w}` });
      await p.setViewportSize({ width: w, height: 760 });
      const line = () => p.evaluate(() => { const s = [...document.querySelectorAll('.screen')].filter((x) => x.offsetParent && !x.inert).pop(); const row = s.querySelector('.l-actions'); const kids = [...row.children].filter((k) => k.offsetParent && k.getBoundingClientRect().width > 0); const r = kids.map((k) => k.getBoundingClientRect()); return { n: kids.length, tops: new Set(r.map((x) => Math.round((x.top + x.bottom) / 2 / 6))).size, boxes: r.map((x) => `${Math.round(x.left)},${Math.round(x.top)} ${Math.round(x.width)}x${Math.round(x.height)}`).join(' '), lines: Math.round((Math.max(...r.map((x) => x.bottom)) - Math.min(...r.map((x) => x.top))) / 44 - 0.3) + 1, right: Math.round(Math.max(...r.map((x) => x.right))), vw: innerWidth, small: r.filter((x) => x.height < 44 || x.width < 44).length, overlap: r.some((a, i) => r.some((b, j) => j > i && a.right > b.left + 0.5 && b.right > a.left + 0.5 && a.bottom > b.top && b.bottom > a.top)) }; });
      await go(p, '#/albums', 700); await p.locator('#menu [role="option"]').nth(1).click(); await p.waitForTimeout(1200); const al = await line();
      await openId(p, (await ids(p))[0]); const pl = await line();
      await shot(p, `phone-${w}-light-r14-actions`);
      await ctx.close();
      const ok = (x) => x.tops === 1 && x.right <= x.vw && !x.overlap;
      assert(ok(al) && ok(pl), JSON.stringify({ al, pl }));
      return JSON.stringify({ album: al, playlist: pl });
    });
  }

  await test('No console errors', async () => assert(!sink.length, JSON.stringify(sink.slice(0, 5))));
  await browser.close();
  summary();
})();
