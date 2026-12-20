// Round 11: service-worker update flow (launch auto-swap, mid-session toast, no loop, offline,
// playback never cut by an automatic swap, stale HTTP cache, migration from an old build).
// Runs against scratch copies of the app (git archive) served on :8002 with max-age caching; app/ is never touched.
const { chromium, VIEWPORTS, watch } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const { serve } = require('./static-server.cjs');
const { execSync } = require('child_process');
const fs = require('fs'), path = require('path');
const REPO = path.join(__dirname, '..', '..');
const SITE = path.join(require('os').tmpdir(), 'shelf-qa-swsite');
const URL0 = 'http://127.0.0.1:8002/';
const HEAD = execSync('git rev-parse --short HEAD', { cwd: REPO }).toString().trim();
const OLD = process.env.OLD_REF || '2b44174'; // last build before the launch auto-swap fix

function deploy(tag, ref = 'HEAD') {
  fs.rmSync(SITE, { recursive: true, force: true }); fs.mkdirSync(SITE, { recursive: true });
  execSync(`git archive ${ref} app | tar -x -C ${SITE} --strip-components=1`, { cwd: REPO });
  const sw = path.join(SITE, 'sw.js'); fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace(/const VERSION = '[^']+'/, `const VERSION = '${tag}'`));
  fs.appendFileSync(path.join(SITE, 'js', 'main.js'), `\nwindow.__qaBuild = '${tag}'; window.__qaHad = !!navigator.serviceWorker.controller;\n`);
}
const build = (p) => p.evaluate(() => window.__qaBuild).catch(() => 'n/a');
const keys = (p) => p.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('shelf-shell-')).join(','));
const toastTxt = (p) => p.innerText('#toasts').catch(() => '');
function navCounter(p) { const c = { n: 0 }; p.on('load', () => { c.n++; }); return c; } // full page loads only (hash routes don't count)
async function controlled(p) { await p.waitForFunction(async () => { const r = await navigator.serviceWorker.getRegistration(); return !!navigator.serviceWorker.controller && r?.active?.state === 'activated' && !r.installing && !r.waiting; }, null, { timeout: 20000 }); }
// A returning user: the page was loaded under the worker. In Chromium the first-visit page AND the first reload after it
// report no controller while main.js runs (see the first-visit test), so a returning user is set up with two reloads.
async function returning(p, url = URL0) { await p.goto(url); await controlled(p); await p.reload(); await p.waitForTimeout(800); await p.reload(); await p.waitForTimeout(1500); if (!(await p.evaluate(() => window.__qaHad))) throw new Error('setup: reloaded page was not controlled at load'); await p.evaluate(() => { window.__ev = []; navigator.serviceWorker.addEventListener('controllerchange', () => window.__ev.push('cc@' + Math.round(performance.now()))); }); }
async function signIn(p) {
  await p.waitForFunction(() => !!window.__shelfMock);
  await p.evaluate(() => window.__shelfMock.setConfig({ latency: 5, fault: 'none' }));
  await p.click('.btn-signin'); await p.waitForSelector('#mock-agree'); await p.$eval('#mock-agree', (b) => b.click());
  await p.waitForFunction(() => /Library updated/.test(document.body.innerText), null, { timeout: 60000 });
}
async function playInBrowser(p) {
  await p.evaluate(() => { location.hash = '#/albums'; }); await p.waitForTimeout(700);
  await p.locator('#menu [role="option"]').nth(1).click(); await p.waitForTimeout(900);
  await p.locator('button:text-is("Play"):visible').first().click(); await p.waitForTimeout(900);
  if (await p.locator('dialog[open] .dev').count()) { await p.locator('dialog[open] .dev').first().click(); await p.waitForTimeout(1500); }
  if (await p.locator('dialog[open]:not(.closing)').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(500); }
  await p.evaluate(() => { window.__qaPlaying = true; });
  return p.innerText('.npbar, #np').catch(() => '');
}
const stillPlaying = (p) => p.evaluate(() => window.__qaPlaying === true).catch(() => false);
const updateNow = (p) => p.evaluate(async () => { try { await (await navigator.serviceWorker.getRegistration()).update(); } catch {} });

