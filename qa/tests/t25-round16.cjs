// Round 16 (Tester): genre filters, Shuffle a genre and covers kinds — edges beyond t23/t24.
const { chromium, signedIn, go, shot } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const js = (p, body, arg) => p.evaluate(`(async (arg) => { const m = (f) => import(new URL('js/' + f, location.href).href); const lib = await m('library.js'); const f = await m('genrefilter.js'); const ag = await m('artistgenres.js'); const bus = await m('bus.js'); ${body} })(${JSON.stringify(arg ?? null)})`);
const st = (p) => p.evaluate(() => window.__shelfMock.state().player);
const total = (p) => p.locator('#menu .lb [role="option"]').first().getAttribute('aria-setsize').then(Number).catch(() => 0);
const note = (p) => p.innerText('.genre-sheet .gp-note').catch(() => '');
const rows = (p) => p.locator('.genre-sheet .gp-list .act').count();
const fault = (p, f) => p.evaluate((f) => window.__shelfMock.setConfig({ fault: f }), f);
const chipLabel = (p) => p.getAttribute('.chip:visible', 'aria-label').catch(() => null);
const pick = async (p, name) => { await p.click('.chip:visible'); await p.locator('.genre-sheet .act', { hasText: new RegExp(`^${name}`) }).first().click(); await p.waitForTimeout(500); };
const SRC = `ag.setSource((id) => (id.charCodeAt(0) % 3 ? ['rock'] : ['folk'])); bus.emit('genres:ready');`;

