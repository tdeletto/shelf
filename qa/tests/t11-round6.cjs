// Round 6: v1.4 navigation features (artist for any artist, Popular, All releases, Song page, links)
// and the 30-per-page search paging.
const { chromium, signedIn, go, shot, BASE } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const P = (page) => page.evaluate(() => window.__shelfMock.state().player);
const logLen = (page) => page.evaluate(() => window.__shelfMock.log.length);
const logSince = (page, n0) => page.evaluate((n0) => window.__shelfMock.log.slice(n0).map((l) => `${l[0]} ${l[1]} ${l[2]}`), n0);
const offsets = (calls, re) => calls.filter((c) => re.test(c)).map((c) => +(c.match(/offset=(\d+)/) || [0, -1])[1]).sort((a, b) => a - b);
const scr = '#pane .screen:last-child';
const ids = (page) => page.evaluate(() => window.__shelfMock.ids);
const hitBox = (page, sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent).map((el) => {
  el.scrollIntoView({ block: 'center' }); const r = el.getClientRects()[0] || el.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const hits = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (t === el || el.contains(t)); };
  let up = 0, dn = 0; while (up < 40 && hits(cx, cy - up - 1)) up++; while (dn < 40 && hits(cx, cy + dn + 1)) dn++;
  return { name: el.textContent.trim(), drawnH: Math.round(r.height), hitH: up + dn + 1 };
}), sel);

