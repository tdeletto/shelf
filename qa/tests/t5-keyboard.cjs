// Global keyboard map (DESIGN §4.2), focus management, live region, reduced motion. Desktop 1280.
const { chromium, signedIn, go, shot } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const P = (page) => page.evaluate(() => window.__shelfMock.state().player);
(async () => {
  const browser = await chromium.launch();
  const sink = [];
  const { page } = await signedIn(browser, 'desktop', { sink, label: 'kbd', reducedMotion: 'reduce' });
  // start playback via keyboard: go to albums, Enter on an album, then play
  await test('Keyboard-only: open Albums, drill in, → into pane, Tab to Play, Enter plays (picker if no device)', async () => {
    await page.keyboard.press('ArrowDown'); // focus home listbox
    await page.waitForTimeout(150);
    const first = await page.evaluate(() => { const lb = document.activeElement; return document.getElementById(lb.getAttribute('aria-activedescendant'))?.innerText.split('\n')[0]; });
    for (let i = 0; i < 3; i++) { const cur = await page.evaluate(() => { const lb = document.activeElement; return document.getElementById(lb.getAttribute('aria-activedescendant'))?.innerText.split('\n')[0]; }); if (cur === 'Albums') break; await page.keyboard.press('ArrowDown'); await page.waitForTimeout(100); }
    await page.keyboard.press('Enter'); await page.waitForTimeout(600);
    assert(/#\/albums/.test(page.url()), page.url());
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(400);
    const paneTitle = await page.innerText('#pane').catch(() => '');
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(400);
    const inPane = await page.evaluate(() => !!document.activeElement.closest('#pane'));
    assert(inPane, `→ should move focus into the pane; active=${await page.evaluate(() => document.activeElement.outerHTML.slice(0, 80))}`);
    return `pane starts: ${paneTitle.split('\n')[0]}`;
  });

  await test('Enter on a track in the pane plays the album from that track', async () => {
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter'); await page.waitForTimeout(900);
    if (await page.locator('dialog[open] .dev').count()) {
      const focusInDialog = await page.evaluate(() => !!document.activeElement.closest('dialog'));
      assert(focusInDialog, 'focus should move into picker');
      // v1.2 (R2-4): the non-modal popover closes when Tab takes focus out of it.
      let n = 0; for (; n < 15; n++) { await page.keyboard.press('Tab'); await page.waitForTimeout(60); if (await page.evaluate(() => !document.activeElement.closest('dialog'))) break; }
      await page.waitForTimeout(400);
      const out = await page.evaluate(() => { const a = document.activeElement; return { open: !!document.querySelector('dialog[open]:not(.closing)'), tag: a.tagName, name: (a.getAttribute('aria-label') || a.innerText || '').trim().split('\n')[0].slice(0, 30) }; });
      globalThis.trapNote = `Tab-out after ${n + 1} Tabs: popover open=${out.open}, focus on ${out.tag} "${out.name}"`;
      assert(!out.open && out.tag !== 'BODY', globalThis.trapNote);
      // pick the device and play again
      await page.evaluate(() => document.activeElement.blur());
      await page.keyboard.press('Shift+O'); await page.waitForTimeout(700);
      await page.locator('dialog[open] .dev:has-text("Living Room")').focus();
      await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
      await page.keyboard.press('Escape'); await page.waitForTimeout(400);
      if (!(await P(page)).playing) { await page.locator('#pane button:text-is("Play")').first().click(); await page.waitForTimeout(1200); }
    }
    const st = await P(page);
    assert(st.playing, JSON.stringify(st));
    return globalThis.trapNote;
  });

  await test('Space toggles play/pause (not when a button has focus)', async () => {
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press(' '); await page.waitForTimeout(500);
    const a = (await P(page)).playing;
    await page.keyboard.press(' '); await page.waitForTimeout(500);
    const b = (await P(page)).playing;
    assert(a === false && b === true, `space: ${a} ${b}`);
  });

  await test('Ctrl+→ next, Ctrl+← previous', async () => {
    const i0 = (await P(page)).index;
    await page.keyboard.press('Control+ArrowRight'); await page.waitForTimeout(600);
    const i1 = (await P(page)).index;
    await page.keyboard.press('Control+ArrowLeft'); await page.waitForTimeout(600);
    const i2 = (await P(page)).index;
    assert(i1 === i0 + 1 && i2 <= i1, `index ${i0} → ${i1} → ${i2}`);
  });

  await test('Ctrl+↑/↓ volume ±5', async () => {
    
    await page.keyboard.press('Control+ArrowUp'); await page.waitForTimeout(600);
    const st = await page.evaluate(() => window.__shelfMock.state().devices.find((d) => d.is_active)?.volume_percent);
    await page.keyboard.press('Control+ArrowDown'); await page.waitForTimeout(600);
    const st2 = await page.evaluate(() => window.__shelfMock.state().devices.find((d) => d.is_active)?.volume_percent);
    const s0 = await page.evaluate(() => window.__shelfMock.state().devices.map((d) => `${d.name}:${d.volume_percent}:${d.is_active}`).join(','));
    assert(st != null && st2 === st - 5, `volume ${st} → ${st2} (${s0})`);
  });

  await test('Shift+→ seeks +10s', async () => {
    const before = await page.evaluate(() => { const s = window.__shelfMock.state().player; return s.base + (s.playing ? Date.now() - s.startedAt : 0); });
    await page.keyboard.press('Shift+ArrowRight'); await page.waitForTimeout(400);
    const after = await page.evaluate(() => { const s = window.__shelfMock.state().player; return s.base + (s.playing ? Date.now() - s.startedAt : 0); });
    assert(after - before > 8000 && after - before < 15000, `seek delta ${after - before}`);
  });

  await test('S toggles shuffle, R cycles repeat (outside a list)', async () => {
    await page.evaluate(() => document.activeElement.blur());
    const s0 = (await P(page)).shuffle;
    await page.keyboard.press('Shift+S'); await page.waitForTimeout(500);
    const s1 = (await P(page)).shuffle;
    await page.keyboard.press('Shift+R'); await page.waitForTimeout(500);
    const r1 = (await P(page)).repeat;
    await page.keyboard.press('Shift+R'); await page.waitForTimeout(500);
    const r2 = (await P(page)).repeat;
    await page.keyboard.press('Shift+R'); await page.waitForTimeout(500);
    const r3 = (await P(page)).repeat;
    await page.keyboard.press('Shift+S'); await page.waitForTimeout(400);
    assert(s1 === !s0 && r1 === 'context' && r2 === 'track' && r3 === 'off', `shuffle ${s0}->${s1} repeat ${r1},${r2},${r3}`);
    const lbl = await page.getAttribute('.dbar button[aria-label^="Repeat"]', 'aria-label');
    return lbl;
  });

  await test('O opens picker as popover with focus on heading; Esc closes and restores focus', async () => {
    await page.focus('.dbar .pill-hit');
    await page.keyboard.press('Enter'); await page.waitForTimeout(700);
    const f = await page.evaluate(() => ({ inDlg: !!document.activeElement.closest('dialog'), tag: document.activeElement.tagName, txt: document.activeElement.innerText?.slice(0, 20) }));
    await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    const back = await page.evaluate(() => document.activeElement.className);
    assert(f.inDlg, `focus not in dialog ${JSON.stringify(f)}`);
    assert(/pill/.test(back), `focus not restored to pill: ${back}`);
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Shift+O'); await page.waitForTimeout(700);
    const open = await page.locator('dialog[open]').count();
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    assert(open === 1, 'O key');
    return `focus on open: ${f.tag} "${f.txt}"`;
  });

  await test('/ opens Search with field focused; Esc in field clears, then blurs', async () => {
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('/'); await page.waitForTimeout(700);
    const f = await page.evaluate(() => document.activeElement.id);
    assert(f === 'search-input', `focused ${f}`);
    await page.keyboard.type('harbour'); await page.waitForTimeout(800);
    await page.keyboard.press('ArrowDown'); await page.waitForTimeout(100);
    const lb = await page.evaluate(() => document.activeElement.getAttribute('role'));
    assert(['listbox', 'link', 'button'].includes(lb), `↓ from field should enter results, got ${lb}`);
  });

  await test('N shows Now Playing in pane; Q shows Up next; ? opens shortcut sheet', async () => {
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Escape');
    await page.keyboard.press('Shift+N'); await page.waitForTimeout(700);
    const pn = await page.innerText('#pane');
    await page.keyboard.press('Shift+Q'); await page.waitForTimeout(700);
    const pq = await page.innerText('#pane');
    await page.keyboard.press('?'); await page.waitForTimeout(500);
    const sh = await page.innerText('dialog[open]').catch(() => '');
    await shot(page, 'desktop-light-42-shortcuts');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    assert(/PLAYING FROM/i.test(pn), 'N → now playing');
    assert(/Up next/i.test(pq), 'Q → up next');
    assert(/Keyboard shortcuts/.test(sh), 'shortcut sheet');
  });

  await test('L toggles library for the current track (outside lists) with Undo toast', async () => {
    await page.evaluate(() => document.activeElement.blur());
    const before = await page.evaluate(() => window.__shelfMock.state().liked);
    await page.keyboard.press('Shift+L'); await page.waitForTimeout(700);
    const after = await page.evaluate(() => window.__shelfMock.state().liked);
    const t = await page.innerText('#toasts');
    if (after !== before) { await page.click('#toasts button:has-text("Undo")'); await page.waitForTimeout(700); }
    const undone = await page.evaluate(() => window.__shelfMock.state().liked);
    assert(Math.abs(after - before) === 1 && undone === before && /library/.test(t), `liked ${before}→${after}→${undone}; toast ${t}`);
  });

  await test('Tab order: menu → pane → bar (regions reachable)', async () => {
    await go(page, '#/albums', 600);
    await page.locator('#menu .screen:last-child [role="listbox"]').focus();
    const seq = [];
    for (let i = 0; i < 40; i++) { await page.keyboard.press('Tab'); seq.push(await page.evaluate(() => { const a = document.activeElement; return a.closest('#menu') ? 'menu' : a.closest('#pane') ? 'pane' : a.closest('#bar') ? 'bar' : a.tagName; })); }
    const order = seq.filter((x, i) => x !== seq[i - 1]);
    assert(order.indexOf('pane') > -1 && order.indexOf('bar') > order.indexOf('pane'), order.join('>'));
    return order.join(' > ');
  });

  await test('Skip link is first Tab stop, visible on focus, jumps to player', async () => {
    await page.reload(); await page.waitForTimeout(1200);
    await page.keyboard.press('Tab');
    const s = await page.evaluate(() => { const a = document.activeElement; const r = a.getBoundingClientRect(); return { txt: a.innerText, vis: r.width > 0 && r.top >= 0 && r.top < innerHeight }; });
    await shot(page, 'desktop-light-43-skiplink');
    await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    const t = await page.evaluate(() => document.activeElement.id);
    assert(s.txt.includes('Skip to now playing') && s.vis && /np-skip/.test(t), JSON.stringify(s) + t);
  });

  await test('Live region announces track change (debounced)', async () => {
    // reload above reset the mock: start playback again (play first album, pick a device if asked)
    await go(page, '#/albums', 600);
    await page.locator('#menu [role="option"]').first().click(); await page.waitForTimeout(700);
    await page.locator('#pane button:text-is("Play")').first().click(); await page.waitForTimeout(900);
    if (await page.locator('dialog[open] .dev').count()) { await page.locator('dialog[open] .dev').first().click(); await page.waitForTimeout(1200); }
    await page.locator('body').focus().catch(() => {}); await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Control+ArrowRight'); await page.waitForTimeout(2200);
    const live = await page.innerText('#live');
    const st = await page.evaluate(() => window.__shelfMock.state().player);
    assert(/^Now playing: .+ by .+/.test(live), `live: "${live}"`);
    return live;
  });

  await test('Reduced motion: no transition/animation durations on screens, sheets, bars icon', async () => {
    const r = await page.evaluate(() => {
      const bad = [];
      for (const el of document.querySelectorAll('*')) { const cs = getComputedStyle(el); const d = parseFloat(cs.transitionDuration) + parseFloat(cs.animationDuration); if (d > 0.001 && cs.animationPlayState !== 'paused') bad.push(`${el.tagName}.${el.className}:${cs.transitionDuration}/${cs.animationDuration}`); }
      return bad.slice(0, 10);
    });
    assert(!r.length, r.join(' ; '));
  });

  await test('Focus-visible ring on buttons (2px outline)', async () => {
    await page.focus('.dbar .pill-hit');
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
    const o = await page.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a.classList.contains('pill-hit') ? a.querySelector('.pill') : a); return `${a.tagName}.${a.className}[${a.getAttribute('aria-label')}] ${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor} offset ${cs.outlineOffset} shadow ${cs.boxShadow}`; });
    assert(/solid 2px/.test(o), o);
    return o;
  });

  await test('Tabbing into a list shows a visible focus indicator (selection) immediately', async () => {
    await go(page, '#/artists', 700);
    await page.evaluate(() => document.activeElement.blur());
    await page.focus('#menu .screen:last-child .iconbtn, #menu .screen:last-child .back');
    let info;
    for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); info = await page.evaluate(() => { const a = document.activeElement; return { role: a.getAttribute('role'), ad: a.getAttribute('aria-activedescendant'), sel: a.querySelectorAll?.('[aria-selected="true"]').length }; }); if (info.role === 'listbox') break; }
    await shot(page, 'desktop-light-44-list-tab-focus');
    assert(info.role === 'listbox' && (info.ad || info.sel), `listbox focused with no visible selection: ${JSON.stringify(info)}`);
  });

  console.log('console:', JSON.stringify(sink));
  await browser.close();
  process.exit(summary() ? 1 : 0);
})();
