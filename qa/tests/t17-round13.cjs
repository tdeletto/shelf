// Round 13: "Find more speakers" (Play on sheet hint row) — return flow, target choice, cancellation,
// focus+visibility de-dup, watch() while hidden, DEVICE_GONE retry, layout/a11y of the link.
const { chromium, signedIn, go, shot } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const PHONE = 'mockdev-phone-0004';
const SPK = { id: 'mockdev-nest-mini-0101', name: 'Bedroom speaker', type: 'CastAudio' };
const SPK2 = { id: 'mockdev-nest-hub-0102', name: 'Office display', type: 'CastVideo' };
const st = (p) => p.evaluate(() => window.__shelfMock.state());
const log = (p) => p.evaluate(() => window.__shelfMock.log.map((e) => `${e[0]} ${e[1].split('?')[0]}`));
const toastTxt = (p) => p.innerText('#toasts').catch(() => '');
const sheetOpen = (p) => p.locator('dialog[open]:not(.closing)').count();
const status = (p) => p.evaluate(() => [...document.querySelectorAll('dialog[open] p.note')].filter((n) => !n.hidden && n.offsetParent).map((n) => n.innerText.trim()).join(' / '));
const rows = (p) => p.evaluate(() => [...document.querySelectorAll('dialog[open] .dev')].map((r) => r.dataset.id));
const blockSpotify = (p) => p.evaluate(() => { if (window.__qaBlk) return; window.__qaBlk = 1; window.__qaBlocked = 0; window.addEventListener('click', (e) => { if (e.target.closest?.('a[href^="spotify:"]')) { e.preventDefault(); window.__qaBlocked++; } }); });
const setHidden = (p, hidden, { focus = false } = {}) => p.evaluate(({ hidden, focus }) => {
  if (!window.__qaVis) { window.__qaVis = true; Object.defineProperty(document, 'hidden', { configurable: true, get: () => !!window.__qaHidden }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (window.__qaHidden ? 'hidden' : 'visible') }); }
  window.__qaHidden = hidden; document.dispatchEvent(new Event('visibilitychange'));
  if (!hidden && focus) window.dispatchEvent(new Event('focus'));
}, { hidden, focus });
const speakerLink = 'dialog[open] a[href^="spotify:"]:text-is("Find more speakers")';
async function tapFind(p) { await blockSpotify(p); await p.click(speakerLink); await setHidden(p, true); await p.waitForTimeout(300); }
async function openAlbum(p, n) { await go(p, '#/albums', 700); await p.locator('#menu [role="option"]').nth(n).click(); await p.waitForTimeout(900); return p.url().match(/#\/album\/([A-Za-z0-9]+)/)?.[1]; }
async function playNeedsDevice(p, n = 1) {
  const album = await openAlbum(p, n);
  await p.locator('button:text-is("Play"):visible').first().click();
  await p.waitForSelector('dialog[open] .dev', { timeout: 8000 }); await p.waitForTimeout(600);
  return album;
}
async function openFromPill(p) {
  await go(p, '#/albums', 700);
  if (await p.locator('.pill-hit:visible').count()) await p.click('.pill-hit:visible'); else await p.keyboard.press('Shift+O');
  await p.waitForSelector('dialog[open] .dev', { timeout: 8000 }); await p.waitForTimeout(600);
}
const plays = async (p) => (await log(p)).filter((l) => l === 'PUT /me/player/play').length;

(async () => {
  const browser = await chromium.launch();
  const sink = [];

  for (const vp of ['phone', 'desktop']) {
    await test(`${vp}: hint row under the list, "Find more speakers" (href spotify:) is the last spotify: link; phone link first`, async () => {
      const { page: p } = await signedIn(browser, vp, { sink, label: `hint-${vp}` });
      if (vp === 'phone') await p.evaluate((id) => window.__shelfMock.removeDevice(id), PHONE);
      await playNeedsDevice(p);
      const r = await p.evaluate(() => {
        const d = document.querySelector('dialog[open]'); const links = [...d.querySelectorAll('a[href^="spotify:"]')].filter((a) => a.offsetParent);
        const hint = links.at(-1)?.closest('.hint'); const list = d.querySelector('.devs');
        return { links: links.map((a) => a.innerText.trim()), hint: hint?.innerText.trim(), afterList: !!(hint && list && (list.compareDocumentPosition(hint) & Node.DOCUMENT_POSITION_FOLLOWING)), href: links.at(-1)?.getAttribute('href') };
      });
      await shot(p, `${vp}-light-r13-find-more`);
      await p.context().close();
      const wantLinks = vp === 'phone' ? ['Play on this phone', 'Find more speakers'] : ['Find more speakers'];
      assert(JSON.stringify(r.links) === JSON.stringify(wantLinks) && /^Speaker missing\? Choose it in Spotify, then come back here\. Find more speakers$/.test(r.hint) && r.afterList && r.href === 'spotify:', JSON.stringify(r));
      return JSON.stringify(r);
    });
  }

  for (const [vp, w, scheme] of [['phone', 320, 'light'], ['phone', 390, 'dark'], ['desktop', 1280, 'dark']]) {
    await test(`${vp} ${w}px ${scheme}: link hit target ≥44 tall, no overlap with device rows, fits, readable; keyboard reachable`, async () => {
      const { page: p } = await signedIn(browser, vp, { sink, label: `lay-${w}-${scheme}`, colorScheme: scheme });
      await p.setViewportSize({ width: w, height: vp === 'desktop' ? 800 : 760 });
      await openFromPill(p);
      await p.locator(speakerLink).scrollIntoViewIfNeeded();
      const r = await p.evaluate(() => {
        const d = document.querySelector('dialog[open]'); const a = [...d.querySelectorAll('a[href^="spotify:"]')].at(-1);
        const rects = [...a.getClientRects()]; const last = rects.at(-1); const cx = last.left + Math.min(last.width / 2, 20), cy = last.top + last.height / 2;
        const hit = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (t === a || a.contains(t)); };
        let u = 0, dn = 0; while (u < 40 && hit(cx, cy - u - 1)) u++; while (dn < 40 && hit(cx, cy + dn + 1)) dn++;
        const ab = a.getBoundingClientRect(); const rowsR = [...d.querySelectorAll('.dev, .dev-vol')].map((x) => x.getBoundingClientRect());
        const overlap = rowsR.some((q) => q.bottom > ab.top && q.top < ab.bottom && q.right > ab.left && q.left < ab.right);
        const panel = d.querySelector('.sheet, .picker') || d; const pr = d.getBoundingClientRect();
        const lum = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
        let bgEl = a; let bg = 'rgba(0, 0, 0, 0)'; while (bgEl && /rgba\(0, 0, 0, 0\)|transparent/.test(bg)) { bg = getComputedStyle(bgEl).backgroundColor; bgEl = bgEl.parentElement; }
        const L1 = lum(getComputedStyle(a).color), L2 = lum(bg); const cr = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
        return { hitH: u + dn + 1, lines: rects.length, overlap, linkRight: Math.round(ab.right), dlgRight: Math.round(pr.right), vw: innerWidth, hOverflow: panel.scrollWidth > panel.clientWidth + 1, contrast: +cr.toFixed(2), underline: getComputedStyle(a).textDecorationLine };
      });
      // keyboard: Tab from the sheet start until the link has focus
      await p.evaluate(() => document.querySelector('dialog[open]').focus());
      let reached = false; for (let i = 0; i < 30 && !reached; i++) { await p.keyboard.press('Tab'); reached = await p.evaluate(() => document.activeElement?.innerText?.trim() === 'Find more speakers'); }
      const ring = reached && await p.evaluate(() => { const cs = getComputedStyle(document.activeElement); return cs.outlineStyle !== 'none' || cs.boxShadow !== 'none'; });
      await shot(p, `${vp}-${w}-${scheme}-r13-hint`);
      await p.context().close();
      assert(r.hitH >= 44 && !r.overlap && r.linkRight <= Math.min(r.dlgRight, r.vw) && !r.hOverflow && r.contrast >= 4.5 && reached && ring, JSON.stringify({ ...r, reached, ring }));
      return JSON.stringify({ ...r, keyboard: reached, focusRing: ring });
    });
  }

  await test('No pending play: return refreshes the list at once (new speaker shows <2s), no status, no playback', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'np' });
    await openFromPill(p); await tapFind(p);
    await p.evaluate((d) => window.__shelfMock.addDevice(d), SPK);
    await setHidden(p, false); await p.waitForTimeout(1500);
    const r = { rows: await rows(p), status: await status(p) };
    await p.waitForTimeout(3000); const s = await st(p); const t = await toastTxt(p);
    await p.context().close();
    assert(r.rows.includes(SPK.id) && !/Looking|Couldn/.test(r.status) && !s.player.playing && !s.player.deviceId && !/Playing on/.test(t), JSON.stringify({ ...r, playing: s.player.playing, t }));
    return `rows after 1.5s include the new speaker; status "${r.status}"`;
  });

  await test('Pending play + speaker chosen (active) in Spotify → "Looking for your speaker…" → plays there, sheet closes, toast', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'act' });
    const album = await playNeedsDevice(p); await tapFind(p);
    await p.evaluate((d) => { window.__shelfMock.addDevice(d); window.__shelfMock.activateDevice(d.id); }, SPK);
    await setHidden(p, false); await p.waitForTimeout(150); const looking = await status(p);
    await p.waitForTimeout(3500);
    const s = await st(p); const t = await toastTxt(p); const open = await sheetOpen(p);
    await p.context().close();
    assert(/Looking for your speaker…/.test(looking) && s.player.deviceId === SPK.id && s.player.playing && (s.player.contextUri || '').endsWith(album) && /Playing on Bedroom speaker/.test(t) && !open, JSON.stringify({ looking, dev: s.player.deviceId, ctx: s.player.contextUri, t, open }));
    return `"${looking}" → ${s.player.deviceId}, ${s.player.contextUri}; toast "${t.replace(/\n/g, ' ')}"`;
  });

  await test('Pending play + exactly one new speaker, not active → plays on it', async () => {
    const { page: p } = await signedIn(browser, 'desktop', { sink, label: 'fresh' });
    await playNeedsDevice(p); await tapFind(p);
    await p.evaluate((d) => window.__shelfMock.addDevice(d), SPK);
    await setHidden(p, false); await p.waitForTimeout(3500);
    const s = await st(p); const t = await toastTxt(p);
    await p.context().close();
    assert(s.player.deviceId === SPK.id && s.player.playing && /Playing on Bedroom speaker/.test(t), JSON.stringify({ dev: s.player.deviceId, t }));
    return `played on ${s.player.deviceId}`;
  });

  await test('Phone briefly active after opening Spotify is ignored for 4s; the speaker chosen at ~2s wins', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'phone4s' });
    await playNeedsDevice(p); await tapFind(p);
    await p.evaluate((id) => window.__shelfMock.activateDevice(id), PHONE);
    await setHidden(p, false); await p.waitForTimeout(2000);
    const early = (await st(p)).player.playing;
    await p.evaluate((d) => { window.__shelfMock.addDevice(d); window.__shelfMock.activateDevice(d.id); }, SPK);
    await p.waitForTimeout(3000);
    const s = await st(p);
    await p.context().close();
    assert(!early && s.player.deviceId === SPK.id && s.player.playing, JSON.stringify({ early, dev: s.player.deviceId }));
    return `nothing played in the first 2s; then ${s.player.deviceId}`;
  });

  await test('Only the phone becomes active → after 4s it counts, plays on the phone', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'phoneonly' });
    await playNeedsDevice(p); await tapFind(p);
    await p.evaluate((id) => window.__shelfMock.activateDevice(id), PHONE);
    await setHidden(p, false); const t0 = Date.now();
    let when = null; for (let i = 0; i < 16 && when === null; i++) { await p.waitForTimeout(500); if ((await st(p)).player.playing) when = Date.now() - t0; }
    const s = await st(p);
    await p.context().close();
    assert(when !== null && when >= 4000 && s.player.deviceId === PHONE, JSON.stringify({ when, dev: s.player.deviceId }));
    return `played on the phone after ${when}ms`;
  });

  await test('Two new speakers, neither active → no guess; "Couldn’t find a new speaker…"; a second return (sheet open) looks again and plays on the one chosen', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'two' });
    await playNeedsDevice(p); await tapFind(p);
    await p.evaluate(([a, b]) => { window.__shelfMock.addDevice(a); window.__shelfMock.addDevice(b); }, [SPK, SPK2]);
    await setHidden(p, false); await p.waitForTimeout(16500);
    const r1 = { status: await status(p), playing: (await st(p)).player.playing, open: await sheetOpen(p) };
    await shot(p, 'phone-light-r13-couldnt-find-speaker');
    await setHidden(p, true); await p.evaluate((id) => window.__shelfMock.activateDevice(id), SPK2.id); await p.waitForTimeout(300);
    await setHidden(p, false); await p.waitForTimeout(3500);
    const s = await st(p); const t = await toastTxt(p);
    await p.context().close();
    assert(/Couldn’t find a new speaker\. Choose it in Spotify, then come back here\./.test(r1.status) && !r1.playing && r1.open && s.player.deviceId === SPK2.id && s.player.playing && /Playing on Office display/.test(t), JSON.stringify({ r1, dev: s.player.deviceId, t }));
    return `"${r1.status}" → second return → ${s.player.deviceId}`;
  });

  await test('Cancel: picking a row during the search plays there only; the search never replays; a later return does nothing', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'pick' });
    await playNeedsDevice(p); await tapFind(p);
    await setHidden(p, false); await p.waitForTimeout(1500);
    await p.locator('dialog[open] .dev', { hasText: 'Living Room' }).click(); await p.waitForTimeout(1500);
    await p.evaluate((d) => { window.__shelfMock.addDevice(d); }, SPK); await p.waitForTimeout(3000);
    const n1 = await plays(p);
    await setHidden(p, true); await setHidden(p, false); await p.waitForTimeout(2500);
    const s = await st(p); const n2 = await plays(p); const t = await toastTxt(p);
    await p.context().close();
    assert(s.player.deviceId === 'mockdev-livingroom-0001' && n1 === n2 && !/Playing on Bedroom/.test(t), JSON.stringify({ dev: s.player.deviceId, n1, n2, t }));
    return `Living Room; play calls ${n1} → ${n2} after another return`;
  });

  await test('Cancel: dismissing the sheet during the search → nothing plays when the speaker turns up', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'dismiss' });
    await playNeedsDevice(p); await tapFind(p);
    await setHidden(p, false); await p.waitForTimeout(1200);
    await p.keyboard.press('Escape'); await p.waitForTimeout(600);
    await p.evaluate((d) => { window.__shelfMock.addDevice(d); window.__shelfMock.activateDevice(d.id); }, SPK); await p.waitForTimeout(3500);
    const s = await st(p); const t = await toastTxt(p);
    await p.context().close();
    assert(!s.player.playing && !/Playing on/.test(t), JSON.stringify({ playing: s.player.playing, t }));
    return 'no playback, no toast';
  });

  await test('Cancel: starting a different play during the search (sheet open) → the old command never runs', async () => {
    const { page: p } = await signedIn(browser, 'desktop', { sink, label: 'newplay' });
    const a1 = await playNeedsDevice(p, 1); await tapFind(p);
    await setHidden(p, false); await p.waitForTimeout(1000);
    await p.keyboard.press('Escape').catch(() => {}); // desktop popover may need closing to reach the page; reopened by the new play
    const a2 = await playNeedsDevice(p, 2);
    await p.evaluate((d) => { window.__shelfMock.addDevice(d); window.__shelfMock.activateDevice(d.id); }, SPK); await p.waitForTimeout(4000);
    const s = await st(p);
    await p.context().close();
    assert(!(s.player.contextUri || '').endsWith(a1), JSON.stringify({ a1, a2, ctx: s.player.contextUri, playing: s.player.playing }));
    return `old album not played; player ${s.player.playing ? s.player.contextUri : 'idle'} (new command waits for a choice)`;
  });

  await test('Sheet dismissed BEFORE return, then a different play starts during the search → the old command must not run', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'closed-newplay' });
    const a1 = await playNeedsDevice(p, 1); await blockSpotify(p); await p.click(speakerLink);
    await p.keyboard.press('Escape'); await p.waitForTimeout(500); await setHidden(p, true); await p.waitForTimeout(300);
    await setHidden(p, false); await p.waitForTimeout(800);
    const a2 = await playNeedsDevice(p, 2);
    await p.evaluate((d) => { window.__shelfMock.addDevice(d); window.__shelfMock.activateDevice(d.id); }, SPK); await p.waitForTimeout(4000);
    const s = await st(p); const t = await toastTxt(p);
    await p.context().close();
    assert(!(s.player.contextUri || '').endsWith(a1), `old album played on the speaker while the new play waited: ${JSON.stringify({ a1, a2, ctx: s.player.contextUri, t })}`);
    return `ok: ${s.player.contextUri || 'idle'}`;
  });

  await test('Focus and visibilitychange together start playback once', async () => {
    const { page: p } = await signedIn(browser, 'desktop', { sink, label: 'dedup' });
    await playNeedsDevice(p); await tapFind(p);
    await p.evaluate((d) => { window.__shelfMock.addDevice(d); window.__shelfMock.activateDevice(d.id); }, SPK);
    const n0 = await plays(p);
    await setHidden(p, false, { focus: true }); await p.evaluate(() => window.dispatchEvent(new Event('focus')));
    await p.waitForTimeout(4000);
    const n = (await plays(p)) - n0; const t = await toastTxt(p);
    await p.context().close();
    assert(n === 1 && (t.match(/Playing on/g) || []).length === 1, JSON.stringify({ n, t }));
    return `play calls: ${n}; toasts: 1`;
  });

  await test('Desktop: window focus alone (never hidden) counts as the return', async () => {
    const { page: p } = await signedIn(browser, 'desktop', { sink, label: 'focusonly' });
    await playNeedsDevice(p); await blockSpotify(p); await p.click(speakerLink);
    await p.evaluate(() => window.dispatchEvent(new Event('blur')));
    await p.evaluate((d) => { window.__shelfMock.addDevice(d); window.__shelfMock.activateDevice(d.id); }, SPK);
    await p.evaluate(() => window.dispatchEvent(new Event('focus'))); await p.waitForTimeout(3500);
    const s = await st(p);
    await p.context().close();
    assert(s.player.deviceId === SPK.id && s.player.playing, JSON.stringify(s.player));
    return `played on ${s.player.deviceId}`;
  });

  await test('Return after the 3-minute TTL → no refresh-triggered search, no playback', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'ttl' });
    await playNeedsDevice(p); await tapFind(p);
    await p.evaluate(() => { const o = Date.now; Date.now = () => o() + 181000; });
    await p.evaluate((d) => { window.__shelfMock.addDevice(d); window.__shelfMock.activateDevice(d.id); }, SPK);
    await setHidden(p, false); await p.waitForTimeout(150); const looking = await status(p); await p.waitForTimeout(3000);
    const s = await st(p);
    await p.context().close();
    assert(!/Looking/.test(looking) && !s.player.playing, JSON.stringify({ looking, playing: s.player.playing }));
    return 'nothing';
  });

  await test('watch(): no device requests while hidden (12s); polling resumes within 5s of return', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'watch' });
    await openFromPill(p);
    const devs = async () => (await log(p)).filter((l) => l === 'GET /me/player/devices').length;
    await p.waitForTimeout(6000); const before = await devs();
    await setHidden(p, true); const h0 = await devs(); await p.waitForTimeout(12000); const h1 = await devs();
    await setHidden(p, false); const t0 = Date.now(); let resumed = null;
    for (let i = 0; i < 14 && resumed === null; i++) { await p.waitForTimeout(500); if ((await devs()) > h1) resumed = Date.now() - t0; }
    await p.waitForTimeout(6000); const later = await devs();
    await p.context().close();
    assert(before >= 2 && h1 === h0 && resumed !== null && resumed <= 5500 && later > h1 + 1, JSON.stringify({ before, h0, h1, resumed, later }));
    return `visible: ${before} in 6s; hidden 12s: ${h1 - h0}; resumed after ${resumed}ms; still polling (${later - h1} more in ~6s)`;
  });

  await test('DEVICE_GONE on the first play to the found speaker → one retry after ~1.5s → plays, toast', async () => {
    const { page: p } = await signedIn(browser, 'phone', { sink, label: 'gone' });
    await playNeedsDevice(p); await tapFind(p);
    await p.evaluate(async (id) => {
      const { transport } = await import(new URL('js/transport.js', location.href).href);
      const orig = transport.fetch; window.__qaStub = { hits: [] };
      transport.fetch = (url, opts) => {
        const u = String(url);
        if (/\/me\/player\/play/.test(u) && (opts?.method || 'GET') === 'PUT' && u.includes(id)) {
          window.__qaStub.hits.push(Date.now());
          if (window.__qaStub.hits.length === 1) return Promise.resolve(new Response(JSON.stringify({ error: { status: 404, message: 'Device not found' } }), { status: 404, headers: { 'Content-Type': 'application/json' } }));
        }
        return orig(url, opts);
      };
    }, SPK.id);
    await p.evaluate((d) => { window.__shelfMock.addDevice(d); window.__shelfMock.activateDevice(d.id); }, SPK);
    await setHidden(p, false); await p.waitForTimeout(5000);
    const hits = await p.evaluate(() => window.__qaStub.hits); const s = await st(p); const t = await toastTxt(p);
    await p.context().close();
    const gap = hits.length >= 2 ? hits[1] - hits[0] : null;
    assert(hits.length === 2 && gap >= 1400 && s.player.deviceId === SPK.id && s.player.playing && /Playing on Bedroom speaker/.test(t) && !/didn’t respond/.test(t), JSON.stringify({ hits: hits.length, gap, dev: s.player.deviceId, t }));
    return `2 attempts, ${gap}ms apart; played; toast "${t.replace(/\n/g, ' ')}"`;
  });

  await test('No console errors or warnings across t17', async () => {
    assert(!sink.length, JSON.stringify(sink.slice(0, 6)));
    return '0';
  });

  await browser.close();
  summary();
})();
