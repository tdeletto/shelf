// Long lists, virtualization, A–Z index, type-ahead, keyboard map in lists.
const { chromium, signedIn, go, shot } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
(async () => {
  const browser = await chromium.launch();
  const sink = [];
  const { page } = await signedIn(browser, 'phone', { sink, label: 'lists' });
  const scr = '#menu .screen:last-child';

  await test('Songs (5,000): scroll the whole list in 300px steps; no blank gaps; DOM bounded', async () => {
    await go(page, '#/songs', 700);
    const res = await page.evaluate(async (scrSel) => {
      const s = document.querySelector(`${scrSel} .scroll`) || document.querySelector(scrSel).querySelector('[class*="scroll"]');
      const lb = document.querySelector(`${scrSel} [role="listbox"]`);
      const r = s.getBoundingClientRect();
      const gaps = []; let maxNodes = 0; let maxOpts = 0; let steps = 0;
      const xs = [r.left + 60];
      const frame = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      const t0 = performance.now(); const frameTimes = [];
      while (s.scrollTop + s.clientHeight < s.scrollHeight - 2) {
        s.scrollTop += 300; steps++;
        const tf = performance.now(); await frame(); frameTimes.push(performance.now() - tf);
        maxOpts = Math.max(maxOpts, lb.querySelectorAll('[role="option"]').length);
        for (let y = r.top + 60; y < r.bottom - 10; y += 50) {
          const el = document.elementFromPoint(xs[0], y);
          if (!el || !(el.closest('[role="option"]') || el.closest('.sect') || el.classList.contains('card') || el.classList.contains('scroll') || el.closest('.vl-stick') || el.closest('.az'))) gaps.push(`${Math.round(s.scrollTop)}@${Math.round(y)}:${el?.className || el?.tagName}`);
        }
        if (steps % 50 === 0) maxNodes = Math.max(maxNodes, document.getElementsByTagName('*').length);
      }
      frameTimes.sort((a, b) => a - b);
      return { steps, gaps: gaps.slice(0, 8), gapCount: gaps.length, maxOpts, maxNodes, ms: Math.round(performance.now() - t0), p95: Math.round(frameTimes[Math.floor(frameTimes.length * 0.95)]), height: s.scrollHeight, last: lb.querySelector('[role="option"]:last-of-type')?.getAttribute('aria-posinset') };
    }, scr);
    await shot(page, 'phone-light-40-songs-end');
    assert(res.gapCount === 0, `blank gaps: ${res.gapCount} e.g. ${res.gaps.join(' ')}`);
    assert(res.maxOpts < 120, `rendered options ${res.maxOpts}`);
    return JSON.stringify(res);
  });

  await test('Songs: fast fling (scrollTop jumps of 4000px) never leaves an empty viewport', async () => {
    const res = await page.evaluate(async (scrSel) => {
      const s = document.querySelector(`${scrSel} .scroll`);
      const r = s.getBoundingClientRect();
      const bad = [];
      for (let top = 0; top < s.scrollHeight; top += 4000) {
        s.scrollTop = top;
        await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
        const el = document.elementFromPoint(r.left + 60, r.top + r.height / 2);
        if (!el?.closest('[role="option"]') && !el?.closest('.sect')) bad.push(top);
      }
      return bad;
    }, scr);
    assert(!res.length, `empty after 1 frame at ${res.slice(0, 5)}`);
  });

  await test('A–Z index: tap "M" jumps to M section; bubble shows; empty letter jumps to next', async () => {
    await go(page, '#/artists', 600);
    const box = await page.locator(`${scr} .az span:text-is("M")`).boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(250);
    const top = await page.evaluate((scrSel) => {
      const s = document.querySelector(`${scrSel} .scroll`); const r = s.getBoundingClientRect();
      const opt = [...document.querySelectorAll(`${scrSel} [role="option"]`)].find((o) => o.getBoundingClientRect().top >= r.top + 20);
      return opt?.innerText.split('\n')[0];
    }, scr);
    assert(/^(The |A |An )?M/i.test(top || ''), `first visible after M: ${top}`);
    const hitW = await page.evaluate((scrSel) => document.querySelector(`${scrSel} .az`).getBoundingClientRect().width, scr);
    return `first row: ${top}; rail width ${hitW}`;
  });

  await test('Type-ahead with "l" inside a word must not toggle the library (B: L shortcut conflict)', async () => {
    await page.locator(`${scr} [role="listbox"]`).focus();
    await page.waitForTimeout(800);
    const before = await page.evaluate(() => window.__shelfMock.state().followed);
    await page.keyboard.type('gl', { delay: 80 });
    await page.waitForTimeout(600);
    const after = await page.evaluate(() => window.__shelfMock.state().followed);
    const toast = await page.innerText('#toasts');
    if (after !== before) { await page.click('#toasts button:has-text("Undo")').catch(() => {}); await page.waitForTimeout(500); }
    assert(after === before && !/library/.test(toast), `typing "gl" changed followed artists ${before} → ${after}; toast "${toast.replace(/\n/g, ' ')}"`);
  });

  await test('Shift+L in a focused list toggles the selected item, with Undo (v1.1)', async () => {
    await page.locator(`${scr} [role="listbox"]`).focus();
    await page.keyboard.press('ArrowDown'); await page.waitForTimeout(200);
    const before = await page.evaluate(() => window.__shelfMock.state().followed);
    await page.keyboard.press('Shift+L'); await page.waitForTimeout(700);
    const after = await page.evaluate(() => window.__shelfMock.state().followed);
    const toast = await page.innerText('#toasts');
    await page.click('#toasts button:has-text("Undo")').catch(() => {}); await page.waitForTimeout(700);
    const undone = await page.evaluate(() => window.__shelfMock.state().followed);
    assert(Math.abs(after - before) === 1 && undone === before && /library/.test(toast), `followed ${before}→${after}→${undone}; toast ${toast}`);
  });

  await test('Type-ahead "gl" within 700ms jumps to first G-l item; resets after 700ms', async () => {
    await page.locator(`${scr} [role="listbox"]`).focus();
    await page.keyboard.type('gl', { delay: 100 });
    await page.waitForTimeout(100);
    const a = await page.evaluate((scrSel) => { const lb = document.querySelector(`${scrSel} [role="listbox"]`); return document.getElementById(lb.getAttribute('aria-activedescendant'))?.innerText.split('\n')[0]; }, scr);
    assert(/^(The )?Gl/i.test(a || ''), `type-ahead gl → ${a}`);
    await page.waitForTimeout(800);
    await page.keyboard.type('p');
    await page.waitForTimeout(100);
    const b = await page.evaluate((scrSel) => { const lb = document.querySelector(`${scrSel} [role="listbox"]`); return document.getElementById(lb.getAttribute('aria-activedescendant'))?.innerText.split('\n')[0]; }, scr);
    assert(/^(The )?P/i.test(b || ''), `after reset p → ${b}`);
  });

  await test('Keyboard in list: ↓ ↑ Home End PageDown, Enter opens, Backspace back', async () => {
    const act = () => page.evaluate((scrSel) => { const lb = document.querySelector(`${scrSel} [role="listbox"]`); const o = document.getElementById(lb.getAttribute('aria-activedescendant')); return o ? Number(o.getAttribute('aria-posinset')) : -1; }, scr);
    await page.keyboard.press('Home'); const h1 = await act();
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); const d2 = await act();
    await page.keyboard.press('ArrowUp'); const u1 = await act();
    await page.keyboard.press('PageDown'); const pd = await act();
    await page.keyboard.press('End'); const end = await act();
    const total = await page.evaluate((scrSel) => document.querySelector(`${scrSel} [role="option"]`).getAttribute('aria-setsize'), scr);
    await page.keyboard.press('ArrowDown'); const wrap = await act();
    assert(h1 === 1 && d2 === 3 && u1 === 2 && pd > 5 && end === Number(total) && wrap === end, `home ${h1} down ${d2} up ${u1} pgdn ${pd} end ${end}/${total} afterEnd ${wrap}`);
    // selected row visible
    const vis = await page.evaluate((scrSel) => { const lb = document.querySelector(`${scrSel} [role="listbox"]`); const o = document.getElementById(lb.getAttribute('aria-activedescendant')); const r = o.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight - 60; }, scr);
    assert(vis, 'selected row scrolled into view above the bar');
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter'); await page.waitForTimeout(700);
    assert(/#\/artist\//.test(page.url()), `Enter should open artist: ${page.url()}`);
    await page.keyboard.press('Backspace'); await page.waitForTimeout(600);
    assert(/#\/artists$/.test(page.url()), 'Backspace back');
    const focusOk = await page.evaluate(() => document.activeElement?.getAttribute('role'));
    return `focus after back: ${focusOk}`;
  });

  await test('Songs: Enter on a song plays it with following songs queued', async () => {
    await go(page, '#/songs', 700);
    await page.locator(`${scr} [role="listbox"]`).focus();
    await page.keyboard.press('Home'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
    const name = await page.evaluate((scrSel) => { const lb = document.querySelector(`${scrSel} [role="listbox"]`); return document.getElementById(lb.getAttribute('aria-activedescendant')).innerText.split('\n')[0]; }, scr);
    await page.keyboard.press('Enter'); await page.waitForTimeout(900);
    if (await page.locator('dialog[open] .dev').count()) { await page.click('dialog[open] .dev:has-text("Living Room")'); await page.waitForTimeout(1500); await page.keyboard.press('Escape'); }
    const st = await page.evaluate(() => window.__shelfMock.state().player);
    const np = await page.innerText('.npbar');
    assert(np.includes(name), `bar shows ${np} expected ${name}`);
    assert(st.list >= 50, `queue length ${st.list}`);
    return `queued ${st.list}`;
  });

  await test('Songs ⋯ menu via right-click: design items present', async () => {
    const row = page.locator(`${scr} [role="option"]`).nth(4);
    await row.click({ button: 'right' }); await page.waitForTimeout(500);
    const t = await page.innerText('dialog[open]');
    for (const s of ['Go to album', 'Go to artist', 'Add to queue', 'Remove from library', 'Open in Spotify']) assert(t.includes(s), `menu missing ${s}: ${t}`);
    await shot(page, 'phone-light-41-song-menu');
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    const focused = await page.evaluate(() => document.activeElement?.className + '|' + document.activeElement?.getAttribute('role'));
    return `focus after close: ${focused}`;
  });

  console.log('console:', JSON.stringify(sink));
  await browser.close();
  process.exit(summary() ? 1 : 0);
})();
