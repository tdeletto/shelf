// Round 9: R7-2 rule "whole label or chevron only" — Now Playing path, resize round trip, ellipsis scan.
const { chromium, signedIn, go, shot } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const bar = (p) => p.evaluate(() => {
  const s = [...document.querySelectorAll('.screen')].filter((x) => x.offsetParent && !x.inert).pop(); const b = s?.querySelector('.topbar'); const bk = s?.querySelector('.back'); if (!bk) return null;
  const sp = bk.querySelector('span'); const t = s.querySelector('.tb-t'); const vis = !!sp && sp.offsetWidth > 0;
  const col = parseFloat(getComputedStyle(b).gridTemplateColumns);
  const was = bk.classList.contains('icon-only'); bk.classList.remove('icon-only'); const nat = sp.scrollWidth; const chrome = bk.getBoundingClientRect().width - sp.getBoundingClientRect().width; bk.classList.toggle('icon-only', was);
  return { name: bk.getAttribute('aria-label'), visible: vis, text: vis ? sp.innerText.trim() : '', cut: vis && sp.scrollWidth > sp.clientWidth + 1, col: Math.round(col * 10) / 10, need: Math.ceil(nat) + Math.ceil(chrome) + 1, title: t.innerText, titleW: Math.round(t.getBoundingClientRect().width), titleOpacity: getComputedStyle(t).opacity, gap: Math.round(t.getBoundingClientRect().left - (vis ? sp : bk).getBoundingClientRect().right) };
});
async function songFromNP(p) {
  await go(p, '#/albums', 700); await p.locator('#menu [role="option"]').nth(1).click(); await p.waitForTimeout(900);
  await p.locator('button:text-is("Play"):visible').first().click(); await p.waitForTimeout(900);
  if (await p.locator('dialog[open] .dev').count()) { await p.locator('dialog[open] .dev').first().click(); await p.waitForTimeout(1500); }
  if (await p.locator('dialog[open]:not(.closing)').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(400); }
  await p.click('.npbar'); await p.waitForTimeout(1200);
  await p.click('#np-layer .np-title-btn, #np-layer .np-title button'); await p.waitForTimeout(1600);
}
(async () => {
  const browser = await chromium.launch();
  const np = {};
  for (const w of [390, 320]) {
    await test(`Song page from Now Playing at ${w}px: rule holds; record label room vs need`, async () => {
      const { page: p } = await signedIn(browser, 'phone', { label: `r9-np-${w}` });
      await p.setViewportSize({ width: w, height: 760 });
      await songFromNP(p); const r = await bar(p); np[w] = r;
      await shot(p, `phone-${w}-light-r9-song-from-np`);
      await p.context().close();
      assert(r && r.name === 'Back to Now Playing' && !r.cut && r.gap >= 4 && (r.visible ? /^Now Playing$/i.test(r.text) && r.need <= r.col : r.need > r.col), JSON.stringify(r));
      return `${r.visible ? 'label shown' : 'chevron only'}; needs ${r.need}px, column ${r.col}px (hidden title "${r.title}" ${r.titleW}px, opacity ${r.titleOpacity})`;
    });
  }
  await test('Resize round trip 390→320→390: label drops to chevron when it would cut and comes back when room returns; never ellipsized', async () => {
    const { page: p } = await signedIn(browser, 'phone', { label: 'r9-resize' });
    const I = await p.evaluate(() => window.__shelfMock.ids);
    await p.setViewportSize({ width: 390, height: 760 });
    await go(p, '#/playlists', 700); await p.locator('#menu [role="option"]').first().click(); await p.waitForTimeout(1300);
    const seq = [];
    for (const w of [390, 320, 290, 390, 430, 290, 390]) { await p.setViewportSize({ width: w, height: 760 }); await p.waitForTimeout(500); const r = await bar(p); seq.push({ w, ...r }); }
    await p.context().close();
    const bad = seq.filter((r) => r.cut || r.gap < 4 || (r.visible !== (r.need <= r.col)));
    assert(!bad.length && seq[0].visible && !seq[2].visible && seq[3].visible && !seq[5].visible && seq[6].visible, JSON.stringify(bad.length ? bad : seq));
    return seq.map((r) => `${r.w}:${r.visible ? `"${r.text}"` : '‹'}(${r.need}/${r.col})`).join(' ');
  });
  await test('Ellipsis scan: no visible .back label is clipped on 11 paths at 320 and 390 (chevron tolerated within 1.5px of fitting: sub-pixel rounding)', async () => {
    const out = [];
    for (const w of [390, 320]) {
      const { page: p } = await signedIn(browser, 'phone', { label: `r9-scan-${w}` });
      await p.setViewportSize({ width: w, height: 760 });
      const I = await p.evaluate(() => window.__shelfMock.ids);
      const push = async (tag) => { await p.waitForTimeout(1300); const r = await bar(p); if (r) out.push({ w, tag, ...r }); };
      await go(p, `#/artist/${I.proArtist}`, 1500); await p.click('text=See all popular songs'); await push('popular');
      await p.goBack(); await p.waitForTimeout(900); await p.click('text=All releases'); await push('releases');
      await p.locator('.screen:last-child [role="listitem"] [data-primary]').first().click(); await push('album from releases');
      await p.locator('.screen:last-child [role="option"]').first().click({ button: 'right' }); await p.waitForTimeout(500); await p.click('dialog[open] :text("Song details")'); await push('song from album');
      await p.locator('.screen:last-child a.tlink').first().click(); await push('artist from song');
      await go(p, '#/albums', 700); await p.locator('#menu [role="option"]').nth(7).click(); await push('long album from Albums');
      await p.locator('.screen:last-child a.tlink').first().click(); await push('artist from long album');
      await go(p, `#/track/${I.proTrack}`, 600); await push('song deep link');
      await go(p, '#/artists', 700); await p.locator('#menu [role="option"]').nth(2).click(); await push('artist from Artists');
      await go(p, '#/playlists', 700); await p.locator('#menu [role="option"]').first().click(); await push('playlist');
      await go(p, '#/search', 500); await p.fill('#search-input', 'harbour'); await p.waitForTimeout(1500); await p.locator('.screen:last-child [role="listitem"] [data-primary]').first().click(); await push('artist from search');
      await p.context().close();
    }
    const bad = out.filter((r) => r.cut || r.gap < 4 || !/^Back to ./.test(r.name || '') || (r.visible ? r.need > r.col : r.need <= r.col - 1.5) || (r.visible && r.name.slice(8).toLowerCase() !== r.text.toLowerCase()));
    assert(out.length >= 20 && !bad.length, JSON.stringify(bad.length ? bad : out.length));
    return out.map((r) => `${r.w} ${r.tag}: ${r.visible ? `"${r.text}"` : `‹ (${r.name.slice(8)} ${r.need}/${r.col})`}`).join(' | ');
  });
  await test('Chevron-only back button hit box (touch): AA ≥24 required; DESIGN ≥44×44 required', async () => {
    const { page: p } = await signedIn(browser, 'phone', { label: 'r9-hit' });
    await p.setViewportSize({ width: 320, height: 760 });
    await go(p, '#/albums', 700); await p.locator('#menu [role="option"]').nth(7).click(); await p.waitForTimeout(1300);
    const r = await p.evaluate(() => { const bk = [...document.querySelectorAll('.screen')].filter((x) => x.offsetParent && !x.inert).pop().querySelector('.back'); const b = bk.getBoundingClientRect(); return { iconOnly: bk.classList.contains('icon-only'), w: Math.round(b.width), h: Math.round(b.height) }; });
    await p.context().close();
    assert(r.iconOnly && r.w >= 44 && r.h >= 44, JSON.stringify(r));
    return (r.w < 44 || r.h < 44 ? 'POLISH (DESIGN ≥44×44 on touch): ' : '') + `${r.w}×${r.h}`;
  });
  await browser.close();
  summary();
})();