(async () => {
  const srv = await serve(SITE, 8002);
  const browser = await chromium.launch();
  const sink = [];
  const fresh = async (label) => { const ctx = await browser.newContext(VIEWPORTS.desktop); const p = await ctx.newPage(); watch(p, sink, label); return { ctx, p }; };

  if (!process.env.ONLY || process.env.ONLY === 'a') await test('(a) New version deployed, app reopened: switches automatically within one reload, no toast, no loop', async () => {
    deploy('qa-v1'); const { ctx, p } = await fresh('a');
    try {
      await returning(p); await p.close();
      deploy('qa-v2');
      const q = await ctx.newPage(); watch(q, sink, 'a2'); const nav = navCounter(q);
      await q.goto(URL0); await q.waitForTimeout(6000);
      const r1 = { build: await build(q), keys: await keys(q), navs: nav.n, toast: await toastTxt(q) };
      await q.waitForTimeout(16000); // past the launch window: nothing more happens
      const r2 = { build: await build(q), navs: nav.n, toast: await toastTxt(q) };
      assert(r1.build === 'qa-v2' && /qa-v2/.test(r1.keys) && !/qa-v1/.test(r1.keys) && r1.navs <= 2 && !/new version/i.test(r1.toast) && r2.navs === r1.navs && !/new version/i.test(r2.toast), JSON.stringify({ r1, r2 }));
      return `reopen → ${r1.build} after ${r1.navs - 1} automatic reload(s); caches ${r1.keys}; no toast; no further reloads in 16s`;
    } finally { await ctx.close(); }
  });

  if (!process.env.ONLY || process.env.ONLY === 'a2') await test('(a2) Worker already waiting at launch (the user\'s case): next launch activates it, no toast', async () => {
    deploy('qa-v1'); const { ctx, p } = await fresh('a2');
    try {
      await returning(p);
      await p.waitForTimeout(15500); // past the launch window, so the update below is only offered
      deploy('qa-v2'); await updateNow(p); await p.waitForTimeout(3000);
      const waiting = await p.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting);
      const t1 = await toastTxt(p);
      // Reload the same tab (the client never goes away, so the browser alone would never activate the waiting worker).
      const nav = navCounter(p); await p.reload(); await p.waitForTimeout(6000);
      const r = { waiting, toastBefore: t1, build: await build(p), keys: await keys(p), navs: nav.n, toastAfter: await toastTxt(p) };
      assert(waiting && /new version/i.test(t1) && r.build === 'qa-v2' && !/qa-v1/.test(r.keys) && r.navs <= 2 && !/new version/i.test(r.toastAfter), JSON.stringify(r));
      return `waiting worker + toast mid-session; reload → ${r.build} (${r.navs} navigations), no toast`;
    } finally { await ctx.close(); }
  });

  if (!process.env.ONLY || process.env.ONLY === 'b') await test('(b) New version mid-session (>15s): toast, no automatic reload; Reload swaps cleanly once', async () => {
    deploy('qa-v1'); const { ctx, p } = await fresh('b');
    try {
      await returning(p); await p.waitForTimeout(15500);
      deploy('qa-v2'); const nav = navCounter(p);
      await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // app comes back into view → reg.update()
      await p.waitForTimeout(4000);
      const t = await toastTxt(p); const before = { build: await build(p), navs: nav.n };
      assert(/A new version of Shelf is ready/.test(t) && before.build === 'qa-v1' && before.navs === 0, JSON.stringify({ t, before }));
      await p.click('#toasts button:has-text("Reload")'); await p.waitForTimeout(4000);
      const after = { build: await build(p), keys: await keys(p), navs: nav.n, toast: await toastTxt(p), ev: await p.evaluate(() => window.__ev).catch(() => null) };
      await p.waitForTimeout(5000);
      assert(after.build === 'qa-v2' && after.navs === 1 && !/qa-v1/.test(after.keys) && !/new version/i.test(after.toast) && nav.n === 1, JSON.stringify(after));
      return `toast via visibilitychange → Reload → ${after.build}, 1 reload, caches ${after.keys}`;
    } finally { await ctx.close(); }
  });

  await test('Offline still works after an update (shell from the new cache)', async () => {
    deploy('qa-v1'); const { ctx, p } = await fresh('off');
    try {
      await returning(p); await p.close(); deploy('qa-v2');
      const q = await ctx.newPage(); await q.goto(URL0); await q.waitForTimeout(6000);
      await ctx.setOffline(true); await q.reload(); await q.waitForTimeout(2000);
      const r = { build: await build(q), body: (await q.innerText('body')).slice(0, 80).replace(/\n/g, ' '), keys: await keys(q) };
      await ctx.setOffline(false);
      assert(r.build === 'qa-v2' && r.body.length > 10, JSON.stringify(r));
      return `offline reload → ${r.build}: "${r.body}"`;
    } finally { await ctx.close(); }
  });

  await test('Stale HTTP cache (max-age=600 on every file): the new precache holds the new files, not cached old ones', async () => {
    deploy('qa-v1'); const { ctx, p } = await fresh('stale');
    try {
      await returning(p); await p.close(); deploy('qa-v2');
      const q = await ctx.newPage(); await q.goto(URL0); await q.waitForTimeout(6000);
      const r = await q.evaluate(async () => { const c = await caches.open((await caches.keys()).find((k) => k.startsWith('shelf-shell-'))); const t = await (await c.match('js/main.js', { ignoreSearch: true }))?.text(); return (t || '').match(/__qaBuild = '([^']+)'/)?.[1]; });
      assert(r === 'qa-v2', `precached main.js is ${r}`);
      return `precached js/main.js is ${r}`;
    } finally { await ctx.close(); }
  });

  if (!process.env.ONLY || process.env.ONLY === 'first') await test('First-visit tab (became controlled by claim, not at load): mid-session update → toast → Reload actually reloads to the new version', async () => {
    deploy('qa-v1'); const { ctx, p } = await fresh('first');
    try {
      await p.goto(URL0); await controlled(p); await p.waitForTimeout(15500);
      deploy('qa-v2'); const nav = navCounter(p); await updateNow(p); await p.waitForTimeout(3000);
      const t = await toastTxt(p);
      if (/new version/i.test(t)) { await p.click('#toasts button:has-text("Reload")'); await p.waitForTimeout(4000); }
      const r = { hadControllerAtLoad: await p.evaluate(() => window.__qaHad), toast: /new version/i.test(t), navs: nav.n, build: await build(p), keys: await keys(p) };
      assert(!r.toast || (r.navs === 1 && r.build === 'qa-v2'), `Reload tapped but the page stayed on the old build while its cache was replaced: ${JSON.stringify(r)}`);
      return JSON.stringify(r);
    } finally { await ctx.close(); }
  });

  await test('Playback in this browser (mock SDK) is never cut off by an automatic swap — update lands inside the 15s launch window while playing', async () => {
    deploy('qa-v1'); const { ctx, p } = await fresh('play');
    try {
      await returning(p, URL0 + '?mock=1'); await signIn(p);
      await p.close();
      const q = await ctx.newPage(); watch(q, sink, 'play2'); const nav = navCounter(q);
      await q.goto(URL0); const t0 = Date.now();
      const np = await playInBrowser(q);
      deploy('qa-v2'); await updateNow(q); await q.waitForTimeout(5000);
      const r = { secsAtUpdate: Math.round((Date.now() - t0 - 5000) / 1000), playing: await stillPlaying(q), navs: nav.n, build: await build(q), toast: await toastTxt(q), np: np.replace(/\n/g, ' ').slice(0, 60) };
      assert(r.playing && r.navs === 1, `music cut off by an automatic reload: ${JSON.stringify(r)}`);
      return JSON.stringify(r);
    } finally { await ctx.close(); }
  });

  await test('Playback in tab 1 is not cut off when a second Shelf tab is opened while an update is waiting', async () => {
    deploy('qa-v1'); const { ctx, p } = await fresh('tabs');
    try {
      await returning(p, URL0 + '?mock=1'); await signIn(p);
      const nav = navCounter(p);
      await playInBrowser(p); await p.waitForTimeout(15000);
      deploy('qa-v2'); await updateNow(p); await p.waitForTimeout(3000);
      const toast = await toastTxt(p);
      const q = await ctx.newPage(); watch(q, sink, 'tabs2'); await q.goto(URL0); await q.waitForTimeout(6000);
      const r = { toastTab1: /new version/i.test(toast), tab1Playing: await stillPlaying(p), tab1Navs: nav.n, tab1Build: await build(p), tab2Build: await build(q) };
      assert(r.tab1Playing && r.tab1Navs === 0, `tab 1 reloaded mid-song: ${JSON.stringify(r)}`);
      return JSON.stringify(r);
    } finally { await ctx.close(); }
  });

  await test(`Migration from the previous build (${OLD}) to ${HEAD}: what a user on the old build sees`, async () => {
    deploy('qa-old', OLD); const { ctx, p } = await fresh('mig');
    try {
      await returning(p); await p.waitForTimeout(1000);
      deploy('qa-new');
      const steps = [];
      for (let i = 1; i <= 3; i++) { await p.reload(); await p.waitForTimeout(5000); steps.push(`reload ${i}: ${await build(p)}${/new version/i.test(await toastTxt(p)) ? ' +toast' : ''}`); }
      await p.close();
      const q = await ctx.newPage(); await q.goto(URL0); await q.waitForTimeout(6000);
      steps.push(`all tabs closed, reopened: ${await build(q)}`);
      for (let i = 1; i <= 2; i++) { await q.reload(); await q.waitForTimeout(3000); steps.push(`then reload: ${await build(q)}`); }
      assert(/qa-new/.test(steps.at(-1)), steps.join(' | '));
      return steps.join(' | ');
    } finally { await ctx.close(); }
  });

  await browser.close(); srv.close();
  fs.rmSync(SITE, { recursive: true, force: true });
  const errs = sink.filter((e) => !/Failed to load resource|net::ERR_INTERNET_DISCONNECTED/.test(String(e)));
  console.log('console:', JSON.stringify(errs.slice(0, 5)));
  summary();
})();
