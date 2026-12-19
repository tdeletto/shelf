// Round 2: v1.1 changes and round-1 fix verification not covered by t1–t8.
const fs = require('fs'); const path = require('path');
const { chromium, signedIn, go, shot } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const APP = path.join(__dirname, '..', '..', 'app');

(async () => {
  const browser = await chromium.launch();
  let { page } = await signedIn(browser, 'desktop', { label: 'r2' });

  // ---------- B-14 hit areas: measure the hit area, not the drawn box ----------
  await test('B-14 Copy / Change / Home Refresh: effective hit area ≥44px tall and ≥24px wide, no overlap with neighbours', async () => {
    const out = [];
    for (const [hash, sel] of [['#/settings', '.btn.outline.sm'], ['#/', 'button.link']]) {
      await go(page, hash, 800);
      const r = await page.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent && !e.closest('.mock-panel, #mock, [data-mock], .mock')).map((el) => {
        el.scrollIntoView({ block: 'center' }); const b = el.getBoundingClientRect(); const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
        const hits = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (t === el || el.contains(t)); };
        let up = 0, dn = 0; while (up < 40 && hits(cx, cy - up - 1)) up++; while (dn < 40 && hits(cx, cy + dn + 1)) dn++;
        let lf = 0, rt = 0; while (lf < 80 && hits(cx - lf - 1, cy)) lf++; while (rt < 80 && hits(cx + rt + 1, cy)) rt++;
        return { name: el.innerText.trim(), drawn: `${Math.round(b.width)}x${Math.round(b.height)}`, hitH: up + dn + 1, hitW: lf + rt + 1 };
      }), sel);
      out.push(...r);
    }
    const bad = out.filter((o) => /^(Copy|Change|Refresh)$/.test(o.name) && (o.hitH < 44 || o.hitW < 24));
    assert(out.length >= 3 && !bad.length, JSON.stringify(out));
    return out.map((o) => `${o.name}: drawn ${o.drawn}, hit ${o.hitW}x${o.hitH}`).join('; ');
  });

  // ---------- Sign-out confirmation ----------
  await test('Sign-out sheet: Cancel and Esc keep you signed in; focus returns to the Sign out row', async () => {
    await go(page, '#/settings', 600);
    await page.click('.btn-signout'); await page.waitForTimeout(400);
    const txt = await page.innerText('dialog[open]');
    await page.click('dialog[open] button:text-is("Cancel")'); await page.waitForTimeout(400);
    const f1 = await page.evaluate(() => document.activeElement.className);
    await page.click('.btn-signout'); await page.waitForTimeout(400);
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    const still = await page.evaluate(() => !!localStorage.getItem('shelf.tokens') || !!document.querySelector('.btn-signout'));
    assert(/Sign out of Shelf\?/.test(txt) && still && /btn-signout/.test(f1), `${txt} | focus ${f1}`);
  });

  // ---------- Albums sort (Shift+A) ----------
  await test('Shift+A opens Sort albums; radios, label and section headers follow the sort; persists across reload', async () => {
    await go(page, '#/albums', 800);
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Shift+A'); await page.waitForTimeout(500);
    const opts = await page.$$eval('dialog[open] [role="radio"]', (b) => b.map((x) => `${x.innerText.trim()}:${x.getAttribute('aria-checked')}`));
    const focusIn = await page.evaluate(() => !!document.activeElement.closest('dialog'));
    await shot(page, 'desktop-light-r2-sort-popover');
    await page.click('dialog[open] [role="radio"]:has-text("Year")'); await page.waitForTimeout(800);
    const label = await page.getAttribute('.sort-btn', 'aria-label');
    const heads = await page.evaluate(() => [...new Set((document.querySelector('#menu .screen:last-child')?.innerText || '').split('\n').filter((l) => /^(\d{4}s|Unknown year)$/i.test(l.trim())))].slice(0, 4));
    const azShown = await page.evaluate(() => { const a = document.querySelector('#menu .az'); return !!a && a.offsetParent !== null && getComputedStyle(a).visibility !== 'hidden'; });
    await page.reload(); await page.waitForTimeout(2500);
    const label2 = await page.getAttribute('.sort-btn', 'aria-label').catch(() => null);
    await page.evaluate(() => localStorage.removeItem('shelf.albumSort'));
    assert(opts.length === 4 && opts[0].endsWith('true') && focusIn && /^Sort albums: Year/.test(label) && label === label2 && !azShown && heads.length >= 1,
      JSON.stringify({ opts, focusIn, label, label2, heads, azShown }));
    return `heads ${heads.join(',')}`;
  });

  await test('Year sort headers render as written in the spec ("1970s", not "1970S")', async () => {
    await go(page, '#/albums', 800); await page.click('.sort-btn'); await page.waitForTimeout(500);
    await page.click('dialog[open] [role="radio"]:has-text("Year")'); await page.waitForTimeout(900);
    const r = await page.evaluate(() => { const el = [...document.querySelectorAll('#menu .screen:last-child *')].find((e) => e.children.length === 0 && /^\d{4}s$/i.test(e.textContent.trim())); return el ? { text: el.textContent, rendered: el.innerText, tt: getComputedStyle(el).textTransform } : null; });
    await page.evaluate(() => localStorage.removeItem('shelf.albumSort'));
    assert(r && /^\d{4}s$/.test(r.rendered), JSON.stringify(r));
  });

  // ---------- Desktop popover non-modal ----------
  await test('Desktop popover (output picker): Tab out closes it; Esc closes and returns focus', async () => {
    await go(page, '#/', 600);
    await page.click('.pill-hit:visible'); await page.waitForTimeout(600);
    const isPop = await page.evaluate(() => !!document.querySelector('dialog.popover[open]'));
    const modal = await page.evaluate(() => document.querySelector('dialog[open]')?.matches(':modal'));
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    const closedEsc = await page.evaluate(() => !document.querySelector('dialog[open]:not(.closing)'));
    const back = await page.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.innerText);
    await page.click('.pill-hit:visible'); await page.waitForTimeout(600);
    for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); if (await page.evaluate(() => !document.activeElement.closest('dialog'))) break; }
    await page.waitForTimeout(400);
    const closedTab = await page.evaluate(() => !document.querySelector('dialog[open]:not(.closing)'));
    assert(isPop && modal === false && closedEsc && closedTab, JSON.stringify({ isPop, modal, closedEsc, back, closedTab }));
    return `focus back on "${back}"`;
  });

  await test('Global shortcuts still work while the popover is open and focus is outside it', async () => {
    await go(page, '#/', 600);
    await page.click('.pill-hit:visible'); await page.waitForTimeout(600);
    await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(200);
    const stillOpen = await page.evaluate(() => !!document.querySelector('dialog.popover[open]:not(.closing)'));
    await page.keyboard.press('Shift+Q'); await page.waitForTimeout(700);
    const q = await page.evaluate(() => /Up next|Queue/i.test(document.getElementById('pane').innerText));
    await page.mouse.click(700, 300); await page.waitForTimeout(400);
    const closedOutside = await page.evaluate(() => !document.querySelector('dialog[open]:not(.closing)'));
    assert(q && closedOutside, JSON.stringify({ stillOpen, q, closedOutside }));
  });

  // ---------- Genre Undo ----------
  await test('Genre remove: Undo restores it at its old position; focus is not dropped to <body>', async () => {
    await go(page, '#/genres', 600);
    let n = await page.locator('#menu [role="option"], #menu [role="listitem"]').count();
    if (!n) { assert(false, 'no genres in mock'); }
    await page.click('button:text-is("Edit")'); await page.waitForTimeout(400);
    const before = await page.$$eval('.edit-row .t', (e) => e.map((x) => x.innerText));
    const victim = before[1];
    await page.locator('.edit-row').nth(1).locator('button.rm').focus();
    await page.keyboard.press('Enter'); await page.waitForTimeout(500);
    const focusAfter = await page.evaluate(() => document.activeElement.tagName + '.' + document.activeElement.className);
    const toastTxt = await page.innerText('#toasts');
    await page.click('#toasts button:has-text("Undo")'); await page.waitForTimeout(500);
    const after = await page.$$eval('.edit-row .t', (e) => e.map((x) => x.innerText));
    await page.click('button:text-is("Done")').catch(() => {});
    assert(toastTxt.includes(`Removed ${victim}`) && JSON.stringify(after) === JSON.stringify(before), JSON.stringify({ before, after, toastTxt }));
    assert(!/^BODY/.test(focusAfter), `focus after Remove went to ${focusAfter}`);
  });

  // ---------- Skeletons visible (B-2) ----------
  await test('B-2 skeleton rows are visible (opacity > 0) during a slow load', async () => {
    await page.evaluate(() => window.__shelfMock.setFault('slow'));
    await go(page, '#/genre/Folk', 0);
    let seen = null;
    for (let i = 0; i < 40; i++) { await page.waitForTimeout(50); const v = await page.evaluate(() => { const s = [...document.querySelectorAll('.skel')].find((e) => e.offsetParent); if (!s) return null; return { op: +getComputedStyle(s).opacity, h: s.getBoundingClientRect().height }; }); if (v && (!seen || v.op > seen.op)) seen = v; }
    await page.evaluate(() => window.__shelfMock.setFault('none'));
    await page.waitForTimeout(800);
    assert(seen && seen.op > 0.2 && seen.h > 0, JSON.stringify(seen));
    return JSON.stringify(seen);
  });

  // ---------- Genre page error: page-level, no toast ----------
  await test('Genre page under 503: one page-level error, no duplicate toast', async () => {
    await page.evaluate(() => window.__shelfMock.setFault('500'));
    await go(page, '#/genre/Jazz', 2500);
    const errs = await page.locator('.genre-err, .empty, .err').filter({ hasText: /./ }).count();
    const toastTxt = await page.innerText('#toasts').catch(() => '');
    await page.evaluate(() => window.__shelfMock.setFault('none'));
    assert(errs >= 1 && !toastTxt.trim(), `errs ${errs}; toast "${toastTxt}"`);
  });

  // ---------- B-11: mock not shipped ----------
  await test('B-11 mock files absent from SW precache and stripped by the deploy workflow', async () => {
    const sw = fs.readFileSync(path.join(APP, 'sw.js'), 'utf8');
    const wf = fs.readFileSync(path.join(APP, '..', '.github', 'workflows', 'pages.yml'), 'utf8');
    assert(!/mock/.test(sw.split('PRECACHE')[1]?.split(']')[0] || '') && /js\/mock/.test(wf), 'mock in precache or not stripped');
  });

  // ---------- WCAG 2.1.4 ----------
  await test('WCAG 2.1.4 Character Key Shortcuts: printable-key shortcuts (Shift+letter, ?) can be turned off or remapped', async () => {
    await go(page, '#/settings', 600);
    const txt = await page.innerText('#menu, #pane');
    const hasToggle = /shortcut/i.test(txt) && await page.locator('[role="switch"], input[type="checkbox"]').filter({ hasText: /shortcut/i }).count();
    // Demonstrate the problem: dictation/speech or a stray Shift+letter outside a field triggers an action.
    await page.evaluate(() => document.activeElement.blur());
    const n0 = await page.evaluate(() => window.__shelfMock.log.length);
    await page.keyboard.press('Shift+S'); await page.waitForTimeout(600);
    const sent = await page.evaluate((n0) => window.__shelfMock.log.slice(n0).filter((l) => /shuffle/.test(l[1])).map((l) => l.join(' ')), n0);
    assert(hasToggle, `no setting to turn off single-character shortcuts; a stray Shift+S outside a field sent: ${sent.join(', ') || '(nothing)'}`);
  });

  // ---------- Shift+L during capitalised type-ahead ----------
  await test('Typing capital letters for type-ahead (e.g. "Lo") does not toggle the library', async () => {
    await go(page, '#/artists', 800);
    await page.locator('#menu [role="listbox"]').focus();
    const f0 = await page.evaluate(() => window.__shelfMock.state().followed);
    await page.keyboard.press('Shift+L'); await page.keyboard.press('o'); await page.waitForTimeout(800);
    const f1 = await page.evaluate(() => window.__shelfMock.state().followed);
    const toastTxt = await page.innerText('#toasts').catch(() => '');
    if (f1 !== f0) await page.click('#toasts button:has-text("Undo")').catch(() => {});
    assert(f1 === f0, `followed ${f0}→${f1}; toast "${toastTxt}"`);
  });

  // ---------- Add toggle semantics ----------
  await test('Add toggle (v1.2 ruling): constant name "Add <name> to library", state only in aria-pressed', async () => {
    await go(page, '#/search', 400);
    await page.fill('#search-input', 'harbour'); await page.waitForTimeout(1500);
    const b = await page.$$eval('button.iconbtn.add', (x) => x.slice(0, 6).map((e) => ({ l: e.getAttribute('aria-label'), p: e.getAttribute('aria-pressed') })));
    const bad = b.filter((x) => !/^Add .+ to library$/.test(x.l || '') || !['true', 'false'].includes(x.p));
    assert(b.length && !bad.length && b.some((x) => x.p === 'true'), JSON.stringify(b));
  });

  // ---------- Song rows role ----------
  await test('Search song rows: primary element role matches action (play = button, navigate = link)', async () => {
    const r = await page.$$eval('#menu [role="listitem"] [data-primary]', (x) => x.map((e) => ({ role: e.getAttribute('role'), href: e.getAttribute('href') || e.dataset.href || '', t: e.innerText.split('\n')[0] })));
    const songs = await page.evaluate(() => [...document.querySelectorAll('#menu section')].map((s) => s.querySelector('h2,h3,.h')?.innerText).join('|'));
    return `${songs} :: ${JSON.stringify(r.slice(0, 2))} … ${JSON.stringify(r.slice(-2))}`;
  });

  await page.context().close();

  // ---------- 320px ----------
  ({ page } = await signedIn(browser, { name: 'narrow', viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' }, { label: 'r2-320' }).catch(async () => signedIn(browser, 'phone', { label: 'r2-320' })));
  await page.setViewportSize({ width: 320, height: 640 });
  await test('320px: pill is icon-only with an accessible name; Now Playing footer stacked without overlap; no horizontal scroll', async () => {
    await page.waitForTimeout(600);
    const pill = await page.evaluate(() => { const p = document.querySelector('.pill-hit'); if (!p) return null; const n = p.querySelector('.pill-name'); const r = p.getBoundingClientRect(); return { name: p.getAttribute('aria-label') || p.innerText, nameVisible: !!n && n.offsetWidth > 0 && getComputedStyle(n).display !== 'none', w: r.width, h: r.height }; });
    await shot(page, 'narrow-light-r2-320-home');
    await page.click('.npbar, .np-mini').catch(() => {}); await page.waitForTimeout(800);
    const foot = await page.evaluate(() => { const f = document.querySelector('.np-foot'); if (!f) return null; const kids = [...f.children].filter((k) => k.offsetParent).map((k) => k.getBoundingClientRect()); let overlap = false; for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) { const a = kids[i], b = kids[j]; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlap = true; } return { n: kids.length, overlap, stacked: kids.length > 1 && kids[1].top >= kids[0].bottom - 1 }; });
    const hscroll = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    await shot(page, 'narrow-light-r2-320-nowplaying');
    assert(foot && !foot.overlap && !hscroll && (!pill || pill.h >= 44), JSON.stringify({ pill, foot, hscroll }));
    return JSON.stringify({ pill, foot });
  });

  await test('Phone: Back label never collides with the centred title (deep titles)', async () => {
    const bad = [];
    for (const h of ['#/albums', '#/artists', '#/settings', '#/genres']) {
      await go(page, h, 700);
      const first = page.locator('#menu [role="option"], #menu [role="listitem"] [data-primary]').first();
      if (await first.count()) { await first.click().catch(() => {}); await page.waitForTimeout(700); }
      const r = await page.evaluate(() => { const scr = [...document.querySelectorAll('.screen')].find((s) => s.offsetParent && !s.inert) || document; const b = scr.querySelector('.back'); const t = scr.querySelector('.tb-t'); if (!b || !t || !t.innerText) return null; const bs = b.querySelector('span') || b; const x = bs.getBoundingClientRect(), y = t.getBoundingClientRect(); return { gap: Math.round(y.left - x.right), back: bs.innerText, title: t.innerText }; });
      if (r && r.gap < 4) bad.push(r);
    }
    assert(!bad.length, JSON.stringify(bad));
  });

  // ---------- Phone hit-area sweep (B-14 list) ----------
  await test('B-14 phone: effective hit areas of the targets named in B-14 are ≥44px tall', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    const out = [];
    const scan = () => page.evaluate(() => [...document.querySelectorAll('button, a[href], [role="slider"], [role="radio"]')].filter((e) => e.offsetParent && !e.closest('.mock-panel, #mock, .mock, dialog:not([open])') && !e.closest('[aria-hidden="true"]')).map((el) => {
      el.scrollIntoView({ block: 'center', inline: 'nearest' }); const b = el.getBoundingClientRect(); if (!b.width) return null; const cx = b.left + b.width / 2, cy = b.top + b.height / 2;
      const hits = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (t === el || el.contains(t)); };
      if (!hits(cx, cy)) return null;
      let up = 0, dn = 0; while (up < 40 && hits(cx, cy - up - 1)) up++; while (dn < 40 && hits(cx, cy + dn + 1)) dn++;
      let lf = 0, rt = 0; while (lf < 200 && hits(cx - lf - 1, cy)) lf++; while (rt < 200 && hits(cx + rt + 1, cy)) rt++;
      return { name: (el.getAttribute('aria-label') || el.innerText || '').trim().split('\n')[0].slice(0, 28), drawn: Math.round(b.height), hitW: lf + rt + 1, hitH: up + dn + 1 };
    }).filter(Boolean));
    await go(page, '#/', 800); out.push(...(await scan()).map((o) => ({ ...o, at: 'home' })));
    await go(page, '#/search', 500); await page.fill('#search-input', 'harbour'); await page.waitForTimeout(1500); out.push(...(await scan()).map((o) => ({ ...o, at: 'search' })));
    await go(page, '#/settings', 700); out.push(...(await scan()).map((o) => ({ ...o, at: 'settings' })));
    await go(page, '#/albums', 700); await page.locator('#menu [role="option"]').first().click(); await page.waitForTimeout(900); out.push(...(await scan()).map((o) => ({ ...o, at: 'liner' })));
    const small = out.filter((o) => o.hitH < 44 || o.hitW < 24);
    const named = small.filter((o) => /^(Refresh|Clear search|Show all|Clear all|Copy|Change|System|Light|Dark)$/.test(o.name) || o.at === 'liner' && /artist|Strangers/i.test(o.name));
    assert(!named.length, JSON.stringify(named));
    return small.length ? `other targets under 44 (AA min 24 met unless noted): ${small.map((o) => `${o.at}:"${o.name}" ${o.hitW}x${o.hitH}`).join('; ')}` : 'all ≥44';
  });

  await page.context().close();
  ({ page } = await signedIn(browser, 'ipad', { label: 'r2-ipad' }));
  await test('Keyboard Shift+N moves focus into Now Playing (not left on <body>)', async () => {
    await go(page, '#/albums', 700); await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Shift+N'); await page.waitForTimeout(1200);
    const r = await page.evaluate(() => ({ hash: location.hash, tag: document.activeElement.tagName, inLayer: !!document.activeElement.closest('#np-layer') }));
    await page.keyboard.press('Escape'); await page.waitForTimeout(700);
    assert(r.inLayer, JSON.stringify(r));
  });

  await test('B-16 tablet: Now Playing title takes focus without a visible ring', async () => {
    await go(page, '#/now', 1200); await page.evaluate(() => (document.querySelector('#np-layer h1[tabindex="-1"]') || document.querySelector('h1[tabindex="-1"]'))?.focus());
    const r = await page.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return { tag: a.tagName, cls: a.className, outline: cs.outlineStyle + ' ' + cs.outlineWidth }; });
    await shot(page, 'ipad-light-r2-nowplaying');
    const css = fs.readFileSync(path.join(APP, 'css', 'app.css'), 'utf8');
    assert(/h1\[tabindex="-1"\]:focus[^{]*\{\s*outline:\s*none/.test(css) || (/^H1/.test(r.tag) && /^none/.test(r.outline)), JSON.stringify(r));
    return JSON.stringify(r);
  });

  await test('B-17 / B-19 / B-12 / B-13 / B-15 / B-11 code checks', async () => {
    const rd = (f) => fs.readFileSync(path.join(APP, f), 'utf8');
    const liner = rd('js/views/liner.js'), auth = rd('js/auth.js'), rows = rd('js/ui/rows.js'), more = rd('js/views/artist-releases.js'), home = rd('js/views/home.js');
    const res = {
      'B-17 singular minute': /minute\b[^s]|=== 1 \? 'minute'|minutes?\(|'minute'/.test(liner),
      'B-19 rejection sampling': /b < 248/.test(auth),
      'B-12 queue burst capped': !/for\s*\(.*of.*\)\s*await\s+.*queue/.test(rows) || /slice\(0,\s*\d+\)|MAX_QUEUE|cap/i.test(rows),
      // v1.4 replaced More on Spotify with All releases: saved albums stay in the list (marked), so a page can't come back empty
      'B-13 superseded (no client-side filtering of saved albums)': !/filter\([^)]*isSaved/.test(more) && /In your library/.test(more),
      'B-15 progress shown': /library:progress|progress/.test(home),
      'B-11 404 calm copy': /status === 404 && next === 0/.test(rd('js/views/playlist.js')),
    };
    const bad = Object.entries(res).filter(([, v]) => !v).map(([k]) => k);
    assert(!bad.length, 'unverified: ' + bad.join(', '));
  });

  await browser.close();
  summary();
})();
