// axe-core scan of every screen, phone + desktop, light + dark. Also touch-target and icon-label checks.
const fs = require('fs');
const path = require('path');
const { chromium, signedIn, go } = require('./lib.cjs');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const ROUTES = ['#/', '#/artists', 'ARTIST', '#/albums', 'ALBUM', '#/songs', '#/genres', '#/genre/Folk', '#/playlists', 'PLAYLIST', '#/search', 'SEARCHQ', '#/settings', 'NOW', 'QUEUE', 'PICKER', 'SHORTCUTS', 'GENRE_EDIT', 'PROARTIST', 'POPULAR', 'RELEASES', 'RELEASES_APPEARS', 'SONG', 'SONG404'];
(async () => {
  const browser = await chromium.launch();
  const out = {};
  const sink = [];
  for (const vp of ['phone', 'desktop']) for (const scheme of ['light', 'dark']) {
    const { ctx, page } = await signedIn(browser, vp, { colorScheme: scheme, reducedMotion: 'reduce', sink, label: `${vp}-${scheme}` });
    const ids = await page.evaluate(async () => {
      const db = await new Promise((r) => { const q = indexedDB.open('shelf'); q.onsuccess = () => r(q.result); });
      return null;
    }).catch(() => null);
    // start playback so Now Playing has content
    await go(page, '#/albums', 500);
    await page.locator('#menu .screen:last-child [role="option"]').nth(2).click(); await page.waitForTimeout(700);
    const albumHash = await page.evaluate(() => location.hash.replace(/\?.*/, '')) ;
    await page.click('.l-actions button:has-text("Play")'); await page.waitForTimeout(800);
    if (await page.locator('dialog[open] .dev').count()) { await page.click('dialog[open] .dev:has-text("Living Room")'); await page.waitForTimeout(1200); await page.keyboard.press('Escape'); await page.waitForTimeout(400); }
    await go(page, '#/artists', 500);
    await page.locator('#menu .screen:last-child [role="option"]').nth(2).click(); await page.waitForTimeout(700);
    const artistHash = await page.evaluate(() => location.hash);
    await go(page, '#/playlists', 500);
    await page.locator('#menu .screen:last-child [role="option"]').nth(0).click(); await page.waitForTimeout(700);
    const plHash = await page.evaluate(() => location.hash);
    for (const r of ROUTES) {
      await page.keyboard.press('Escape').catch(() => {});
      if (r.startsWith('#')) await go(page, r, 900);
      else if (r === 'ARTIST') await go(page, artistHash.includes('artist') ? artistHash : '#/artists', 900);
      else if (r === 'ALBUM') await go(page, albumHash, 900);
      else if (r === 'PLAYLIST') await go(page, plHash, 1000);
      else if (r === 'SEARCHQ') { await go(page, '#/search?q=blue', 1200); }
      else if (r === 'NOW') { await go(page, '#/', 400); if (vp === 'desktop') { await page.keyboard.press('Shift+N'); await page.waitForTimeout(700); } else await go(page, '#/now', 900); }
      else if (r === 'QUEUE') { if (vp === 'desktop') { await page.keyboard.press('Shift+Q'); await page.waitForTimeout(900); } else await go(page, '#/queue', 900); }
      else if (r === 'PICKER') { await go(page, '#/', 400); await page.keyboard.press('Shift+O'); await page.waitForTimeout(1000); }
      else if (r === 'SHORTCUTS') { await go(page, '#/', 400); await page.keyboard.press('?'); await page.waitForTimeout(600); }
      else if (r === 'PROARTIST') { const I = await page.evaluate(() => window.__shelfMock.ids); await go(page, `#/artist/${I.proArtist}`, 1800); }
      else if (r === 'POPULAR') { const I = await page.evaluate(() => window.__shelfMock.ids); await go(page, `#/artist/${I.proArtist}/popular`, 1800); }
      else if (r === 'RELEASES') { const I = await page.evaluate(() => window.__shelfMock.ids); await go(page, `#/artist/${I.proArtist}/releases`, 1800); }
      else if (r === 'RELEASES_APPEARS') { const I = await page.evaluate(() => window.__shelfMock.ids); await go(page, `#/artist/${I.proArtist}/releases?tab=appears_on`, 1800); }
      else if (r === 'SONG') { const I = await page.evaluate(() => window.__shelfMock.ids); await go(page, `#/track/${I.proTrack}`, 1800); }
      else if (r === 'SONG404') { const I = await page.evaluate(() => window.__shelfMock.ids); await go(page, `#/track/${I.unknown}`, 1500); }
      else if (r === 'GENRE_EDIT') { await go(page, '#/genres', 600); await page.click('button:has-text("Edit")').catch(() => {}); await page.waitForTimeout(500); }
      await page.evaluate((src) => { if (!window.axe) (0, eval)(src); }, AXE);
      const res = await page.evaluate(async () => {
        const r = await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'], resultTypes: ['violations'] });
        return r.violations.map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, help: v.help, targets: v.nodes.slice(0, 4).map((n) => n.target.join(' ') + ' :: ' + (n.failureSummary || '').split('\n').slice(1, 2).join('')) }));
      });
      // touch targets < 44 for interactive visible elements
      const small = await page.evaluate(() => {
        const els = [...document.querySelectorAll('button, a[href], input, select, [role="tab"], [role="radio"], summary')].filter((e) => e.offsetParent !== null && !e.closest('[hidden]') && !e.closest('.mock-panel') && !e.closest('[aria-hidden="true"]'));
        return els.map((e) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), d: (e.getAttribute('aria-label') || e.innerText || e.className || e.tagName).slice(0, 40).replace(/\n/g, ' ') }; })
          .filter((x) => x.w > 0 && (x.w < 44 || x.h < 44) && !/^(a|span)$/i.test(x.d));
      });
      const unlabeled = await page.evaluate(() => [...document.querySelectorAll('button, a[href]')].filter((e) => e.offsetParent !== null && !(e.getAttribute('aria-label') || e.innerText.trim() || e.getAttribute('title'))).map((e) => e.outerHTML.slice(0, 120)));
      out[`${vp}-${scheme} ${r}`] = { axe: res, small: small.slice(0, 12), unlabeled };
      await page.keyboard.press('Escape').catch(() => {});
      await page.waitForTimeout(300);
    }
    await ctx.close();
  }
  fs.writeFileSync(path.join(__dirname, '..', 'axe-results.json'), JSON.stringify(out, null, 1));
  const agg = {};
  for (const [k, v] of Object.entries(out)) for (const x of v.axe) { const key = `${x.impact} ${x.id}`; (agg[key] ||= []).push(`${k} (${x.n})`); }
  for (const [k, v] of Object.entries(agg)) console.log(k, '→', v.length, 'screens; e.g.', v.slice(0, 4).join(', '));
  const sm = {};
  for (const [k, v] of Object.entries(out)) for (const x of v.small) { const key = `${x.d} ${x.w}x${x.h}`; (sm[key] ||= []).push(k); }
  console.log('\nSMALL TARGETS:'); for (const [k, v] of Object.entries(sm)) console.log(' ', k, '→', v.length, v.slice(0, 2).join(', '));
  const ul = new Set(); for (const v of Object.values(out)) v.unlabeled.forEach((x) => ul.add(x));
  console.log('\nUNLABELED:', [...ul]);
  console.log('console:', JSON.stringify(sink));
  await browser.close();
})();
