// Round 7: independent verification of R6-1..R6-5 fixes against DESIGN v1.4.1.
const { chromium, signedIn, go, shot } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const logLen = (page) => page.evaluate(() => window.__shelfMock.log.length);
const logSince = (page, n0) => page.evaluate((n0) => window.__shelfMock.log.slice(n0).map((l) => `${l[0]} ${l[1]} ${l[2]}`), n0);
const offs = (calls, re) => calls.filter((c) => re.test(c)).map((c) => +(c.match(/offset=(\d+)/) || [0, -1])[1]).sort((a, b) => a - b);
const hit = (page, sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent).map((el) => {
  el.scrollIntoView({ block: 'center' }); const r = el.getClientRects()[0] || el.getBoundingClientRect(); const cx = r.left + Math.min(r.width / 2, 20), cy = r.top + r.height / 2;
  const h = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (t === el || el.contains(t)); };
  let u = 0, d = 0; while (u < 40 && h(cx, cy - u - 1)) u++; while (d < 40 && h(cx, cy + d + 1)) d++;
  return { name: el.textContent.trim().slice(0, 30), hitH: u + d + 1 };
}), sel);
const barState = (page, tag) => page.evaluate((tag) => {
  const s = [...document.querySelectorAll('.screen')].filter((x) => x.offsetParent && !x.inert).pop(); const bk = s?.querySelector('.back'); const t = s?.querySelector('.tb-t');
  if (!bk || !t) return { tag, none: true };
  const sp = bk.querySelector('span'); const x = (sp && sp.offsetWidth ? sp : bk.querySelector('.i') || bk).getBoundingClientRect(); const y = t.getBoundingClientRect();
  const name = bk.getAttribute('aria-label') || bk.innerText.trim();
  return { tag, back: sp?.innerText || '', shownW: sp ? Math.round(sp.getBoundingClientRect().width) : 0, iconOnly: !sp || !sp.offsetWidth, name, title: t.innerText, gap: Math.round(y.left - x.right), truncated: !!sp && sp.scrollWidth > sp.clientWidth + 1 };
}, tag);

