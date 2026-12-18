// PWA (manifest, SW, offline shell, update flow, installability) + performance / request counts.
const fs = require('fs'); const path = require('path');
const { chromium, signedIn, go, shot, VIEWPORTS } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const APP = '/home/user/shelf/app';
(async () => {
  const browser = await chromium.launch();
  const sink = [];

  await test('Manifest: fields, relative start_url/scope, icons exist with right sizes, maskable 512', async () => {
    const m = JSON.parse(fs.readFileSync(`${APP}/manifest.webmanifest`, 'utf8'));
    for (const k of ['name', 'short_name', 'display', 'start_url', 'scope', 'theme_color', 'background_color']) assert(m[k], `missing ${k}`);
    assert(m.display === 'standalone' && !m.start_url.startsWith('/') && !m.scope.startsWith('/'), 'relative + standalone');
    const sizes = {};
    for (const i of m.icons) {
      const buf = fs.readFileSync(path.join(APP, i.src));
      const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
      sizes[i.src] = `${w}x${h}`;
      assert(`${w}x${h}` === i.sizes, `${i.src} is ${w}x${h}, says ${i.sizes}`);
    }
    assert(m.icons.some((i) => i.purpose?.includes('maskable') && i.sizes === '512x512'), 'maskable 512');
    const has192m = m.icons.some((i) => i.purpose?.includes('maskable') && i.sizes === '192x192');
    return `${JSON.stringify(sizes)}; maskable 192: ${has192m}`;
  });

  await test('Installability (CDP Page.getInstallabilityErrors) and SW controls page', async () => {
    const ctx = await browser.newContext(VIEWPORTS.desktop);
    const page = await ctx.newPage();
    await page.goto('http://127.0.0.1:8000/');
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active, null, { timeout: 15000 });
    await page.reload(); await page.waitForTimeout(800);
    const controlled = await page.evaluate(() => !!navigator.serviceWorker.controller);
    const cdp = await ctx.newCDPSession(page);
    const inst = await cdp.send('Page.getInstallabilityErrors');
    const man = await cdp.send('Page.getAppManifest');
    assert(controlled, 'not controlled after reload');
    assert(!inst.installabilityErrors.length, JSON.stringify(inst.installabilityErrors));
    await ctx.close();
    return `manifest errors: ${JSON.stringify(man.errors)}`;
  });

  await test('Offline after first load: app shell + cached library work (mock), deep link too', async () => {
    const { ctx, page } = await signedIn(browser, 'phone', { sink, label: 'pwa' });
    await page.reload(); await page.waitForTimeout(1500);
    await ctx.setOffline(true);
    await page.evaluate(() => window.__shelfMock.setFault('offline'));
    await page.reload(); await page.waitForTimeout(2000);
    const home = await page.innerText('body');
    await shot(page, 'phone-light-50-offline-reload');
    assert(/Albums\s*400/.test(home), `home offline: ${home.slice(0, 200)}`);
    await page.goto('http://127.0.0.1:8000/#/albums'); await page.waitForTimeout(1500);
    assert(await page.locator('#menu .screen:last-child [role="option"]').count() > 5, 'albums offline');
    // album page of a cached album offline
    await page.locator('#menu .screen:last-child [role="option"]').nth(3).click(); await page.waitForTimeout(1000);
    const alb = await page.innerText('.screen:last-child').catch(() => '');
    await shot(page, 'phone-light-51-offline-album');
    await ctx.setOffline(false);
    await page.evaluate(() => window.__shelfMock.setFault('none'));
    await ctx.close();
    return `album offline shows tracks: ${/1\s/.test(alb)} :: ${alb.slice(0, 120).replace(/\n/g, ' | ')}`;
  });

  await test('Offline first visit to a non-cached navigation → offline.html', async () => {
    const ctx = await browser.newContext(VIEWPORTS.phone);
    const page = await ctx.newPage();
    await page.goto('http://127.0.0.1:8000/');
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active);
    await ctx.setOffline(true);
    await page.goto('http://127.0.0.1:8000/offline.html').catch(() => {});
    const t = await page.innerText('body').catch(() => '');
    await ctx.close();
    return t.slice(0, 80).replace(/\n/g, ' | ');
  });

  await test('SW update flow: new version → "A new version of Shelf is ready" toast → Reload swaps cleanly', async () => {
    const swPath = `${APP}/sw.js`;
    const orig = fs.readFileSync(swPath, 'utf8');
    const ctx = await browser.newContext(VIEWPORTS.desktop);
    const page = await ctx.newPage(); const s2 = []; require('./lib.cjs').watch(page, s2, 'swupd');
    try {
      await page.goto('http://127.0.0.1:8000/');
      await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration())?.active);
      await page.reload(); await page.waitForTimeout(800);
      fs.writeFileSync(swPath, orig.replace(/const VERSION = '[^']+'/, "const VERSION = 'qa-test-1'"));
      await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
      await page.waitForTimeout(2500);
      const t = await page.innerText('#toasts');
      assert(/A new version of Shelf is ready/.test(t), `toast: ${t}`);
      await page.click('#toasts button:has-text("Reload")');
      await page.waitForTimeout(3000);
      const navType = await page.evaluate(() => performance.getEntriesByType('navigation')[0].type);
      assert(navType === 'reload', `page did not reload (${navType})`);
      const keys = await page.evaluate(async () => (await caches.keys()).join(','));
      assert(/qa-test-1/.test(keys) && !/0e1dcc521f/.test(keys), `caches ${keys}`);
      return `caches after update: ${keys}; console: ${s2.length}`;
    } finally { fs.writeFileSync(swPath, orig); await ctx.close(); }
  });

  await test('Weight: JS/CSS/fonts transferred on cold load; load time', async () => {
    const ctx = await browser.newContext(VIEWPORTS.desktop);
    const page = await ctx.newPage();
    const sizes = { js: 0, css: 0, font: 0, img: 0, other: 0 }; let n = 0; const files = [];
    page.on('response', async (r) => { try { const b = await r.body(); const t = r.request().resourceType(); const k = t === 'script' ? 'js' : t === 'stylesheet' ? 'css' : t === 'font' ? 'font' : t === 'image' ? 'img' : 'other'; sizes[k] += b.length; n++; files.push(r.url().replace('http://127.0.0.1:8000/', '')); } catch {} });
    const t0 = Date.now();
    await page.goto('http://127.0.0.1:8000/', { waitUntil: 'load' });
    const loadMs = Date.now() - t0;
    await page.waitForSelector('.client-id');
    const ready = Date.now() - t0;
    const perf = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; const p = performance.getEntriesByName('first-contentful-paint')[0]; return { dcl: Math.round(n.domContentLoadedEventEnd), fcp: Math.round(p?.startTime || 0) }; });
    await ctx.close();
    const kb = Object.fromEntries(Object.entries(sizes).map(([k, v]) => [k, `${(v / 1024).toFixed(1)}KB`]));
    const mock = files.filter((f) => f.includes('mock')).length;
    return `requests ${n}, ${JSON.stringify(kb)}, load ${loadMs}ms, setup ready ${ready}ms, ${JSON.stringify(perf)}; mock modules loaded in real mode: ${mock}`;
  });

  await test('Request counts: first sync, idle minute, resync (incremental stops at known items)', async () => {
    const { ctx, page } = await signedIn(browser, 'phone', { sink, label: 'counts' });
    const log = () => page.evaluate(() => window.__shelfMock.log.map((e) => `${e[0]} ${e[1].split('?')[0]}`));
    const first = await log();
    const group = (l) => l.reduce((a, x) => { const k = x.replace(/\/[A-Za-z0-9]{22}/g, '/{id}'); a[k] = (a[k] || 0) + 1; return a; }, {});
    const n0 = first.length;
    await page.click('text=Refresh'); await page.waitForTimeout(2500);
    const resync = (await log()).slice(n0);
    await page.evaluate(() => window.__shelfMock.externalChange());
    const n1 = (await log()).length;
    await page.click('text=Refresh'); await page.waitForTimeout(4000);
    const afterExt = (await log()).slice(n1);
    const home = await page.innerText('#menu');
    // idle polling for 65s with nothing playing
    const n2 = (await log()).length;
    await page.waitForTimeout(Number(process.env.IDLE_MS || 65000));
    const idle = (await log()).slice(n2);
    // hidden tab: no polling
    await ctx.close();
    return `first sync ${n0} req ${JSON.stringify(group(first))}\n   resync(no changes) ${resync.length} ${JSON.stringify(group(resync))}\n   resync after external change ${afterExt.length} ${JSON.stringify(group(afterExt))}; home: ${home.replace(/\n/g, ' ').slice(0, 80)}\n   idle 65s: ${idle.length} ${JSON.stringify(group(idle))}`;
  });

  await test('Polling: 5s while playing, none while hidden', async () => {
    const { ctx, page } = await signedIn(browser, 'phone', { sink, label: 'poll' });
    await go(page, '#/albums', 400); await page.locator('#menu .screen:last-child [role="option"]').nth(2).click(); await page.waitForTimeout(700);
    await page.click('.l-actions button:has-text("Play")'); await page.waitForTimeout(800);
    await page.click('dialog[open] .dev:has-text("Living Room")'); await page.waitForTimeout(1500); await page.keyboard.press('Escape');
    const L = () => page.evaluate(() => window.__shelfMock.log.length);
    let n = await L(); await page.waitForTimeout(16000);
    const playing = await page.evaluate((k) => window.__shelfMock.log.slice(k).map((e) => e[0] + ' ' + e[1].split('?')[0]), n);
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    n = await L(); await page.waitForTimeout(16000);
    const hidden = await page.evaluate((k) => window.__shelfMock.log.slice(k).map((e) => e[0] + ' ' + e[1].split('?')[0]), n);
    await ctx.close();
    assert(hidden.length === 0, `requests while hidden: ${hidden.join(', ')}`);
    return `playing 16s: ${playing.length} (${[...new Set(playing)].join(', ')})`;
  });

  await test('Rapid tapping: 10× next + 6× play/pause quickly; state consistent, no errors', async () => {
    const { ctx, page } = await signedIn(browser, 'phone', { sink, label: 'rapid' });
    await go(page, '#/albums', 400); await page.locator('#menu .screen:last-child [role="option"]').nth(6).click(); await page.waitForTimeout(700);
    await page.click('.l-actions button:has-text("Play")'); await page.waitForTimeout(800);
    await page.click('dialog[open] .dev:has-text("Living Room")'); await page.waitForTimeout(1500); await page.keyboard.press('Escape');
    await go(page, '#/now', 800);
    for (let i = 0; i < 10; i++) await page.click('#np-layer button[aria-label="Next"]', { delay: 0 });
    for (let i = 0; i < 6; i++) await page.click('#np-layer .playbtn', { delay: 0 });
    await page.waitForTimeout(3000);
    const ui = await page.evaluate(() => ({ title: document.querySelector('#np-layer h1, #np-layer .np-t, #np-layer [class*=title]')?.innerText, play: document.querySelector('#np-layer .playbtn').getAttribute('aria-label') }));
    const st = await page.evaluate(() => window.__shelfMock.state().player);
    const reqs = await page.evaluate(() => window.__shelfMock.log.filter((e) => e[2] >= 400).map((e) => e.join(' ')));
    await shot(page, 'phone-light-52-after-rapid');
    await ctx.close();
    assert((ui.play === 'Pause') === st.playing, `UI ${ui.play} vs server playing=${st.playing}`);
    return `server index ${st.index} playing ${st.playing}; UI "${ui.title}" ${ui.play}; error responses ${reqs.join(' ; ')}`;
  });

  console.log('console:', JSON.stringify(sink));
  await browser.close();
  process.exit(summary() ? 1 : 0);
})();
