// Round 3: verify the v1.2 rulings for R2-1..R2-6 against DESIGN.md v1.2.
const { chromium, signedIn, go, shot } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const P = (page) => page.evaluate(() => window.__shelfMock.state().player);
const logSince = (page, n0, re) => page.evaluate(([n0, src]) => window.__shelfMock.log.slice(n0).filter((l) => new RegExp(src).test(l[1])).map((l) => l.join(' ')), [n0, re.source]);
const logLen = (page) => page.evaluate(() => window.__shelfMock.log.length);
const active = (page) => page.evaluate(() => { const a = document.activeElement; return { tag: a.tagName, cls: String(a.className), name: (a.getAttribute('aria-label') || a.innerText || '').trim().split('\n')[0].slice(0, 40), inLayer: !!a.closest('#np-layer'), inDlg: !!a.closest('dialog'), inPane: !!a.closest('#pane') }; });

async function startPlayback(page) {
  await go(page, '#/albums', 700);
  await page.locator('#menu [role="option"]').nth(1).click(); await page.waitForTimeout(900);
  await page.locator('button:text-is("Play"):visible').first().click(); await page.waitForTimeout(900);
  if (await page.locator('dialog[open] .dev').count()) { await page.locator('dialog[open] .dev').first().click(); await page.waitForTimeout(1500); }
  if (await page.locator('dialog[open]:not(.closing)').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(500); }
}