(async () => {
  const browser = await chromium.launch();
  let { page } = await signedIn(browser, 'desktop', { label: 'r7' });
  const I = await page.evaluate(() => window.__shelfMock.ids);

  // ---------- R6-3 de-dup rule ----------
  await test('R6-3 de-dup (v1.4.1): version suffixes merge; Part/Pt./Take/Reprise stay distinct; generic titles merge only within one album', async () => {
    const r = await page.evaluate(async () => {
      const { normTitle, dedupeKey } = await import(new URL('js/catalog.js', location.href).href);
      const same = (a, b) => normTitle(a) === normTitle(b);
      const k = (name, album) => dedupeKey({ name, album: { id: album } });
      return {
        merge: [['Harbour Lights', 'Harbour Lights - Remastered 2011'], ['Harbour Lights', 'Harbour Lights (Live)'], ['Harbour Lights', 'Harbour Lights [2019 Mix]'], ['Harbour Lights', "Harbour Lights (Taylor's Version)"], ['Harbour Lights', 'Harbour Lights - Single Edit'], ['Harbour Lights', 'Harbour Lights (Live) [Remastered]'], ['Harbour Lights', 'Harbour Lights - Live at the Lantern'], ['Harbour Lights', 'HARBOUR LIGHTS – Acoustic'], ['Harbour Lights', 'Harbour Lights (Demo)'], ['Harbour Lights', 'Harbour Lights - Mono']].map(([a, b]) => [a, b, same(a, b)]),
        keep: [['Movement - Part I', 'Movement - Part II'], ['Movement, Pt. 1', 'Movement, Pt. 2'], ['Movement - Pt. 2', 'Movement'], ['Take Five', 'Take Five (Take 2)'], ['Song', 'Song (Reprise)'], ['Live Forever', 'Forever'], ['Mix Tape', 'Tape'], ['Single Ladies', 'Ladies'], ['Harbour Lights', 'Harbour Lights (feat. Ned Calloway)'], ['Edit', 'Edit 2']].map(([a, b]) => [a, b, same(a, b)]),
        generic: { intro2albums: k('Intro', 'A') === k('Intro', 'B'), intro1album: k('Intro', 'A') === k('Intro', 'A'), introLive1: k('Intro', 'A') === k('Intro (Live)', 'A'), untitled2: k('Untitled', 'A') === k('Untitled', 'B'), interlude2: k('Interlude 2', 'A') === k('Interlude 2', 'B'), theme: k('Harbor Theme', 'A') === k('Harbor Theme', 'B') },
      };
    });
    const badMerge = r.merge.filter((x) => !x[2]).map((x) => x.slice(0, 2).join(' | '));
    const badKeep = r.keep.filter((x) => x[2]).map((x) => x.slice(0, 2).join(' | '));
    const g = r.generic;
    const badGen = [!g.intro2albums || 'Intro across albums merged', g.intro1album || 'Intro within album not merged', g.introLive1 || 'Intro/Intro (Live) same album not merged', !g.untitled2 || 'Untitled across albums merged', !g.interlude2 || 'Interlude 2 across albums merged'].filter((x) => x !== true);
    assert(!badMerge.length && !badKeep.length && !badGen.length, JSON.stringify({ badMerge, badKeep, badGen, theme: g.theme }));
    return `merge 10/10, keep 10/10, generic ok; "Harbor Theme" on two albums merged=${g.theme}`;
  });

  await test('R6-3 in the app: Popular has no duplicate keys and no version re-releases next to originals', async () => {
    await go(page, `#/artist/${I.proArtist}/popular`, 2000);
    await page.click('#pane .screen:last-child button.more-btn:has-text("Show more")').catch(() => {}); await page.waitForTimeout(1500);
    const r = await page.evaluate(async () => {
      const { normTitle } = await import(new URL('js/catalog.js', location.href).href);
      const titles = [...document.querySelectorAll('#pane .screen:last-child [role="listitem"] [data-primary]')].map((p) => p.innerText.split('\n')[1]);
      const keys = titles.map(normTitle); const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
      return { n: titles.length, dup, versions: titles.filter((t) => /Remastered|\(Live\)/.test(t)) };
    });
    assert(r.n > 30 && !r.dup.length && !r.versions.length, JSON.stringify(r));
    return `${r.n} rows`;
  });

  // ---------- R6-5 no fetch past known total ----------
  await test('R6-5 All releases: Show more for 36 albums fetches only offset 30 (not 40/50); Popular never asks past total', async () => {
    await go(page, `#/artist/${I.proArtist}/releases`, 1800);
    let n0 = await logLen(page);
    await page.click('#pane .screen:last-child button.more-btn:has-text("Show more")'); await page.waitForTimeout(1200);
    const o = offs((await logSince(page, n0)).filter((c) => /include_groups=album\b/.test(c)), /albums/);
    const rows = await page.locator('#pane .screen:last-child [role="listitem"]').count();
    const more = await page.locator('#pane .screen:last-child button.more-btn:visible').count();
    // Popular: page to the end, record max offset vs total reported by the API
    await go(page, `#/artist/${I.proArtist}/popular`, 1500);
    let maxOff = 0; n0 = await logLen(page);
    for (let i = 0; i < 40; i++) { const b = page.locator('#pane .screen:last-child button.more-btn:has-text("Show more"):visible'); if (!(await b.count())) break; await b.click(); await page.waitForTimeout(700); }
    const pc = (await logSince(page, n0)).filter((c) => /search/.test(c)); maxOff = Math.max(0, ...offs(pc, /search/));
    const total = await page.evaluate(async (name) => { const sp = await import(new URL('js/spotify.js', location.href).href); return (await sp.search(`artist:"${name}"`, 'track', 0, { long: true })).tracks.total; }, 'The Endless Harbours');
    const errs = pc.filter((c) => !/ 200$/.test(c));
    assert(JSON.stringify(o) === '[30]' && rows === 36 && !more && maxOff < total && !errs.length, JSON.stringify({ o, rows, more, maxOff, total, errs }));
    return `albums Show more offsets ${o}; Popular max offset ${maxOff} < total ${total}`;
  });

  await test('R6-5 searchPage with a known total: total 25 at offset 0 → offsets 0,10,20 only; at offset 30 → no request', async () => {
    const r = await page.evaluate(async () => {
      const sp = await import(new URL('js/spotify.js', location.href).href); const M = window.__shelfMock;
      const n0 = M.log.length; const a = await sp.searchPage('qq7', 'album', 0, { total: 25 }); const o1 = M.log.slice(n0).map((l) => +l[1].match(/offset=(\d+)/)?.[1]);
      const n1 = M.log.length; const b = await sp.searchPage('qq7', 'album', 30, { total: 25 }); const o2 = M.log.slice(n1).length;
      return { o1, o2, next: b.next };
    });
    assert(!r.o1.some((o) => o >= 25) && r.o2 === 0 && r.next === null, JSON.stringify(r));
  });

  // ---------- R6-2 roving focus on release tabs ----------
  await test('R6-2 release tabs: ←/→/Home/End keep focus on the selected tab; one tab in the Tab order; Tab enters the panel', async () => {
    await go(page, `#/artist/${I.proArtist}/releases`, 1800);
    await page.locator('#pane .screen:last-child [role="tab"][aria-selected="true"]').focus();
    const seq = [];
    for (const k of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'End', 'Home', 'ArrowLeft']) {
      await page.keyboard.press(k); await page.waitForTimeout(900);
      seq.push(await page.evaluate((k) => { const a = document.activeElement; const tabs = [...document.querySelectorAll('#pane .screen:last-child [role="tab"]')]; return { k, focus: a.getAttribute('role') === 'tab' ? a.innerText : a.tagName, sel: a.getAttribute('aria-selected'), zero: tabs.filter((t) => t.tabIndex === 0).length, url: location.hash.split('?')[1] || '' }; }, k));
    }
    await page.keyboard.press('Tab'); await page.waitForTimeout(200);
    const into = await page.evaluate(() => !!document.activeElement.closest('#releases-panel, [role="tabpanel"]') || document.activeElement.className);
    const bad = seq.filter((s) => s.sel !== 'true' || s.zero !== 1);
    assert(!bad.length && into === true, JSON.stringify({ seq, into }));
    return seq.map((s) => `${s.k}→${s.focus}`).join(', ');
  });

  // ---------- R6-4 hit areas ----------
  await test('R6-4 hit areas: Song page album + artist links ≥44; desktop Now Playing title button ≥44', async () => {
    await go(page, `#/track/${I.proTrack}`, 1800);
    const song = await hit(page, '#pane .screen:last-child a.alink, #pane .screen:last-child a.tlink');
    await page.locator('#pane .screen:last-child .l-actions button:has-text("Play")').click(); await page.waitForTimeout(1500);
    if (await page.locator('dialog[open] .dev').count()) { await page.locator('dialog[open] .dev').first().click(); await page.waitForTimeout(1500); }
    if (await page.locator('dialog[open]:not(.closing)').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(400); }
    await page.evaluate(() => document.activeElement.blur()); await page.keyboard.press('Shift+N'); await page.waitForTimeout(1200);
    const np = await hit(page, '#pane .np-title-btn');
    const all = [...song, ...np];
    assert(all.length >= 3 && all.every((x) => x.hitH >= 44), JSON.stringify(all));
    return all.map((x) => `${x.name}:${x.hitH}`).join(', ');
  });
  await page.context().close();

  // ---------- R6-1 back label on phone 390 and 320 ----------
  for (const w of [390, 320]) {
    ({ page } = await signedIn(browser, 'phone', { label: `r7-${w}` }));
    await page.setViewportSize({ width: w, height: 760 });
    await test(`R6-1 back label at ${w}px: never meets the title on any path; ellipsized; accessible name "Back to <full destination>"; chevron-only below 48px`, async () => {
      const out = [];
      await go(page, `#/artist/${I.proArtist}`, 1500); out.push(await barState(page, 'artist from deep link'));
      await page.click('text=See all popular songs'); await page.waitForTimeout(1300); out.push(await barState(page, 'popular'));
      await page.goBack(); await page.waitForTimeout(900);
      await page.click('text=All releases'); await page.waitForTimeout(1500); out.push(await barState(page, 'releases'));
      await page.locator('.screen:last-child [role="listitem"] [data-primary]').first().click(); await page.waitForTimeout(1300); out.push(await barState(page, 'album from releases'));
      await page.locator('.screen:last-child [role="option"]').first().click({ button: 'right' }); await page.waitForTimeout(500);
      await page.click('dialog[open] :text("Song details")'); await page.waitForTimeout(1300); out.push(await barState(page, 'song from album'));
      await page.locator('.screen:last-child a.tlink').first().click(); await page.waitForTimeout(1300); out.push(await barState(page, 'artist from song'));
      await go(page, '#/albums', 700); await page.locator('#menu [role="option"]').nth(7).click(); await page.waitForTimeout(1200); out.push(await barState(page, 'long album from Albums'));
      await page.locator('.screen:last-child a.tlink').first().click(); await page.waitForTimeout(1300); out.push(await barState(page, 'artist from long album'));
      await shot(page, `phone-${w}-light-r7-back-long`);
      await page.locator('.screen:last-child [role="listitem"], .screen:last-child [role="option"]').first().click().catch(() => {}); await page.waitForTimeout(1300); out.push(await barState(page, 'album from that artist'));
      await go(page, '#/playlists', 700); await page.locator('#menu [role="option"]').first().click(); await page.waitForTimeout(1200); out.push(await barState(page, 'playlist'));
      await go(page, '#/search', 500); await page.fill('#search-input', 'harbour'); await page.waitForTimeout(1500);
      await page.locator('.screen:last-child [role="listitem"] [data-primary]').first().click(); await page.waitForTimeout(1300); out.push(await barState(page, 'artist from search'));
      const real = out.filter((o) => !o.none);
      const bad = real.filter((o) => o.gap < 4 || !/^Back to .+/.test(o.name || ''));
      const polish = real.filter((o) => !o.iconOnly && o.shownW < 48 && o.truncated);
      assert(real.length >= 8 && !bad.length, JSON.stringify(bad.length ? bad : real));
      if (polish.length) globalThis[`polish${w}`] = polish;
      return (polish.length ? `POLISH (spec: chevron only below 48px): ${polish.map((o) => `${o.tag} "${o.back}" ${o.shownW}px`).join('; ')} || ` : '') + real.map((o) => `${o.tag}: "${o.iconOnly ? '‹' : o.back}"${o.truncated ? '…' : ''} gap ${o.gap} name "${o.name}"`).join(' | ');
    });
    await page.context().close();
  }

  await browser.close();
  summary();
})();
