// Round 12: artist-line "null" fix (Now Playing, Song, Album; 1/2/3+ artists) and the phone
// "Play on this phone" launch flow in the device picker.
const { chromium, signedIn, go, shot } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const PHONE = 'mockdev-phone-0004';
const st = (p) => p.evaluate(() => window.__shelfMock.state());
const toastTxt = (p) => p.innerText('#toasts').catch(() => '');
const sheetOpen = (p) => p.locator('dialog[open]:not(.closing)').count();
const noteState = (p) => p.evaluate(() => { const d = document.querySelector('dialog[open]'); if (!d) return null; const notes = [...d.querySelectorAll('p.note')].map((n) => ({ hidden: n.hidden || !n.offsetParent, text: n.innerText.trim() })); const a = d.querySelector('a[href^="spotify:"]'); return { notes, link: a && { text: a.innerText.trim(), href: a.getAttribute('href'), visible: !!a.offsetParent } }; });
// Let the app's own click handler run, then stop the spotify: navigation (bubble phase on window runs last).
const blockSpotify = (p) => p.evaluate(() => { window.__qaBlocked = 0; window.addEventListener('click', (e) => { if (e.target.closest?.('a[href^="spotify:"]')) { e.preventDefault(); window.__qaBlocked++; } }); });
const setHidden = (p, hidden) => p.evaluate((hidden) => {
  if (!window.__qaVis) { window.__qaVis = true; Object.defineProperty(document, 'hidden', { configurable: true, get: () => !!window.__qaHidden }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (window.__qaHidden ? 'hidden' : 'visible') }); }
  window.__qaHidden = hidden; document.dispatchEvent(new Event('visibilitychange'));
}, hidden);
async function playNeedsDevice(p) {
  await go(p, '#/albums', 700); await p.locator('#menu [role="option"]').nth(1).click(); await p.waitForTimeout(900);
  const album = p.url().match(/#\/album\/([A-Za-z0-9]+)/)?.[1];
  await p.locator('button:text-is("Play"):visible').first().click();
  await p.waitForSelector('dialog[open] .dev', { timeout: 8000 }); await p.waitForTimeout(600);
  return album;
}

(async () => {
  const browser = await chromium.launch();
  const sink = [];

  // ---------------- 1) artist lines ----------------
  await test('artistLinks(): 0/1/2/3/4 artists and missing names render without "null"/"undefined"; ", " and " & "', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'al' });
    const r = await p.evaluate(async () => {
      const { artistLinks } = await import(new URL('js/ui/rows.js', location.href).href);
      const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: `id${i}`, name: `A${i + 1}` }));
      const render = (list) => { const el = document.createElement('p'); el.replaceChildren(...artistLinks(list)); return { text: el.textContent, links: el.querySelectorAll('a.tlink').length }; };
      return { 0: render([]), 1: render(mk(1)), 2: render(mk(2)), 3: render(mk(3)), 4: render(mk(4)), holes: render([null, { id: 'x', name: 'Billy Bragg & Wilco' }, { name: '' }, { name: 'No Id' }]) };
    });
    await p.context().close();
    const want = { 0: '', 1: 'A1', 2: 'A1 & A2', 3: 'A1, A2 & A3', 4: 'A1, A2, A3 & A4', holes: 'Billy Bragg & Wilco & No Id' };
    const bad = Object.keys(want).filter((k) => r[k].text !== want[k]);
    assert(!bad.length && r[3].links === 3 && r.holes.links === 1, JSON.stringify(r));
    return Object.entries(r).map(([k, v]) => `${k}: "${v.text}" (${v.links} links)`).join(' | ');
  });

  await test('Artist lines in the UI (phone): Now Playing, Song page and Album page show no "null"; 1- and 2-artist tracks', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'al-ui' });
    const ONE = 'E0wqSxBpCQFMlzBQY0ieHr', TWO = 'tYcFCk37jPBTxa5WudcRlK', ALBUM1 = 'X9kYZ8O7ueLsG3IjAmIhQs';
    const out = {};
    const line = (sel) => p.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent).map((e) => e.innerText.trim()).pop() || '', sel);
    await go(p, `#/track/${ONE}`, 1300); out.song1 = await line('.l-artist');
    await go(p, `#/track/${TWO}`, 1300); out.song2 = await line('.l-artist');
    await go(p, `#/album/${ALBUM1}`, 1300); out.album1 = await line('.l-artist');
    // Now Playing with the 2-artist track: play it from its Song page on the Living Room speaker.
    await go(p, `#/track/${TWO}`, 1300);
    await p.locator('button:text-is("Play"):visible').first().click(); await p.waitForTimeout(900);
    if (await p.locator('dialog[open] .dev').count()) { await p.locator('dialog[open] .dev', { hasText: 'Living Room' }).first().click(); await p.waitForTimeout(1500); }
    if (await sheetOpen(p)) { await p.keyboard.press('Escape'); await p.waitForTimeout(500); }
    await p.click('.npbar'); await p.waitForTimeout(1200);
    out.np = await line('#np-layer .np-artist');
    await shot(p, 'phone-light-r12-np-artist');
    await p.context().close();
    const bad = Object.entries(out).filter(([, v]) => !v || /null|undefined/i.test(v));
    assert(!bad.length && /The Broken Lanterns & Nico Delacroix/i.test(out.song2) && /The Broken Lanterns & Nico Delacroix/i.test(out.np) && /^Felix Ferreira$/i.test(out.song1), JSON.stringify(out));
    return JSON.stringify(out) + ' (mock has no 3+-artist track and no multi-artist album: 3+ covered by the artistLinks() check)';
  });

  // ---------------- 2) phone launch flow ----------------
  await test('Phone, no phone listed, Play → picker: "This phone isn’t listed yet…" note and "Play on this phone" (href spotify:)', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'pl-note' });
    await p.evaluate((id) => window.__shelfMock.removeDevice(id), PHONE);
    await playNeedsDevice(p);
    const n = await noteState(p); await shot(p, 'phone-light-r12-play-on-this-phone');
    await p.context().close();
    const shown = n.notes.filter((x) => !x.hidden).map((x) => x.text).join(' / ');
    assert(/This phone isn’t listed yet\. Shelf will open Spotify, then start playing here when you come back\./.test(shown) && n.link?.text === 'Play on this phone' && n.link.href === 'spotify:' && n.link.visible, JSON.stringify(n));
    return `${shown} || link "${n.link.text}" → ${n.link.href}`;
  });

  await test('Happy path: tap → (Spotify opens) → phone appears → return: "Looking for this phone…", pending album plays on that phone, sheet closes, toast', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'pl-happy' });
    await p.evaluate((id) => window.__shelfMock.removeDevice(id), PHONE);
    const album = await playNeedsDevice(p);
    await blockSpotify(p);
    await p.click('dialog[open] a[href^="spotify:"]'); const blocked = await p.evaluate(() => window.__qaBlocked);
    await setHidden(p, true); await p.waitForTimeout(500);
    await p.evaluate(() => window.__shelfMock.addDevice({ id: 'mockdev-iphone-new', name: 'This iPhone', type: 'Smartphone' }));
    await setHidden(p, false); await p.waitForTimeout(150);
    const looking = (await noteState(p))?.notes.map((x) => x.text).join(' / ') || '';
    await p.waitForTimeout(3500);
    const s = await st(p); const t = await toastTxt(p); const open = await sheetOpen(p);
    await p.context().close();
    const r = { blocked, looking: /Looking for this phone…/.test(looking), device: s.player.deviceId, playing: s.player.playing, context: s.player.contextUri, album, toast: t.replace(/\n/g, ' '), open };
    assert(blocked === 1 && r.looking && r.device === 'mockdev-iphone-new' && r.playing && (r.context || '').endsWith(album) && /Playing on This iPhone/.test(t) && open === 0, JSON.stringify(r));
    return JSON.stringify(r);
  });

  await test('Slow phone: appears 5s after return → still found by the 1s poll and plays', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'pl-slow' });
    await p.evaluate((id) => window.__shelfMock.removeDevice(id), PHONE);
    await playNeedsDevice(p); await blockSpotify(p);
    await p.click('dialog[open] a[href^="spotify:"]'); await setHidden(p, true); await p.waitForTimeout(300); await setHidden(p, false);
    await p.waitForTimeout(5000);
    await p.evaluate(() => window.__shelfMock.addDevice({ id: 'mockdev-iphone-late', name: 'Late iPhone', type: 'Smartphone' }));
    await p.waitForTimeout(3500);
    const s = await st(p); const t = await toastTxt(p);
    await p.context().close();
    assert(s.player.deviceId === 'mockdev-iphone-late' && s.player.playing && /Playing on Late iPhone/.test(t), JSON.stringify({ dev: s.player.deviceId, t }));
    return `played on ${s.player.deviceId}; toast "${t.replace(/\n/g, ' ')}"`;
  });

  await test('Phone never appears → after ~15s the sheet says "Couldn’t find this phone…"; nothing plays', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'pl-none' });
    await p.evaluate((id) => window.__shelfMock.removeDevice(id), PHONE);
    await playNeedsDevice(p); await blockSpotify(p);
    await p.click('dialog[open] a[href^="spotify:"]'); await setHidden(p, true); await p.waitForTimeout(300); await setHidden(p, false);
    await p.waitForTimeout(12000); const early = (await noteState(p))?.notes.map((x) => x.text).join(' / ');
    await p.waitForTimeout(5000);
    const n = await noteState(p); const s = await st(p);
    await shot(p, 'phone-light-r12-couldnt-find');
    await p.context().close();
    const txt = n?.notes.filter((x) => !x.hidden).map((x) => x.text).join(' / ') || '';
    assert(/Couldn’t find this phone\. Keep Spotify open for a moment, then choose it here\./.test(txt) && !/Couldn’t find/.test(early) && !s.player.playing, JSON.stringify({ early, txt, playing: s.player.playing }));
    return `at 12s: "${early}" → at 17s: "${txt}"`;
  });

  await test('Phone never appears with the sheet closed → toast "Couldn’t find this phone…"', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'pl-none-closed' });
    await p.evaluate((id) => window.__shelfMock.removeDevice(id), PHONE);
    await playNeedsDevice(p); await blockSpotify(p);
    await p.click('dialog[open] a[href^="spotify:"]'); await setHidden(p, true);
    await p.keyboard.press('Escape'); await p.waitForTimeout(600);
    const closed = (await sheetOpen(p)) === 0;
    await setHidden(p, false); await p.waitForTimeout(17000);
    const t = await toastTxt(p);
    await p.context().close();
    assert(closed && /Couldn’t find this phone/.test(t), JSON.stringify({ closed, t }));
    return `toast "${t.replace(/\n/g, ' ')}"`;
  });

  await test('Return after the 3-minute TTL → nothing happens (no "Looking…", no playback even when the phone is listed)', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'pl-ttl' });
    await p.evaluate((id) => window.__shelfMock.removeDevice(id), PHONE);
    await playNeedsDevice(p); await blockSpotify(p);
    await p.click('dialog[open] a[href^="spotify:"]'); await setHidden(p, true);
    await p.evaluate(() => { const o = Date.now; Date.now = () => o() + 181000; });
    await p.evaluate(() => window.__shelfMock.addDevice({ id: 'mockdev-iphone-ttl', name: 'TTL iPhone', type: 'Smartphone' }));
    await setHidden(p, false); await p.waitForTimeout(150);
    const n = await noteState(p); await p.waitForTimeout(3500);
    const s = await st(p); const t = await toastTxt(p);
    // a second return must not fire it either (the launch was consumed)
    await setHidden(p, true); await setHidden(p, false); await p.waitForTimeout(2500); const s2 = await st(p);
    await p.context().close();
    const txt = n?.notes.map((x) => x.text).join(' / ') || '';
    assert(!/Looking for this phone/.test(txt) && !s.player.playing && !s2.player.playing && !/Playing on/.test(t), JSON.stringify({ txt, playing: s.player.playing, t }));
    return 'no search, no playback, no toast';
  });

  await test('Picker from the pill/Shift+O (no pending): old "Open Spotify" copy; tapping it then returning starts no playback and leaves no stale status', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'pl-pill' });
    await p.evaluate((id) => window.__shelfMock.removeDevice(id), PHONE);
    await go(p, '#/albums', 700);
    if (await p.locator('.pill-hit:visible').count()) await p.click('.pill-hit:visible'); else await p.keyboard.press('Shift+O');
    await p.waitForSelector('dialog[open] .dev', { timeout: 8000 }); await p.waitForTimeout(600);
    const n = await noteState(p);
    await blockSpotify(p);
    await p.click('dialog[open] a[href^="spotify:"]'); await setHidden(p, true);
    await p.evaluate(() => window.__shelfMock.addDevice({ id: 'mockdev-iphone-pill', name: 'Pill iPhone', type: 'Smartphone' }));
    await setHidden(p, false); await p.waitForTimeout(4000);
    const s = await st(p); const n2 = await noteState(p); const t = await toastTxt(p);
    await shot(p, 'phone-light-r12-pill-return');
    await p.context().close();
    const shown = n.notes.filter((x) => !x.hidden).map((x) => x.text).join(' / ');
    const after = n2 ? n2.notes.filter((x) => !x.hidden).map((x) => x.text).join(' / ') : '(sheet closed)';
    assert(/Phones and tablets play through the Spotify app\. Open it once and this device appears here\./.test(shown) && n.link.text === 'Open Spotify' && !s.player.playing && !/Playing on/.test(t), JSON.stringify({ shown, link: n.link, playing: s.player.playing, t }));
    const stale = /Looking for this phone/.test(after);
    return `${shown} || link "${n.link.text}"; after return: playing=${s.player.playing}; sheet notes now: "${after}"${stale ? ' — POLISH: "Looking for this phone…" stays up after the phone was found' : ''}`;
  });

  await test('A phone already listed hides the note (with a pending command)', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'pl-listed' });
    await playNeedsDevice(p);
    const n = await noteState(p);
    await p.context().close();
    const hasLaunch = n.notes.some((x) => !x.hidden && /isn’t listed|Phones and tablets/.test(x.text));
    assert(!hasLaunch && (!n.link || !n.link.visible), JSON.stringify(n));
    return n.notes.filter((x) => !x.hidden).map((x) => x.text).join(' / ');
  });

  await test('Desktop never shows the phone note (no phone listed, pending command)', async () => {
    const { page: p } = await signedIn(browser, 'desktop', { sink, label: 'pl-desk' });
    await p.evaluate((id) => window.__shelfMock.removeDevice(id), PHONE);
    await playNeedsDevice(p);
    const n = await noteState(p);
    await p.context().close();
    const hasLaunch = n.notes.some((x) => !x.hidden && /isn’t listed|Phones and tablets/.test(x.text));
    assert(!hasLaunch && (!n.link || !n.link.visible), JSON.stringify(n));
    return n.notes.filter((x) => !x.hidden).map((x) => x.text).join(' / ');
  });

  await test('No console errors or warnings across t16', async () => {
    assert(!sink.length, JSON.stringify(sink.slice(0, 6)));
    return '0';
  });

  await browser.close();
  summary();
})();