(async () => {
  const browser = await chromium.launch();
  let { page } = await signedIn(browser, 'desktop', { label: 'r3' });

  // ---------------- R2-1 Keyboard shortcuts switch ----------------
  await test('R2-1 switch: role=switch, name "Keyboard shortcuts", default On, helper text as description, ≥44px', async () => {
    await go(page, '#/settings', 700);
    const sw = page.getByRole('switch', { name: 'Keyboard shortcuts', exact: true });
    const n = await sw.count();
    const info = await page.evaluate(() => { const s = document.querySelector('[role="switch"]'); if (!s) return null; const d = document.getElementById(s.getAttribute('aria-describedby') || ''); const r = s.getBoundingClientRect(); return { checked: s.getAttribute('aria-checked'), desc: d?.textContent, h: Math.round(r.height), label: s.getAttribute('aria-label'), labelledby: s.getAttribute('aria-labelledby') }; });
    const snap = await page.locator('[role="switch"]').ariaSnapshot().catch((e) => 'ERR ' + e.message);
    await shot(page, 'desktop-light-r3-settings-switch');
    assert(info && info.checked === 'true' && /Single-key shortcuts like Shift\+S and \//.test(info.desc || '') && info.h >= 44 && n === 1,
      JSON.stringify({ n, info, snap }));
    return snap.replace(/\n/g, ' ');
  });

  await test('R2-1 switch contrast: off-state track/thumb ≥3:1 against the card (WCAG 1.4.11), light and dark', async () => {
    const out = {};
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: scheme }); await page.waitForTimeout(300);
      for (const st of ['true', 'false']) {
        if (await page.getAttribute('[role="switch"]', 'aria-checked') !== st) { await page.click('[role="switch"]'); await page.waitForTimeout(500); }
        out[`${scheme}-${st === 'true' ? 'on' : 'off'}`] = await page.evaluate(() => {
          const rgba = (c) => { const m = c.match(/[\d.]+/g).map(Number); return [m[0], m[1], m[2], m.length > 3 ? m[3] : 1]; };
          const over = (fg, bg) => { const f = rgba(fg), g = rgba(bg); return `rgb(${[0, 1, 2].map((i) => Math.round(f[i] * f[3] + g[i] * (1 - f[3]))).join(',')})`; };
          const lum = (c) => { const m = rgba(c); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
          const cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return +((x + 0.05) / (y + 0.05)).toFixed(2); };
          const sw = document.querySelector('[role="switch"] .switch');
          const card = getComputedStyle(sw.closest('.card')).backgroundColor;
          const track = over(getComputedStyle(sw).backgroundColor, card); const thumb = getComputedStyle(sw, '::after').backgroundColor;
          return { track, thumb, card, trackVsCard: cr(track, card), thumbVsTrack: cr(thumb, track) };
        });
      }
    }
    if (await page.getAttribute('[role="switch"]', 'aria-checked') !== 'true') await page.click('[role="switch"]');
    await page.emulateMedia({ colorScheme: 'light' });
    const fails = Object.entries(out).filter(([, v]) => Math.max(v.trackVsCard, v.thumbVsTrack) < 3).map(([k, v]) => `${k}: track/card ${v.trackVsCard}, thumb/track ${v.thumbVsTrack}`);
    assert(!fails.length, fails.join('; '));
    return Object.entries(out).map(([k, v]) => `${k} ${Math.max(v.trackVsCard, v.thumbVsTrack)}`).join(', ');
  });

  await test('R2-1 switch toggles with Space and Enter from the keyboard and persists across reload', async () => {
    await page.locator('[role="switch"]').focus();
    await page.keyboard.press('Space'); await page.waitForTimeout(200);
    const a = await page.getAttribute('[role="switch"]', 'aria-checked');
    await page.keyboard.press('Enter'); await page.waitForTimeout(200);
    const b = await page.getAttribute('[role="switch"]', 'aria-checked');
    await page.keyboard.press('Space'); await page.waitForTimeout(200);
    await page.reload(); await page.waitForTimeout(2500); await go(page, '#/settings', 700);
    const c = await page.getAttribute('[role="switch"]', 'aria-checked');
    assert(a === 'false' && b === 'true' && c === 'false', `${a} ${b} reload:${c}`);
  });

  await test('R2-1 Off: Shift+S/R/L/N/Q/O/A, / and ? do nothing outside fields', async () => {
    await page.evaluate(() => document.activeElement.blur());
    const u0 = page.url(); const n0 = await logLen(page);
    for (const k of ['Shift+S', 'Shift+R', 'Shift+L', 'Shift+N', 'Shift+Q', 'Shift+O', '/', '?']) { await page.keyboard.press(k); await page.waitForTimeout(250); }
    await go(page, '#/albums', 600); await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Shift+A'); await page.waitForTimeout(400);
    const dlg = await page.evaluate(() => [...document.querySelectorAll('dialog[open]:not(.closing)')].map((d) => d.innerText.split('\n')[0]));
    const sent = await logSince(page, n0, /shuffle|repeat|library|following|tracks\?ids|albums\?ids|\/me\/player\/devices/);
    assert(!sent.length && !dlg.length, JSON.stringify({ sent, dlg }));
    // Shift+N / Shift+Q: detect real effects (route change, Up next screen, focus move), not heading text
    await go(page, '#/settings', 600); await page.evaluate(() => document.activeElement.blur());
    const before = { url: page.url(), queue: await page.evaluate(() => !!document.querySelector('#pane h1.l-title, #np-layer h1') && /Up next/.test([...document.querySelectorAll('#pane h1, #np-layer h1')].map((h) => h.textContent).join('|'))) };
    for (const k of ['Shift+N', 'Shift+Q']) { await page.keyboard.press(k); await page.waitForTimeout(500); }
    const after = { url: page.url(), queue: await page.evaluate(() => /Up next/.test([...document.querySelectorAll('#pane h1, #np-layer h1')].map((h) => h.textContent).join('|'))), focus: await page.evaluate(() => document.activeElement.tagName) };
    assert(after.url === before.url && after.queue === before.queue && after.focus === 'BODY', JSON.stringify({ before, after }));
  });

  await test('R2-1 Off: Space with nothing focused no longer toggles playback (spec §4.2)', async () => {
    await page.evaluate(() => document.activeElement.blur());
    const n0 = await logLen(page);
    await page.keyboard.press(' '); await page.waitForTimeout(600);
    const sent = await logSince(page, n0, /\/me\/player\/(play|pause)/);
    if (sent.length) { await page.keyboard.press(' ').catch(() => {}); }
    assert(!sent.length, `Space sent ${sent.join(', ')}`);
  });

  await test('R2-1 Off: Shift+L on a focused list row does not change the library', async () => {
    await go(page, '#/artists', 700);
    await page.locator('#menu [role="listbox"]').focus(); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(200);
    const f0 = await page.evaluate(() => window.__shelfMock.state().followed);
    await page.keyboard.press('Shift+L'); await page.waitForTimeout(700);
    const f1 = await page.evaluate(() => window.__shelfMock.state().followed);
    const t = await page.innerText('#toasts').catch(() => '');
    if (f1 !== f0) await page.click('#toasts button:has-text("Undo")').catch(() => {});
    assert(f1 === f0, `followed ${f0}→${f1}; toast "${t}"`);
  });

  await test('R2-1 Off: type-to-jump, arrows, Enter, Backspace, Ctrl+arrows still work', async () => {
    await go(page, '#/albums', 700);
    await page.locator('#menu [role="listbox"]').focus();
    await page.keyboard.type('ci'); await page.waitForTimeout(300);
    const jumped = await page.evaluate(() => { const lb = document.activeElement; return document.getElementById(lb.getAttribute('aria-activedescendant'))?.innerText.split('\n')[0]; });
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await page.waitForTimeout(700);
    const opened = /#\/album\//.test(page.url()) || await page.evaluate(() => /Play/.test(document.getElementById('pane').innerText));
    const n0 = await logLen(page);
    await page.keyboard.press('Control+ArrowRight'); await page.waitForTimeout(600);
    const next = await logSince(page, n0, /\/me\/player\/next/);
    assert(/^Ci/i.test(jumped || '') && opened && next.length, JSON.stringify({ jumped, opened, next }));
  });

  await test('R2-1 On again: Shift+S works', async () => {
    await go(page, '#/settings', 600);
    await page.click('[role="switch"]'); await page.waitForTimeout(200);
    const on = await page.getAttribute('[role="switch"]', 'aria-checked');
    await page.evaluate(() => document.activeElement.blur());
    const n0 = await logLen(page);
    await page.keyboard.press('Shift+S'); await page.waitForTimeout(600);
    const sent = await logSince(page, n0, /shuffle/);
    assert(on === 'true' && sent.length, JSON.stringify({ on, sent }));
  });

  // ---------------- R2-2 Now Playing focus (desktop pane) ----------------
  await startPlayback(page);
  await test('Space ruling (On): Space with focus on no control toggles playback', async () => {
    await go(page, '#/', 600); await page.evaluate(() => document.activeElement.blur());
    const p0 = (await P(page)).playing; const n0 = await logLen(page);
    await page.keyboard.press(' '); await page.waitForTimeout(700);
    const p1 = (await P(page)).playing; const sent = await logSince(page, n0, /\/me\/player\/(play|pause)/);
    if (p1 !== p0) { await page.keyboard.press(' '); await page.waitForTimeout(700); }
    // Verified by player state: on "This browser" the toggle goes through the Web Playback SDK, elsewhere via the Web API.
    const dev = (await P(page)).device?.name;
    assert(p1 !== p0, `Space with shortcuts On did nothing: playing ${p0}→${p1}, device ${dev}, requests ${sent.join(', ') || 'none (SDK path)'}`);
    return `device ${dev}: ${sent.length ? 'Web API ' + sent.join(', ') : 'SDK toggle'}`;
  });

  await test('Space ruling (On): Space on a focused button activates that button only; in a text field it types', async () => {
    await go(page, '#/settings', 600);
    const n0 = await logLen(page);
    await page.locator('.sort-btn, button:text-is("Clear cached library"), [role="switch"]').first().focus().catch(() => {});
    const sw = page.locator('[role="switch"]'); await sw.focus();
    const c0 = await sw.getAttribute('aria-checked');
    await page.keyboard.press(' '); await page.waitForTimeout(400);
    const c1 = await sw.getAttribute('aria-checked');
    await page.keyboard.press(' '); await page.waitForTimeout(400);
    const play = await logSince(page, n0, /\/me\/player\/(play|pause)/);
    await go(page, '#/search', 500); await page.locator('#search-input').focus(); await page.keyboard.type('a b'); await page.waitForTimeout(300);
    const v = await page.inputValue('#search-input');
    const play2 = await logSince(page, n0, /\/me\/player\/(play|pause)/);
    await page.fill('#search-input', '');
    assert(c0 !== c1 && !play.length && v === 'a b' && !play2.length, JSON.stringify({ c0, c1, play, v, play2 }));
  });

  await test('R2-2 desktop: Shift+N focuses play/pause; hidden "Now Playing" heading; Esc/back returns focus to opener', async () => {
    await go(page, '#/albums', 600);
    await page.locator('#menu [role="listbox"]').focus(); await page.waitForTimeout(150);
    const opener = await active(page);
    await page.keyboard.press('Shift+N'); await page.waitForTimeout(1200);
    const a = await active(page);
    const head = await page.evaluate(() => [...document.querySelectorAll('#pane h1, #pane h2')].map((h) => h.textContent.trim()).filter((t) => /now playing/i.test(t)));
    await page.keyboard.press('Escape'); await page.waitForTimeout(700);
    const back = await active(page);
    assert(/^(Pause|Play)$/.test(a.name) && a.inPane && head.length, JSON.stringify({ opener, a, head }));
    assert(back.tag === opener.tag && back.cls === opener.cls, `focus after close: ${JSON.stringify(back)} (opener ${JSON.stringify(opener)})`);
  });

  // ---------------- R2-4 popover ----------------
  await test('R2-4 popover: Tab past last device closes it; focus lands on a real element (not body)', async () => {
    await go(page, '#/', 600);
    await page.locator('.pill-hit:visible').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(700);
    let n = 0; for (; n < 15; n++) { await page.keyboard.press('Tab'); await page.waitForTimeout(60); if (await page.evaluate(() => !document.activeElement.closest('dialog'))) break; }
    await page.waitForTimeout(400);
    const open = await page.evaluate(() => !!document.querySelector('dialog[open]:not(.closing)'));
    const a = await active(page);
    assert(!open && a.tag !== 'BODY', JSON.stringify({ n, open, a }));
    return `focus on ${a.tag} "${a.name}"`;
  });

  await test('R2-4 popover: Shift+Tab before the first control closes it; focus stays where moved', async () => {
    await page.locator('.pill-hit:visible').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(700);
    let n = 0; for (; n < 15; n++) { await page.keyboard.press('Shift+Tab'); await page.waitForTimeout(60); if (await page.evaluate(() => !document.activeElement.closest('dialog'))) break; }
    await page.waitForTimeout(400);
    const open = await page.evaluate(() => !!document.querySelector('dialog[open]:not(.closing)'));
    const a = await active(page);
    assert(!open && a.tag !== 'BODY', JSON.stringify({ n, open, a }));
    return `focus on ${a.tag} "${a.name}"`;
  });

  await test('R2-4 popover: a re-render inside (Refresh devices) does not close it', async () => {
    await page.locator('.pill-hit:visible').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(700);
    await page.locator('dialog[open] button[aria-label="Refresh devices"]').focus();
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
    const open = await page.evaluate(() => !!document.querySelector('dialog[open]:not(.closing)'));
    const a = await active(page);
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    assert(open && a.inDlg, JSON.stringify({ open, a }));
  });

  // ---------------- R2-5 decade headers ----------------
  await test('R2-5 decade headers render "2020s" (menu headers and sticky header)', async () => {
    await go(page, '#/albums', 700); await page.click('.sort-btn'); await page.waitForTimeout(500);
    await page.click('dialog[open] [role="radio"]:has-text("Year")'); await page.waitForTimeout(900);
    const heads = await page.evaluate(() => [...document.querySelectorAll('#menu .sect')].filter((e) => e.offsetParent).map((e) => e.innerText.trim()).filter((t) => /^\d{4}s$/i.test(t)));
    await page.evaluate(() => document.querySelector('#menu .screen:last-child .scroll, #menu .screen:last-child')?.scrollBy(0, 1500)); await page.waitForTimeout(400);
    const heads2 = await page.evaluate(() => [...document.querySelectorAll('#menu .sect')].filter((e) => e.offsetParent).map((e) => e.innerText.trim()).filter((t) => /^\d{4}s$/i.test(t)));
    await shot(page, 'desktop-light-r3-albums-year');
    await page.evaluate(() => localStorage.removeItem('shelf.albumSort'));
    const all = [...heads, ...heads2];
    assert(all.length && all.every((t) => /^\d{4}s$/.test(t)), JSON.stringify(all));
    // letters still uppercase for Title sort
    return [...new Set(all)].join(',');
  });

  // ---------------- R2-6 Add toggle ----------------
  await test('R2-6 Add toggle: name constant across a toggle; aria-pressed flips; Undo flips back', async () => {
    await go(page, '#/search', 400); await page.fill('#search-input', 'harbour'); await page.waitForTimeout(1500);
    const l0 = await page.locator('button.iconbtn.add[aria-pressed="false"]').first().getAttribute('aria-label');
    const b = page.locator(`button.iconbtn.add[aria-label="${l0}"]`).first();
    await b.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(700);
    const s1 = { l: await b.getAttribute('aria-label'), p: await b.getAttribute('aria-pressed'), focused: await page.evaluate((l) => document.activeElement.getAttribute('aria-label') === l, l0) };
    await b.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(700);
    const s2 = { l: await b.getAttribute('aria-label'), p: await b.getAttribute('aria-pressed') };
    assert(/^Add .+ to library$/.test(l0) && s1.l === l0 && s1.p === 'true' && s1.focused && s2.l === l0 && s2.p === 'false', JSON.stringify({ l0, s1, s2 }));
  });

  await page.context().close();

  // ---------------- R2-2 phone ----------------
  ({ page } = await signedIn(browser, 'phone', { label: 'r3-phone' }));
  await startPlayback(page);
  await test('R2-2 phone: Shift+N focuses play/pause in the layer; close returns focus to opener', async () => {
    await go(page, '#/albums', 600);
    await page.locator('#menu [role="listbox"]').focus(); await page.waitForTimeout(150);
    const opener = await active(page);
    await page.keyboard.press('Shift+N'); await page.waitForTimeout(1200);
    const a = await active(page);
    const head = await page.evaluate(() => [...document.querySelectorAll('#np-layer h1, #np-layer h2')].map((h) => h.textContent.trim()).filter((t) => /now playing/i.test(t)));
    await page.keyboard.press('Escape'); await page.waitForTimeout(900);
    const back = await active(page);
    globalThis.r3phone = { opener, back };
    assert(a.inLayer && /^(Pause|Play)$/.test(a.name) && head.length, JSON.stringify({ a, head }));
  });

  await test('R2-2 phone: closing Now Playing (Esc) returns focus to the opener', async () => {
    const { opener, back } = globalThis.r3phone;
    assert(back.tag === opener.tag && back.cls === opener.cls, `after close ${JSON.stringify(back)} vs opener ${JSON.stringify(opener)}`);
  });

  await test('R2-2 phone: opening by tapping the bar still moves focus into the layer', async () => {
    await page.click('.npbar'); await page.waitForTimeout(1200);
    const a = await active(page);
    await page.locator('#np-layer button[aria-label^="Close"], #np-layer button[aria-label*="Close"]').first().click().catch(() => page.keyboard.press('Escape'));
    await page.waitForTimeout(800);
    assert(a.inLayer, JSON.stringify(a));
    return `${a.tag} "${a.name}"`;
  });

  // ---------------- R2-3 genre removal focus ----------------
  await test('R2-3 genre removal: next row → previous row (last) → "+ Add genre" (empty); Undo focuses restored row', async () => {
    await go(page, '#/genres', 600);
    await page.click('button:text-is("Edit")'); await page.waitForTimeout(400);
    const names = () => page.$$eval('.edit-row .t', (e) => e.map((x) => x.innerText));
    const all = await names();
    const res = {};
    // middle
    await page.locator('.edit-row').nth(1).locator('button.rm').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
    res.middle = await active(page); res.expectMiddle = `Remove ${all[2]}`;
    // undo via toast button by keyboard-agnostic click
    await page.click('#toasts button:has-text("Undo")'); await page.waitForTimeout(500);
    res.undo = await active(page); res.afterUndo = await names();
    // last
    const n = (await names()).length;
    await page.locator('.edit-row').nth(n - 1).locator('button.rm').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
    res.last = await active(page); res.expectLast = `Remove ${all[n - 2]}`;
    // remove all remaining by keyboard
    for (let i = 0; i < 40; i++) { const c = await page.locator('.edit-row button.rm').count(); if (!c) break; await page.locator('.edit-row button.rm').first().focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(150); }
    res.empty = await active(page);
    await shot(page, 'phone-light-r3-genres-empty-edit');
    // restore seed
    await page.evaluate(() => { localStorage.removeItem('shelf.genres'); });
    const ok = res.middle.name === res.expectMiddle && JSON.stringify(res.afterUndo) === JSON.stringify(all) && res.undo.name === `Remove ${all[1]}` && res.last.name === res.expectLast && /add genre/i.test(res.empty.name);
    assert(ok, JSON.stringify(res));
  });

  await browser.close();
  summary();
})();
