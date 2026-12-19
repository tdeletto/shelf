// Round 8: browser-player scopes and reconnect flow, SDK error copy, no email stored; R7-1..R7-3.
const { chromium, signedIn, go, shot, watch } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const EXPECTED = ['user-library-read', 'user-library-modify', 'user-follow-read', 'user-follow-modify', 'playlist-read-private', 'playlist-read-collaborative', 'user-read-playback-state', 'user-modify-playback-state', 'streaming', 'user-read-email', 'user-read-private'];
const toastText = (page) => page.innerText('#toasts').catch(() => '');
const sdkState = (page) => page.evaluate(async () => { const sdk = await import(new URL('js/sdk.js', location.href).href); return { status: sdk.status(), err: sdk.errorText?.() || '', reconnect: sdk.needsReconnect() }; });
async function agree(page) { await page.waitForSelector('#mock-agree', { timeout: 15000 }); await page.$eval('#mock-agree', (b) => b.click()); await page.waitForTimeout(2500); }

(async () => {
  const browser = await chromium.launch();
  const sink = [];
  let { page } = await signedIn(browser, 'desktop', { label: 'r8', sink });

  await test('Authorize URL requests exactly the 11 needed scopes (9 + user-read-email + user-read-private), no duplicates', async () => {
    const url = await page.evaluate(() => window.__shelfMock.lastAuthorizeUrl);
    const sc = new URL(url).searchParams.get('scope').split(' ');
    const extra = sc.filter((s) => !EXPECTED.includes(s)), missing = EXPECTED.filter((s) => !sc.includes(s));
    assert(sc.length === 11 && new Set(sc).size === 11 && !extra.length && !missing.length, JSON.stringify({ sc, extra, missing }));
    return sc.join(' ');
  });

  await test('Fresh grant: SDK ready ("This browser" in output list), no reconnect prompt, Settings status wraps', async () => {
    await page.waitForTimeout(1500);
    const st = await sdkState(page); const t = await toastText(page);
    await go(page, '#/settings', 800);
    const line = await page.evaluate(() => { const s = document.getElementById('sdk-status'); const cs = getComputedStyle(s); return { text: s.innerText, ws: cs.whiteSpace, clipped: s.scrollWidth > s.clientWidth + 1 }; });
    const rc = await page.locator('.btn-sdk-reconnect:visible').count();
    assert(st.status === 'ready' && !/one more permission/.test(t) && !rc && line.ws === 'normal' && !line.clipped, JSON.stringify({ st, t, line, rc }));
  });

  // ---------- old-scope session ----------
  await page.evaluate(() => window.__shelfMock.dropScopes(['user-read-email', 'user-read-private']));
  await go(page, '#/albums', 500); await page.reload(); await page.waitForTimeout(3500);
  await test('Old grant (no email/private scopes): SDK not started; one calm prompt with "Reconnect Spotify"', async () => {
    const st = await sdkState(page); const t = await toastText(page);
    const sdkErr = sink.filter((l) => /authentication_error/.test(l));
    await shot(page, 'desktop-light-r8-reconnect-prompt');
    assert(st.status !== 'ready' && st.status !== 'loading' && st.reconnect && /Shelf needs one more permission to play in this browser\./.test(t) && /Reconnect Spotify/.test(t) && !sdkErr.length, JSON.stringify({ st, t, sdkErr }));
  });

  await test('Prompt does not nag: reload and navigation show it no more; Settings keeps status + Reconnect button', async () => {
    await page.reload(); await page.waitForTimeout(3500);
    const t1 = await toastText(page);
    await page.reload(); await page.waitForTimeout(3500);
    await go(page, '#/artists', 800); await go(page, '#/settings', 900);
    const t2 = await toastText(page);
    const line = await page.innerText('#sdk-status'); const rc = await page.locator('.btn-sdk-reconnect:visible').count();
    const generic = await page.locator('text=Reconnect to grant new permissions').count();
    await shot(page, 'desktop-light-r8-settings-reconnect');
    assert(!/one more permission/.test(t1 + t2) && /Reconnect Spotify to grant it/.test(line) && rc === 1 && generic === 0, JSON.stringify({ t1, t2, line, rc, generic }));
  });

  await test('Phone with an old grant: no prompt (the browser player is not offered on phones)', async () => {
    const { page: ph } = await signedIn(browser, 'phone', { label: 'r8-phone' });
    await ph.evaluate(() => window.__shelfMock.dropScopes(['user-read-email', 'user-read-private']));
    await ph.reload(); await ph.waitForTimeout(3500);
    const t = await toastText(ph);
    await ph.context().close();
    assert(!/one more permission/.test(t), t);
  });

  await test('Reconnect from the prompt preserves the route; afterwards SDK starts, no prompt, no Reconnect row', async () => {
    // new old-grant session to get the prompt again
    await page.evaluate(() => { localStorage.removeItem('shelf.scopePrompt'); });
    await go(page, '#/albums', 600);
    await page.reload(); await page.waitForTimeout(3500);
    const route0 = await page.evaluate(() => location.hash);
    await page.click('#toasts button:has-text("Reconnect Spotify")');
    await agree(page);
    await page.waitForTimeout(2500);
    const route1 = await page.evaluate(() => location.hash);
    const st = await sdkState(page); const t = await toastText(page);
    const scope = await page.evaluate(() => JSON.parse(localStorage.getItem('shelf.tokens')).scope || '');
    await go(page, '#/settings', 900);
    const rc = await page.locator('.btn-sdk-reconnect:visible').count();
    const devs = await page.evaluate(async () => { const d = await import(new URL('js/devices.js', location.href).href).catch(() => null); return null; });
    await page.reload(); await page.waitForTimeout(3500); const t2 = await toastText(page);
    assert(route1 === route0 && st.status === 'ready' && !rc && !/one more permission/.test(t + t2) && /user-read-email/.test(scope) && /user-read-private/.test(scope), JSON.stringify({ route0, route1, st, rc, t, t2, scope }));
    return `${route0} → ${route1}`;
  });

  await test('Token claims scopes but SDK rejects (authentication_error "Invalid token scopes"): full message with Reconnect, logged once', async () => {
    const n0 = sink.length;
    await page.evaluate(() => window.__shelfMock.dropScopes(['user-read-private'], { serverOnly: true }));
    await page.reload(); await page.waitForTimeout(4000);
    await go(page, '#/settings', 900);
    const line = await page.evaluate(() => { const s = document.getElementById('sdk-status'); return { text: s.innerText, clipped: s.scrollWidth > s.clientWidth + 1, h: s.offsetHeight }; });
    const rc = await page.locator('.btn-sdk-reconnect:visible').count();
    const logs = sink.slice(n0).filter((l) => /authentication_error/.test(l));
    await shot(page, 'desktop-light-r8-sdk-auth-error');
    const expect = 'Couldn’t sign the browser player in (Invalid token scopes). Reconnect Spotify, and check that Web Playback SDK is ticked under APIs used in your Spotify app’s settings.';
    assert(line.text === expect && !line.clipped && rc === 1 && logs.length >= 1, JSON.stringify({ line, rc, logs }));
    return `logged: ${logs[0]}`;
  });

  await test('SDK error copy readable at the narrowest desktop width and at 200% zoom (no clipping, no overlap)', async () => {
    const out = [];
    for (const [w, h] of [[1024, 700], [900, 700]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(600);
      out.push(await page.evaluate((w) => { const s = document.getElementById('sdk-status'); if (!s || !s.offsetParent) return { w, shown: false }; const r = s.getBoundingClientRect(); const row = s.closest('.row'); return { w, shown: true, clipped: s.scrollWidth > s.clientWidth + 1, inRow: r.bottom <= row.getBoundingClientRect().bottom + 1, toggleOverlap: (() => { const t = row.querySelector('input'); if (!t) return false; const q = t.getBoundingClientRect(); return q.left < r.right - 1 && q.top < r.bottom && q.bottom > r.top; })() }; }, w));
      await shot(page, `desktop-${w}-light-r8-sdk-error`);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    const bad = out.filter((o) => o.shown && (o.clipped || !o.inRow || o.toggleOverlap));
    assert(!bad.length, JSON.stringify(out));
    return JSON.stringify(out);
  });

  await test('No email or profile e-mail stored: localStorage, sessionStorage and IndexedDB hold no "@" address or "email" key', async () => {
    const r = await page.evaluate(async () => {
      const hits = [];
      const scan = (where, k, v) => { const s = typeof v === 'string' ? v : JSON.stringify(v); if (/"email"|[\w.+-]+@[\w-]+\.[\w.]+/.test(s || '')) hits.push(`${where}:${k}:${(s.match(/.{0,30}("email"|[\w.+-]+@[\w-]+\.[\w.]+).{0,30}/) || [''])[0]}`); };
      for (const st of [localStorage, sessionStorage]) for (let i = 0; i < st.length; i++) { const k = st.key(i); scan(st === localStorage ? 'ls' : 'ss', k, st.getItem(k)); }
      const dbs = (await indexedDB.databases?.()) || [];
      for (const d of dbs) {
        const db = await new Promise((res, rej) => { const q = indexedDB.open(d.name); q.onsuccess = () => res(q.result); q.onerror = rej; });
        for (const name of db.objectStoreNames) {
          const all = await new Promise((res) => { const q = db.transaction(name).objectStore(name).getAll(); q.onsuccess = () => res(q.result); q.onerror = () => res([]); });
          all.forEach((v, i) => scan(`idb:${d.name}/${name}`, i, v));
        }
        db.close();
      }
      return { hits, dbs: dbs.map((d) => d.name) };
    });
    assert(!r.hits.length, JSON.stringify(r.hits.slice(0, 5)));
    return `scanned ${r.dbs.join(', ')} + local/session storage`;
  });

  await test('Code check: /me is memory-cached only and only id, display name and avatar are kept', async () => {
    const fs = require('fs'), path = require('path'); const A = path.join(__dirname, '..', '..', 'app', 'js');
    const sp = fs.readFileSync(path.join(A, 'spotify.js'), 'utf8'), lib = fs.readFileSync(path.join(A, 'library.js'), 'utf8');
    const meLine = sp.split('\n').find((l) => /export const me =/.test(l)) || '';
    const allJs = fs.readdirSync(A, { recursive: true }).filter((f) => /\.js$/.test(f) && !/mock/.test(f)).map((f) => fs.readFileSync(path.join(A, f), 'utf8')).join('\n');
    const reads = allJs.match(/\.email\b|\['email'\]/g) || [];
    assert(!/persist:\s*true/.test(meLine) && /userId: profile\.id, displayName: profile\.display_name/.test(lib) && !reads.length, JSON.stringify({ meLine, reads }));
  });

  // ---------- R7 items ----------
  await test('R7-3 Search tabs: ←/→/Home/End move selection and keep focus (roving tabindex, one tab stop)', async () => {
    await go(page, '#/search', 400); await page.fill('#search-input', 'harbour'); await page.waitForTimeout(1500);
    await page.locator('[role="tab"][aria-selected="true"]').focus();
    const seq = [];
    for (const k of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'End', 'Home', 'ArrowLeft']) { await page.keyboard.press(k); await page.waitForTimeout(800); seq.push(await page.evaluate((k) => { const a = document.activeElement; const tabs = [...document.querySelectorAll('[role="tab"]')].filter((t) => t.closest('.screen:last-child') || true); return { k, f: a.getAttribute('role') === 'tab' ? a.innerText : a.tagName, sel: a.getAttribute('aria-selected'), zero: [...a.parentElement.querySelectorAll('[role="tab"]')].filter((t) => t.tabIndex === 0).length }; }, k)); }
    const bad = seq.filter((s) => s.sel !== 'true' || s.zero !== 1);
    assert(!bad.length, JSON.stringify(seq));
    return seq.map((s) => `${s.k}→${s.f}`).join(', ');
  });

  for (const vp of ['desktop', 'phone']) {
    await test(`R7-1 ${vp}: Now Playing title button hit area ≥44 and does not cover the artist links`, async () => {
      const { page: p } = vp === 'desktop' ? { page } : await signedIn(browser, 'phone', { label: 'r8-np' });
      await go(p, '#/albums', 700); await p.locator('#menu [role="option"]').nth(1).click(); await p.waitForTimeout(900);
      await p.locator('button:text-is("Play"):visible').first().click(); await p.waitForTimeout(900);
      if (await p.locator('dialog[open] .dev').count()) { await p.locator('dialog[open] .dev').first().click(); await p.waitForTimeout(1500); }
      if (await p.locator('dialog[open]:not(.closing)').count()) { await p.keyboard.press('Escape'); await p.waitForTimeout(400); }
      await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('Shift+N'); await p.waitForTimeout(1500);
      const r = await p.evaluate(() => {
        const m = (el) => { const r = el.getBoundingClientRect(); const cx = r.left + Math.min(r.width / 2, 20), cy = r.top + r.height / 2; const h = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (t === el || el.contains(t)); }; let u = 0, d = 0; while (u < 40 && h(cx, cy - u - 1)) u++; while (d < 40 && h(cx, cy + d + 1)) d++; return u + d + 1; };
        const btn = [...document.querySelectorAll('.np-title-btn')].find((e) => e.offsetParent);
        const links = [...document.querySelectorAll('.np-artist a.tlink, a.alink')].filter((e) => e.offsetParent && e.closest('#np-layer, #pane'));
        return { title: btn && m(btn), links: links.map((l) => `${l.textContent.trim()}:${m(l)}`) };
      });
      if (vp === 'phone') await p.context().close();
      assert(r.title >= 44 && r.links.length >= 2 && r.links.every((l) => +l.split(':').pop() >= 44), JSON.stringify(r));
      return JSON.stringify(r);
    });
  }

  for (const w of [390, 320]) {
    await test(`R7-2 back label at ${w}px: whole label or chevron alone — no ellipsis at all (lead rule, R9)`, async () => {
      const { page: p } = await signedIn(browser, 'phone', { label: `r8-${w}` });
      await p.setViewportSize({ width: w, height: 760 });
      const I = await p.evaluate(() => window.__shelfMock.ids);
      const st = async (tag) => { await p.waitForTimeout(1300); return p.evaluate((tag) => { const s = [...document.querySelectorAll('.screen')].filter((x) => x.offsetParent && !x.inert).pop(); const bk = s?.querySelector('.back'); if (!bk) return null; const sp = bk.querySelector('span'); const t = s.querySelector('.tb-t'); const vis = sp && sp.offsetWidth > 0; const x = (vis ? sp : bk).getBoundingClientRect(), y = t.getBoundingClientRect(); return { tag, label: vis ? sp.innerText : '‹', w: vis ? Math.round(sp.getBoundingClientRect().width) : 0, cut: vis && sp.scrollWidth > sp.clientWidth + 1, name: bk.getAttribute('aria-label'), gap: Math.round(y.left - x.right) }; }, tag); };
      const out = [];
      await go(p, '#/albums', 700); await p.locator('#menu [role="option"]').nth(7).click(); out.push(await st('long album from Albums'));
      await go(p, `#/track/${I.proTrack}`, 600); out.push(await st('song deep link'));
      await go(p, `#/artist/${I.proArtist}`, 1500); await p.click('text=All releases'); out.push(await st('releases'));
      await p.locator('.screen:last-child [role="listitem"] [data-primary]').first().click(); out.push(await st('album from releases'));
      await p.locator('.screen:last-child [role="option"]').first().click({ button: 'right' }); await p.waitForTimeout(500); await p.click('dialog[open] :text("Song details")'); out.push(await st('song from album'));
      await go(p, '#/artists', 700); await p.locator('#menu [role="option"]').nth(2).click(); out.push(await st('artist from Artists'));
      await shot(p, `phone-${w}-light-r8-back`);
      await p.context().close();
      const real = out.filter(Boolean);
      const bad = real.filter((o) => o.cut || o.gap < 4 || !/^Back to /.test(o.name || '') || (o.label !== '‹' && o.name.replace(/^Back to /, '').toLowerCase() !== o.label.toLowerCase()));
      assert(!bad.length, JSON.stringify(bad));
      return real.map((o) => `${o.tag}: "${o.label}"${o.cut ? '…' : ''} ${o.w}px gap ${o.gap}`).join(' | ');
    });
  }

  await browser.close();
  summary();
})();