(async () => {
  const browser = await chromium.launch(); const sink = [];

  await test('Playlists reading hits QUOTA_EXCEEDED halfway: clear message, no genre rows offered as if complete; filter not silently partial', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'quota', latency: 120 });
    await js(p, SRC); await go(p, '#/playlists', 500);
    await p.click('.chip:visible'); await p.waitForTimeout(500); const mid = await note(p);
    await fault(p, '429-quota'); await p.waitForTimeout(3000);
    const r = { mid, msg: await note(p), rows: await rows(p) };
    await p.keyboard.press('Escape'); await p.waitForTimeout(400); await fault(p, 'none');
    await p.click('.chip:visible'); await p.waitForTimeout(2500); r.reopen = await note(p); r.reopenRows = await rows(p);
    await shot(p, 'phone-light-r16-quota');
    await ctx.close();
    assert(/Reading your playlists/.test(mid) && /request limit/i.test(r.msg) && r.rows === 0 && (r.reopenRows === 0 || !/quarter/.test(r.reopen) || /request limit/i.test(r.reopen)), JSON.stringify(r));
    return JSON.stringify(r);
  });

  await test('Playlists reading goes offline halfway, sheet closed and reopened during the read, then back online: progress shows on reopen; completes; offline message clear', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'plread', latency: 150 });
    await js(p, SRC); await go(p, '#/playlists', 500);
    await p.click('.chip:visible'); await p.waitForTimeout(400); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await p.click('.chip:visible'); await p.waitForTimeout(500); const reopenWhileReading = await note(p);
    await fault(p, 'offline'); await p.waitForTimeout(2500); const offMsg = await note(p); const offRows = await rows(p);
    await p.keyboard.press('Escape'); await p.waitForTimeout(300); await fault(p, 'none');
    await p.click('.chip:visible'); await p.waitForSelector('.genre-sheet .gp-list .act', { timeout: 20000 }).catch(() => {}); const done = await note(p); const doneRows = await rows(p);
    await ctx.close();
    const r = { reopenWhileReading, offMsg, offRows, done, doneRows };
    assert(/Reading your playlists/.test(reopenWhileReading) && offRows === 0 && offMsg && !/Loading genres/.test(offMsg) && doneRows > 0 && /quarter/.test(done), JSON.stringify(r));
    return JSON.stringify(r);
  });

  await test('Transient 429 (Retry-After 1s) during the read is retried quietly and the read completes', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'rate', latency: 60 });
    await js(p, SRC); await go(p, '#/playlists', 500);
    await p.click('.chip:visible'); await p.waitForTimeout(300); await fault(p, '429-retry');
    await p.waitForSelector('.genre-sheet .gp-list .act', { timeout: 20000 }).catch(() => {});
    const r = { note: await note(p), rows: await rows(p) };
    await ctx.close();
    assert(r.rows > 0 && /quarter/.test(r.note), JSON.stringify(r));
    return JSON.stringify(r);
  });

  await test('Genre table fails to load (offline, not yet cached): sheet and Shuffle a genre explain; retry online works', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'table' });
    await js(p, `ag.setSource(null);`);
    const cached = await p.evaluate(async () => { for (const k of await caches.keys()) { const c = await caches.open(k); if (await c.match('data/genres.json', { ignoreSearch: true })) return k; } return null; });
    await ctx.setOffline(true); await go(p, '#/albums', 500);
    await p.click('.chip:visible'); await p.waitForTimeout(1500); const msg = await note(p); const n0 = await rows(p);
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await go(p, '#/', 500); await p.locator('#menu [role="option"], #menu [data-primary]', { hasText: 'Shuffle a genre' }).first().click(); await p.waitForTimeout(1500);
    const shufMsg = await note(p); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await go(p, '#/genres', 600); const genresPage = (await p.innerText('main, #menu').catch(() => '')).slice(0, 120).replace(/\n/g, ' ');
    await ctx.setOffline(false);
    await go(p, '#/albums', 500); await p.click('.chip:visible'); await p.waitForSelector('.genre-sheet .gp-list .act', { timeout: 15000 }).catch(() => {});
    const retry = { note: await note(p), rows: await rows(p) };
    await ctx.close();
    const r = { cachedBefore: cached, msg, n0, shufMsg, genresPage, retry };
    assert(!cached && /Couldn’t load the genre list/.test(msg) && n0 === 0 && /Couldn’t load the genre list/.test(shufMsg) && retry.rows > 0, JSON.stringify(r));
    return JSON.stringify(r);
  });

  await test('Albums filter kept through: album and back (place kept), sort change, library change; what reload does', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'keep' });
    await go(p, '#/albums', 600); const all = await total(p); await pick(p, 'Folk'); const n = await total(p);
    await p.locator('#menu .lb [role="option"]').nth(6).scrollIntoViewIfNeeded(); await p.locator('#menu .lb [role="option"]').nth(6).click(); await p.waitForTimeout(1000);
    await p.goBack(); await p.waitForTimeout(1000);
    const back = { label: await chipLabel(p), n: await total(p) };
    await p.evaluate(() => window.__shelfMock.externalChange()); await js(p, `await (lib.refresh || lib.sync)?.();`).catch(() => {}); await p.waitForTimeout(2500);
    const chg = { label: await chipLabel(p), n: await total(p) };
    await p.reload(); await p.waitForTimeout(2500);
    const rl = { label: await chipLabel(p), n: await total(p) };
    await ctx.close();
    const r = { all, n, back, chg, rl };
    assert(n < all && back.label === 'Genre: Folk' && back.n === n && chg.label === 'Genre: Folk' && chg.n > 0 && chg.n < all, JSON.stringify(r));
    return JSON.stringify(r);
  });

  await test('Genre removed on the Genres page while the albums filter uses it', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'gremove' });
    const names = await js(p, `return (await m('genres.js')).list();`);
    const g = names[0];
    await go(p, '#/albums', 600); const all = await total(p); await p.click('.chip:visible'); await p.waitForTimeout(800);
    const offered = await p.locator('.genre-sheet .act', { hasText: new RegExp(`^${g}`) }).count();
    if (offered) await p.locator('.genre-sheet .act', { hasText: new RegExp(`^${g}`) }).first().click(); else await p.keyboard.press('Escape');
    await p.waitForTimeout(500); const n = await total(p);
    const removed = await js(p, `const G = await m('genres.js'); if (G.remove) { await G.remove(arg); return 'remove'; } if (G.setList) { await G.setList(G.list().filter((x) => x !== arg)); return 'setList'; } return Object.keys(G).join(',');`, g);
    await p.waitForTimeout(800); await go(p, '#/albums', 600);
    const after = { label: await chipLabel(p), n: await total(p) };
    await ctx.close();
    return `genre "${g}" (offered ${!!offered}); filtered ${n}/${all}; removal via ${removed}; afterwards chip "${after.label}", ${after.n} albums`;
  });

  await test('Shuffle a genre: keyboard only; no device → picker → plays songs of that genre; offline → message', async () => {
    const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: 'shg' });
    await go(p, '#/', 600);
    const row = p.locator('#menu [role="option"], #menu [data-primary]', { hasText: 'Shuffle a genre' }).first();
    // keyboard only: Tab into the page until the "Shuffle a genre" row (or its listbox selection) is current, then Enter
    let how = 'none';
    for (let i = 0; i < 40; i++) {
      await p.keyboard.press('Tab');
      const cur = await p.evaluate(() => { const a = document.activeElement; const sel = a?.getAttribute('aria-activedescendant') ? document.getElementById(a.getAttribute('aria-activedescendant')) : null; return [a?.innerText || '', a?.getAttribute('role'), sel?.innerText || '']; });
      if (/Shuffle a genre/.test(cur[0]) && cur[1] !== 'listbox') { how = 'tab'; break; }
      if (cur[1] === 'listbox' && /Shuffle a genre/.test(cur[0])) { for (let k = 0; k < 8; k++) { const sel = await p.evaluate(() => document.activeElement.querySelector('[aria-selected="true"]')?.innerText || ''); if (/Shuffle a genre/.test(sel)) { how = 'listbox'; break; } await p.keyboard.press('ArrowDown'); } if (how !== 'none') break; }
    }
    await p.keyboard.press('Enter'); await p.waitForSelector('.genre-sheet .act', { timeout: 8000 }).catch(() => {});
    if (!(await p.locator('.genre-sheet .act').count())) throw new Error(`keyboard could not open Shuffle a genre (reached: ${how})`);
    const focusIn = await p.evaluate(() => !!document.activeElement.closest('dialog'));
    const first = (await p.locator('.genre-sheet .act').first().innerText()).split('\n')[0];
    await p.locator('.genre-sheet .act').first().focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(900);
    const picker = await p.locator('dialog[open] .dev').count();
    if (picker) { await p.locator('dialog[open] .dev', { hasText: 'Living Room' }).click(); await p.waitForTimeout(1500); }
    const s = await st(p);
    const genreOk = await js(p, `const s = window.__shelfMock.state().player; return s.list;`);
    if (await p.locator('dialog[open]:not(.closing)').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(300); }
    await ctx.setOffline(true); await p.evaluate(() => window.dispatchEvent(new Event('offline'))); await p.waitForTimeout(400);
    await go(p, '#/', 500); await row.click().catch(() => {}); await p.waitForTimeout(800);
    if (await p.locator('.genre-sheet .act').count()) { await p.locator('.genre-sheet .act').first().click(); await p.waitForTimeout(800); }
    const off = await p.innerText('#toasts').catch(() => '');
    await ctx.setOffline(false); await ctx.close();
    const r = { focusIn, first, picker, playing: s.playing, list: s.list, off: off.replace(/\n/g, ' ') };
    assert(focusIn && picker && s.playing && s.list > 0 && /offline/i.test(off), JSON.stringify(r));
    return JSON.stringify(r);
  });

  for (const scheme of ['light', 'dark']) {
    await test(`Genre sheet a11y ${scheme} at 320px: axe clean, radio names, focus back on the chip after Escape and after a pick, clear button named`, async () => {
      const { page: p, ctx } = await signedIn(browser, 'phone', { sink, label: `a11y-${scheme}`, colorScheme: scheme });
      await p.setViewportSize({ width: 320, height: 640 }); await go(p, '#/songs', 600);
      await p.focus('.chip:visible'); await p.keyboard.press('Enter'); await p.waitForSelector('.genre-sheet .act'); await p.waitForTimeout(400);
      const src = require('fs').readFileSync(require.resolve('axe-core/axe.min.js', { paths: [__dirname, require('path').join(__dirname, '..')] }), 'utf8'); await p.evaluate(src);
      const v = await p.evaluate(async () => (await axe.run(document.querySelector('dialog[open]'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] })).violations.map((x) => `${x.id}(${x.nodes.length})`));
      const radios = await p.$$eval('.genre-sheet [role="radio"]', (r) => r.slice(0, 3).map((x) => `${x.innerText.replace(/\n/g, ' ')}|${x.getAttribute('aria-checked')}`));
      const hOverflow = await p.evaluate(() => { const d = document.querySelector('dialog[open]'); return d.scrollWidth > d.clientWidth + 1; });
      await p.keyboard.press('Escape'); await p.waitForTimeout(500); const f1 = await p.evaluate(() => document.activeElement.getAttribute('aria-label'));
      await p.keyboard.press('Enter'); await p.waitForSelector('.genre-sheet .act'); await p.locator('.genre-sheet [role="radio"]').nth(1).focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(600);
      const f2 = await p.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.className);
      const clear = await p.getAttribute('.chip-x:visible', 'aria-label').catch(() => null);
      await shot(p, `phone-320-${scheme}-r16-genre-chip`);
      await ctx.close();
      const r = { v, radios, hOverflow, f1, f2, clear };
      assert(!v.length && /^Genre: /.test(f1 || '') && /^Genre: /.test(f2 || '') && clear === 'Show all genres' && !hOverflow, JSON.stringify(r));
      return JSON.stringify(r);
    });
  }

  await test('No console errors', async () => { const real = sink.filter((x) => !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(x)); assert(!real.length, JSON.stringify(real.slice(0, 6))); return `${sink.length - real.length} network errors from offline/fault tests ignored`; });
  await browser.close();
  summary();
})();