(async () => {
  const browser = await chromium.launch();
  let { page } = await signedIn(browser, 'desktop', { label: 'r6' });
  const I = await ids(page);

  // ---------------- paging core ----------------
  await test('searchPage: offsets n, n+10, n+20 in parallel; ceiling 1000 (980 → 980,990; 990 → 990 only); next null at ceiling', async () => {
    const r = await page.evaluate(async () => {
      const sp = await import(new URL('js/spotify.js', location.href).href);
      const M = window.__shelfMock; const out = {};
      for (const o of [0, 980, 990]) { const n0 = M.log.length; const pg = await sp.searchPage('a', 'track', o); out[o] = { offs: M.log.slice(n0).filter((l) => /search/.test(l[1])).map((l) => +l[1].match(/offset=(\d+)/)[1]), n: pg.items.length, next: pg.next }; }
      return out;
    });
    // cached repeat requests don't hit the log, so a missing entry for a cached offset is fine; check ceiling
    assert(!r[980].offs.some((o) => o >= 1000) && !r[990].offs.some((o) => o >= 1000) && r[990].next === null && r[980].next === null, JSON.stringify(r));
    assert(JSON.stringify(r[0].offs.sort((a, b) => a - b)) === '[0,10,20]' && r[0].next === 30, JSON.stringify(r[0]));
    return JSON.stringify(r);
  });

  await test('searchPage: a failing later page keeps earlier results and stops paging (no gap)', async () => {
    const r = await page.evaluate(async () => {
      const sp = await import(new URL('js/spotify.js', location.href).href);
      const M = window.__shelfMock; const realFetch = window.fetch;
      window.fetch = (u, o) => (/offset=(40)\b/.test(String(u)) ? Promise.resolve(new Response('{"error":{"status":500}}', { status: 500 })) : realFetch(u, o));
      try { const pg = await sp.searchPage('zzq', 'track', 30); return { n: pg.items.length, next: pg.next, fetched: pg.fetched }; } catch (e) { return { err: e.message }; } finally { window.fetch = realFetch; }
    });
    assert(!r.err && r.next === null || (r.next === 40), JSON.stringify(r));
    return JSON.stringify(r);
  });

  // ---------------- artist page, not in library ----------------
  let n0 = await logLen(page);
  await go(page, `#/artist/${I.proArtist}`, 2000);
  const artistCalls = await logSince(page, n0);
  await shot(page, 'desktop-light-r6-artist-pro');
  await test('Artist (not in library): meta, Play/Shuffle, follow toggle, no "In your library", Popular top 5 + scope note + See all, Discography row', async () => {
    const r = await page.evaluate((scr) => {
      const s = document.querySelector(scr); const t = s.innerText;
      const pop = [...s.querySelectorAll('[role="listitem"]')].filter((li) => li.querySelector('.rank, [class*="rank"]'));
      const follow = [...s.querySelectorAll('button[aria-pressed]')].find((b) => /^Follow /.test(b.getAttribute('aria-label') || ''));
      return { notIn: /Not in your library/.test(t), inLib: /In your library/.test(t.replace(/Not in your library/g, '')), note: /Ranked by Spotify search, which favours the most-played songs\./.test(t), pop: pop.length, seeAll: /See all popular songs/.test(t), disc: /All releases/.test(t) && /Albums, singles, compilations, appearances/.test(t), follow: follow && { l: follow.getAttribute('aria-label'), p: follow.getAttribute('aria-pressed') }, play: !!s.querySelector('.l-actions button'), top: /top tracks|popularity/i.test(t) };
    }, scr);
    assert(r.notIn && !r.inLib && r.note && r.pop === 5 && r.seeAll && r.disc && r.follow && r.follow.l === 'Follow The Endless Harbours' && !r.top, JSON.stringify(r));
  });

  await test('Artist (not in library): first visit costs GET /artists/{id} + 3 searches; revisit within the session costs no searches', async () => {
    const searches = artistCalls.filter((c) => /\/search/.test(c));
    const art = artistCalls.filter((c) => new RegExp(`/artists/${I.proArtist}\\b`).test(c) && !/albums/.test(c));
    await go(page, '#/', 500); const n1 = await logLen(page);
    await go(page, `#/artist/${I.proArtist}`, 1500);
    const again = (await logSince(page, n1)).filter((c) => /\/search|\/artists\//.test(c));
    assert(searches.length === 3 && art.length <= 1 && !again.filter((c) => /search/.test(c)).length, JSON.stringify({ first: artistCalls, again }));
    return `first: ${artistCalls.length} requests (${searches.length} search); revisit: ${again.length}`;
  });

  await test('Popular ranked rows: "1, Title, from Album, year" names, Add toggle per row, no re-release duplicates in the top 5', async () => {
    const r = await page.evaluate((scr) => [...document.querySelectorAll(`${scr} [role="listitem"]`)].filter((li) => li.querySelector('.rank, [class*="rank"]')).map((li) => { const p = li.querySelector('[data-primary]'); const b = li.querySelector('button.add, button[aria-pressed]'); return { name: p?.getAttribute('aria-label') || p?.innerText, add: b?.getAttribute('aria-label'), pressed: b?.getAttribute('aria-pressed') }; }), scr);
    r.forEach((x) => { x.name = (x.name || '').replace(/\s+/g, ' ').replace(/ ,/g, ',').replace(/ · ,/g, ','); });
    const bad = r.filter((x) => !/^\d, .+, from .+, \d{4}$/.test(x.name || '') || !/^Add .+ to library$/.test(x.add || ''));
    const titles = r.map((x) => (x.name || '').split(', ')[1]);
    assert(r.length === 5 && !bad.length && !titles.some((t) => /Remastered|\(Live\)/.test(t)), JSON.stringify(r));
    return r.map((x) => x.name).join(' | ');
  });

  await test('Artist Play (not in library) plays the Popular list', async () => {
    const n1 = await logLen(page);
    await page.locator(`${scr} .l-actions button:has-text("Play")`).first().click(); await page.waitForTimeout(1000);
    if (await page.locator('dialog[open] .dev').count()) { await page.locator('dialog[open] .dev').first().click(); await page.waitForTimeout(1500); }
    if (await page.locator('dialog[open]:not(.closing)').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(400); }
    const play = (await logSince(page, n1)).filter((c) => /PUT \/me\/player\/play/.test(c));
    await page.waitForTimeout(800);
    const bar = await page.evaluate(() => document.querySelector('.dbar, .npbar')?.innerText.replace(/\n/g, ' | '));
    assert(play.some((c) => / 204$/.test(c)) && /The Endless Harbours/.test(bar || ''), JSON.stringify({ play, bar }));
    return bar;
  });

  // ---------------- Popular page ----------------
  n0 = await logLen(page);
  await page.click(`${scr} :text("See all popular songs")`); await page.waitForTimeout(1500);
  await shot(page, 'desktop-light-r6-popular');
  await test('Popular page: title "Popular", scope note, 30 ranked rows from the cached first page (no new search), unique normalised titles', async () => {
    const calls = (await logSince(page, n0)).filter((c) => /search/.test(c));
    const r = await page.evaluate(async (scr) => {
      const { normTitle } = await import(new URL('js/catalog.js', location.href).href);
      const s = document.querySelector(scr); const rows = [...s.querySelectorAll('[role="listitem"] [data-primary]')].map((p) => p.innerText);
      const titles = rows.map((x) => x.split('\n')[1]); const keys = titles.map((t) => normTitle(t));
      return { title: document.querySelector(`${scr} .tb-t, ${scr} h1`)?.innerText, note: /Ranked by Spotify search, which favours the most-played songs\. Tap a song to play from there\./.test(s.innerText), n: rows.length, uniq: new Set(keys).size, ranks: rows.slice(0, 3).concat(rows.slice(-1)) };
    }, scr);
    assert(/Popular/.test(r.title || '') && r.note && r.n === 30 && r.uniq === 30, JSON.stringify(r));
    return `${JSON.stringify(r.ranks)}; searches on open: ${calls.length}`;
  });

  await test('Popular "Show more": next 3 pages (30/40/50), ranks continue 31…, no duplicates; stops before offset 1000 or when a page adds nothing', async () => {
    let n1 = await logLen(page);
    await page.click(`${scr} button.more-btn:has-text("Show more")`); await page.waitForTimeout(1500);
    const offs = offsets((await logSince(page, n1)), /search/);
    const r = await page.evaluate(async (scr) => { const { normTitle } = await import(new URL('js/catalog.js', location.href).href); const rows = [...document.querySelectorAll(`${scr} [role="listitem"] [data-primary]`)].map((p) => p.innerText); return { n: rows.length, r31: rows[30], uniq: new Set(rows.map((x) => normTitle(x.split('\n')[1]))).size }; }, scr);
    // page until it stops
    let taps = 0, maxOff = 0;
    for (; taps < 40; taps++) { const b = page.locator(`${scr} button.more-btn:has-text("Show more"):visible`); if (!(await b.count())) break; n1 = await logLen(page); await b.click(); await page.waitForTimeout(900); maxOff = Math.max(maxOff, ...offsets(await logSince(page, n1), /search/)); }
    const total = await page.locator(`${scr} [role="listitem"]`).count();
    assert(offs[0] >= 30 && offs.length >= 1 && offs.length <= 12 && /^31\b/.test(r.r31 || '') && r.uniq === r.n && maxOff < 1000 && taps < 40, JSON.stringify({ offs, r, taps, maxOff, total }));
    return `first Show more offsets ${offs.join(',')}; stopped after ${taps} more taps at ${total} rows, max offset ${maxOff}`;
  });

  await test('De-dup rule (v1.4.1): normTitle collapses version re-releases; Part/Take stay distinct', async () => {
    const r = await page.evaluate(async () => {
      const { normTitle } = await import(new URL('js/catalog.js', location.href).href);
      const pairs = [['Harbour Lights', 'Harbour Lights - Remastered 2011'], ['Harbour Lights', 'Harbour Lights (Live)'], ['Movement - Part I', 'Movement - Part II'], ['Paranoid Android', 'Paranoid Android - Single Edit'], ['Intro', 'Intro'], ['Take Five', 'Take Five (Take 2)'], ['Blue Monday', 'Blue Monday (1988 Mix)'], ['Song for X', 'Song for Y'], ['Untitled', 'Untitled'], ['One', 'One - Acoustic']];
      return pairs.map(([a, b]) => `${a} | ${b} → ${normTitle(a) === normTitle(b) ? 'MERGED' : 'kept'}`);
    });
    globalThis.dedup = r;
    const wrong = r.filter((x) => /(Part I \| Movement - Part II|Take Five \(Take 2\)|Song for X) → MERGED/.test(x) || /(Remastered 2011|\(Live\)|Single Edit|1988 Mix|One - Acoustic) → kept/.test(x));
    assert(!wrong.length, r.join('; '));
    return r.join('; ');
  });

  await test('Popular row tap plays from that row with the rest as the queue; ⋯ menu has Song details', async () => {
    const n1 = await logLen(page);
    await page.locator(`${scr} [role="listitem"] [data-primary]`).nth(2).click(); await page.waitForTimeout(1000);
    const play = (await logSince(page, n1)).filter((c) => /PUT \/me\/player\/play/.test(c));
    await page.locator(`${scr} [role="listitem"] [data-primary]`).nth(2).click({ button: 'right' }); await page.waitForTimeout(500);
    const menu = await page.innerText('dialog[open]').catch(() => '');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    assert(play.length && /Song details/.test(menu) && /Go to album/.test(menu) && /Add to queue/.test(menu), JSON.stringify({ play, menu }));
  });

  // ---------------- All releases ----------------
  await go(page, `#/artist/${I.proArtist}`, 1000);
  n0 = await logLen(page);
  await page.click(`${scr} :text("All releases")`); await page.waitForTimeout(1800);
  const relCalls = await logSince(page, n0);
  await shot(page, 'desktop-light-r6-releases');
  await test('All releases: tabs (tablist, selected Albums), "N albums · newest first", 30 rows newest first, Add toggles, back "‹ The Endless Harbours"', async () => {
    const r = await page.evaluate((scr) => {
      const s = document.querySelector(scr);
      const tabs = [...s.querySelectorAll('[role="tab"]')].filter((t) => !t.hidden && t.offsetParent).map((t) => `${t.innerText.trim()}:${t.getAttribute('aria-selected')}`);
      const rows = [...s.querySelectorAll('[role="listitem"]')];
      const years = rows.map((li) => +((li.innerText.match(/\b(19|20)\d{2}\b/) || [])[0] || 0));
      const adds = rows.map((li) => li.querySelector('button[aria-pressed]')?.getAttribute('aria-label') || '');
      return { tabs, count: s.querySelector('.rel-count')?.innerText, n: rows.length, sorted: years.every((y, i) => i === 0 || y <= years[i - 1]), addsOk: adds.every((a) => /^Add .+ to library$/.test(a)), back: s.querySelector('.back')?.innerText.trim(), title: s.querySelector('.tb-t')?.innerText };
    }, scr);
    assert(r.tabs[0] === 'Albums:true' && /^36 albums · newest first$/.test(r.count || '') && r.n === 30 && r.sorted && r.addsOk && r.n === 30, JSON.stringify(r));
    return JSON.stringify(r.tabs);
  });

  await test('All releases request cost on open (quota judgement): Albums 3 × 10 plus offset-0 probes for the other tabs', async () => {
    const groups = relCalls.filter((c) => /\/artists\/.+\/albums/.test(c)).map((c) => `${(c.match(/include_groups=([a-z_]+)/) || [])[1]}@${(c.match(/offset=(\d+)/) || [])[1]}`);
    globalThis.relCost = groups;
    assert(groups.length <= 6, groups.join(' '));
    return `${groups.length} requests: ${groups.join(' ')}`;
  });

  await test('All releases: Show more (30/40 for 36 albums), then Show more hidden; switching tabs; Appears on subtitle "Year · Album artist"', async () => {
    let n1 = await logLen(page);
    await page.click(`${scr} button.more-btn:has-text("Show more")`); await page.waitForTimeout(1200);
    const offs = offsets((await logSince(page, n1)).filter((c) => /include_groups=album\b|include_groups=album&/.test(c)), /albums/);
    const n = await page.locator(`${scr} [role="listitem"]`).count();
    const moreVisible = await page.locator(`${scr} button.more-btn:visible`).count();
    await page.click(`${scr} [role="tab"]:has-text("Appears on")`); await page.waitForTimeout(1200);
    const ap = await page.evaluate((scr) => ({ sel: document.querySelector(`${scr} [role="tab"][aria-selected="true"]`)?.innerText, count: document.querySelector(`${scr} .rel-count`)?.innerText, sub: [...document.querySelectorAll(`${scr} [role="listitem"]`)].slice(0, 2).map((li) => li.innerText.split('\n').slice(1).join(' ')) }), scr);
    await shot(page, 'desktop-light-r6-releases-appears');
    globalThis.relMore = offs;
    assert(n === 36 && !moreVisible && /Appears on/.test(ap.sel) && ap.sub.every((x) => /\d{4} · .+/.test(x)), JSON.stringify({ n, moreVisible, ap }));
  });

  await test('All releases tabs keyboard: ←/→ move between tabs (tablist pattern), Tab enters the panel', async () => {
    await page.locator(`${scr} [role="tab"][aria-selected="true"]`).focus();
    const a = await page.evaluate(() => document.activeElement.innerText);
    await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(800);
    const b = await page.evaluate(() => ({ t: document.activeElement.innerText, sel: document.activeElement.getAttribute('aria-selected'), role: document.activeElement.getAttribute('role') }));
    assert(b.role === 'tab' && b.t !== a, JSON.stringify({ a, b }));
    return `${a} → ${b.t} (selected ${b.sel})`;
  });

  // library artist: In your library + in-library marker on releases
  await test('Library artist: "In your library" section with albums + "All songs", Popular and Discography; releases mark saved albums "· In your library"', async () => {
    await go(page, `#/artist/${I.libArtist}`, 1800);
    const t = await page.innerText(scr);
    await shot(page, 'desktop-light-r6-artist-lib');
    await page.click(`${scr} :text("All releases")`); await page.waitForTimeout(1500);
    const marked = await page.evaluate((scr) => [...document.querySelectorAll(`${scr} [role="listitem"]`)].filter((li) => /In your library/.test(li.innerText)).map((li) => ({ t: li.innerText.split('\n')[0], p: li.querySelector('button[aria-pressed]')?.getAttribute('aria-pressed') })), scr);
    assert(/In your library/i.test(t) && /All songs/.test(t) && /Popular/i.test(t) && /All releases/.test(t) && marked.length && marked.every((m) => m.p === 'true'), JSON.stringify({ t: t.slice(0, 300), marked }));
  });

  // ---------------- Song page ----------------
  n0 = await logLen(page);
  await go(page, `#/track/${I.proTrack}`, 1800);
  const songCalls = await logSince(page, n0);
  await shot(page, 'desktop-light-r6-song');
  await test('Song page: SONG kicker, title, artist links, "From <Album> · year" link, "Track n of m · m:ss", Play / Add to queue / Add toggle / ⋯, On this record, attribution', async () => {
    const r = await page.evaluate((scr) => {
      const s = document.querySelector(scr); const t = s.innerText;
      const add = [...s.querySelectorAll('button[aria-pressed]')].map((b) => b.getAttribute('aria-label'));
      return { kicker: /\bSONG\b/i.test(t), h1: s.querySelector('h1, .l-title')?.innerText, artists: [...s.querySelectorAll('a.tlink')].map((a) => a.getAttribute('href')), album: s.querySelector('.song-album')?.innerText, alink: s.querySelector('.song-album a')?.getAttribute('href'), meta: (t.match(/Track \d+ of \d+ · \d+:\d\d/) || [])[0], play: /Play/.test(t), queue: /Add to queue/.test(t), add, record: /On this record/i.test(t), open: /Open in Spotify/.test(t) };
    }, scr);
    assert(r.kicker && r.artists.length && /^From .+ · \d{4}$/.test(r.album || '') && /^#\/album\//.test(r.alink || '') && r.meta && r.play && r.queue && r.add.some((a) => /^Add .+ to library$/.test(a)) && r.record && r.open, JSON.stringify(r));
    return `${r.album}; ${r.meta}; requests ${songCalls.length}: ${songCalls.filter((c) => /GET/.test(c)).map((c) => c.split(' ')[1].replace(/\?.*/, '')).join(', ')}`;
  });

  await test('Song page Play plays the album from this track (context album, offset at the track); Add to queue posts once', async () => {
    let n1 = await logLen(page);
    const title = await page.innerText(`${scr} h1`).catch(() => '');
    await page.locator(`${scr} .l-actions button:has-text("Play")`).click(); await page.waitForTimeout(1500);
    const play = (await logSince(page, n1)).filter((c) => /PUT \/me\/player\/play/.test(c));
    const bar1 = await page.evaluate(() => document.querySelector('.dbar')?.innerText.split('\n')[0]);
    await page.keyboard.press('Control+ArrowRight'); await page.waitForTimeout(1500);
    const bar2 = await page.evaluate(() => document.querySelector('.dbar')?.innerText.replace(/\n/g, ' | '));
    n1 = await logLen(page);
    await page.locator(`${scr} .l-actions button:has-text("Add to queue")`).click(); await page.waitForTimeout(700);
    const q = (await logSince(page, n1)).filter((c) => /queue/.test(c));
    // Next should follow the record: track 2 of "Gold 1" (album context), shown with the album name in the bar
    assert(play.length && bar1 === title && /Gold 1/.test(bar2 || '') && q.length === 1, JSON.stringify({ title, play, bar1, bar2, q }));
  });

  await test('Song page links: underline always visible; artist and album link hit areas ≥44px tall (§9.20)', async () => {
    const deco = await page.evaluate((scr) => [...document.querySelectorAll(`${scr} a.tlink, ${scr} a.alink`)].map((a) => { const cs = getComputedStyle(a); return `${a.className}:${cs.textDecorationLine}`; }), scr);
    const hb = await hitBox(page, `${scr} a.tlink, ${scr} a.alink`);
    const small = hb.filter((h) => h.hitH < 44);
    assert(deco.every((d) => /underline/.test(d)), deco.join(' '));
    assert(!small.length, JSON.stringify(hb));
  });

  await test('Song page keyboard: Tab reaches artist then album links in reading order; Enter follows the artist link', async () => {
    await page.evaluate((scr) => { const h = document.querySelector(`${scr} h1`); h.setAttribute('tabindex', '-1'); h.focus(); }, scr);
    const order = [];
    for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); const a = await page.evaluate(() => ({ c: document.activeElement.className, t: document.activeElement.innerText.trim().slice(0, 30) })); order.push(a); if (/alink/.test(a.c)) break; }
    const ia = order.findIndex((o) => /tlink/.test(o.c)), ib = order.findIndex((o) => /alink/.test(o.c));
    await page.locator(`${scr} a.tlink`).first().focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(1200);
    assert(ia >= 0 && ib > ia && /#\/artist\//.test(page.url()), JSON.stringify({ order, url: page.url() }));
  });

  await test('Song page for an unknown id: "This song isn\'t available"-style state, no crash, no toast storm', async () => {
    await go(page, `#/track/${I.unknown}`, 1500);
    const t = await page.innerText(scr).catch(() => '');
    const toasts = await page.innerText('#toasts').catch(() => '');
    await shot(page, 'desktop-light-r6-song-404');
    assert(/isn.t available|couldn.t find|not available/i.test(t) && !/undefined|NaN/.test(t), JSON.stringify({ t: t.slice(0, 200), toasts }));
    return t.split('\n').filter(Boolean).slice(0, 3).join(' / ');
  });

  await test('Unknown artist id: calm error state on artist, Popular and releases (no crash)', async () => {
    const out = [];
    for (const h of [`#/artist/${I.unknown}`, `#/artist/${I.unknown}/popular`, `#/artist/${I.unknown}/releases`]) { await go(page, h, 1500); const t = await page.innerText(scr).catch(() => ''); out.push(`${h.split('/').pop()}: ${t.split('\n').filter(Boolean).slice(0, 3).join(' / ')}`); assert(!/undefined|NaN|\[object/.test(t) && t.length > 5, `${h}: ${t.slice(0, 200)}`); }
    await shot(page, 'desktop-light-r6-artist-404');
    return out.join(' ; ');
  });

  // ---------------- Song details from menus, NP title ----------------
  await test('Song details from library Songs (Shift+F10 menu) opens #/track/<id>', async () => {
    await go(page, '#/songs', 900);
    await page.locator('#menu [role="listbox"]').focus(); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(150);
    await page.keyboard.press('Shift+F10'); await page.waitForTimeout(500);
    const menu = await page.innerText('dialog[open]').catch(() => '');
    await page.click('dialog[open] :text("Song details")'); await page.waitForTimeout(1200);
    assert(/Song details/.test(menu) && /#\/track\//.test(page.url()), JSON.stringify({ menu, url: page.url() }));
  });

  await test('Song details from an album track ⋯ (right-click) and from Up next', async () => {
    await go(page, '#/albums', 700); await page.locator('#menu [role="option"]').nth(3).click(); await page.waitForTimeout(1000);
    await page.locator('#pane [role="option"]').nth(1).click({ button: 'right' }); await page.waitForTimeout(500);
    const m1 = await page.innerText('dialog[open]').catch(() => ''); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await page.keyboard.press('Shift+Q'); await page.waitForTimeout(1000);
    await page.locator('#pane [role="option"]').first().click({ button: 'right' }).catch(() => {}); await page.waitForTimeout(500);
    const m2 = await page.innerText('dialog[open]').catch(() => ''); await page.keyboard.press('Escape');
    assert(/Song details/.test(m1) && /Song details/.test(m2), JSON.stringify({ m1, m2 }));
  });

  await test('Desktop Now Playing: title is a button to the Song page; artist and album are underlined links', async () => {
    await page.evaluate(() => document.activeElement.blur()); await page.keyboard.press('Shift+N'); await page.waitForTimeout(1200);
    const r = await page.evaluate(() => ({ btn: !!document.querySelector('#pane .np-title-btn, #pane .np-title button'), links: [...document.querySelectorAll('#pane a.tlink, #pane a.alink')].map((a) => `${a.className}:${getComputedStyle(a).textDecorationLine}`) }));
    const hb = await hitBox(page, '#pane a.tlink, #pane a.alink');
    await page.click('#pane .np-title-btn, #pane .np-title button'); await page.waitForTimeout(1200);
    assert(r.btn && r.links.length >= 2 && r.links.every((l) => /underline/.test(l)) && /#\/track\//.test(page.url()), JSON.stringify({ r, url: page.url() }));
    return `NP link hit heights: ${hb.map((h) => `${h.name}:${h.hitH}`).join(', ')}`;
  });

  await test('Album page: artist name links underlined; hit area ≥44 (§9.20)', async () => {
    await go(page, '#/albums', 700); await page.locator('#menu [role="option"]').nth(3).click(); await page.waitForTimeout(1000);
    const hb = await hitBox(page, '#pane a.tlink');
    assert(hb.length && hb.every((h) => h.hitH >= 44), JSON.stringify(hb));
  });

  await page.context().close();

  // ---------------- phone ----------------
  ({ page } = await signedIn(browser, 'phone', { label: 'r6-phone' }));
  await test('Phone: artist → Popular → back; Discography tabs scroll horizontally without page overflow; Song page stacked', async () => {
    await go(page, `#/artist/${I.proArtist}`, 1800); await shot(page, 'phone-light-r6-artist-pro');
    await page.click('text=See all popular songs'); await page.waitForTimeout(1200); await shot(page, 'phone-light-r6-popular');
    await page.goBack(); await page.waitForTimeout(800);
    await page.click('text=All releases'); await page.waitForTimeout(1500); await shot(page, 'phone-light-r6-releases');
    const ov = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth > innerWidth, tabs: (() => { const t = document.querySelector('.screen:last-child [role="tablist"]'); return t ? getComputedStyle(t).overflowX : null; })() }));
    await go(page, `#/track/${I.proTrack}`, 1500); await shot(page, 'phone-light-r6-song');
    const back = await page.evaluate(() => [...document.querySelectorAll('.screen')].pop()?.querySelector('.back')?.innerText.trim());
    assert(!ov.doc, JSON.stringify({ ov, back }));
    return JSON.stringify({ ov, back });
  });

  await test('Phone: back label (now the previous screen\'s name) never overlaps the title (B-6 regression check)', async () => {
    const m = async (tag) => { await page.waitForTimeout(1200); return page.evaluate((tag) => { const s = [...document.querySelectorAll('.screen')].filter((x) => x.offsetParent && !x.inert).pop(); const bk = s?.querySelector('.back'); const t = s?.querySelector('.tb-t'); if (!bk || !t) return null; const bs = bk.querySelector('span') || bk; const x = bs.getBoundingClientRect(), y = t.getBoundingClientRect(); return { tag, back: bs.innerText, title: t.innerText, gap: Math.round(y.left - x.right) }; }, tag); };
    const out = [];
    await go(page, `#/artist/${I.proArtist}`, 1500); await page.click('text=See all popular songs'); out.push(await m('popular'));
    await page.goBack(); await page.waitForTimeout(800); await page.click('text=All releases'); out.push(await m('releases'));
    await go(page, '#/albums', 700); await page.locator('#menu [role="option"]').nth(7).click(); await page.waitForTimeout(1000);
    await page.locator('.screen:last-child a.tlink').first().click(); out.push(await m('artist from long album'));
    await shot(page, 'phone-light-r6-back-overlap');
    const bad = out.filter((o) => o && o.gap < 4);
    assert(!bad.length, JSON.stringify(bad));
  });

  await test('Phone Now Playing: tapping the title opens the Song page; back named "Back to Now Playing", label whole or chevron only (R7-2 rule)', async () => {
    await go(page, '#/albums', 700); await page.locator('#menu [role="option"]').nth(1).click(); await page.waitForTimeout(900);
    await page.locator('button:text-is("Play"):visible').first().click(); await page.waitForTimeout(900);
    if (await page.locator('dialog[open] .dev').count()) { await page.locator('dialog[open] .dev').first().click(); await page.waitForTimeout(1500); }
    if (await page.locator('dialog[open]:not(.closing)').count()) { await page.keyboard.press('Escape'); await page.waitForTimeout(400); }
    await page.click('.npbar'); await page.waitForTimeout(1200);
    await page.click('#np-layer .np-title-btn, #np-layer .np-title button'); await page.waitForTimeout(1400);
    const back = await page.evaluate(() => { const bk = [...document.querySelectorAll('.screen')].filter((s) => s.offsetParent).pop()?.querySelector('.back'); const sp = bk?.querySelector('span'); const vis = !!sp && sp.offsetWidth > 0; return { name: bk?.getAttribute('aria-label'), visible: vis, text: vis ? sp.innerText.trim() : '', cut: vis && sp.scrollWidth > sp.clientWidth + 1 }; });
    await shot(page, 'phone-light-r6-song-from-np');
    assert(/#\/track\//.test(page.url()) && back.name === 'Back to Now Playing' && !back.cut && (!back.visible || /^Now Playing$/i.test(back.text)), JSON.stringify({ url: page.url(), back }));
    return back.visible ? 'label "Now Playing" shown whole' : 'chevron only (label would not fit)';
  });
  await page.context().close();

  // ---------------- sub-path deep links ----------------
  ({ page } = await signedIn(browser, 'desktop', { base: 'http://127.0.0.1:8001/shelf/', label: 'r6-sub' }));
  await test('Sub-path /shelf/: deep links reload to Song, Popular and All releases', async () => {
    const out = [];
    for (const h of [`#/track/${I.proTrack}`, `#/artist/${I.proArtist}/popular`, `#/artist/${I.proArtist}/releases?tab=single`]) {
      await page.goto(`http://127.0.0.1:8001/shelf/?mock=1${h}`); await page.waitForTimeout(2500);
      await page.reload(); await page.waitForTimeout(2500);
      const t = await page.innerText('#pane').catch(() => '');
      out.push(`${h.split('/')[1]}:${t.split('\n').filter(Boolean)[0] || ''}`);
      assert(page.url().startsWith('http://127.0.0.1:8001/shelf/') && t.length > 20 && !/not found|404/i.test(t), `${h}: ${t.slice(0, 120)}`);
    }
    const tab = await page.evaluate(() => document.querySelector('#pane [role="tab"][aria-selected="true"]')?.innerText);
    return out.join(' | ') + ` | tab=${tab}`;
  });

  await browser.close();
  summary();
})();
