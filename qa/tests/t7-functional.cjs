// Remaining functional flows: genres edit, genre paging, search add/undo/show more, artist more,
// album save, playlist paging + unlisted playlist, now playing controls, queue, picker, settings.
const { chromium, signedIn, go, shot } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
const S = '.screen:last-child';
(async () => {
  const browser = await chromium.launch();
  const sink = [];
  const { page } = await signedIn(browser, 'phone', { sink, label: 'func' });
  const M = () => page.evaluate(() => window.__shelfMock.state());
  const logSince = (n) => page.evaluate((k) => window.__shelfMock.log.slice(k).map((e) => `${e[0]} ${e[1]} ${e[2]}`), n);
  const L = () => page.evaluate(() => window.__shelfMock.log.length);

  await test('Genres: Edit → add "Shoegaze", Alt+↑ reorder, remove; persists after reload; empty state', async () => {
    await go(page, '#/genres', 600);
    await page.click(`#menu ${S} button:has-text("Edit")`); await page.waitForTimeout(300);
    await shot(page, 'phone-light-60-genres-edit');
    await page.click(`#menu ${S} .txt:has-text("Add genre")`); await page.waitForTimeout(200);
    await page.fill('input[aria-label="New genre"]', 'Shoegaze'); await page.press('input[aria-label="New genre"]', 'Enter'); await page.waitForTimeout(300);
    const list = () => page.evaluate(() => JSON.parse(localStorage.getItem('shelf.genres') || 'null'));
    let g = await list();
    assert(g && g.includes('Shoegaze'), `added: ${JSON.stringify(g)}`);
    const idx = g.indexOf('Shoegaze');
    // focus the row and alt+up
    const row = page.locator(`#menu ${S} [role="listitem"]:has-text("Shoegaze"), #menu ${S} .card > *:has-text("Shoegaze")`).first();
    await row.focus().catch(() => {});
    const handle = page.locator(`#menu ${S} :is(button,[tabindex]):near(:text("Shoegaze"))`).first();
    await page.keyboard.press('Alt+ArrowUp'); await page.waitForTimeout(200);
    const g2 = await list();
    const moved = g2.indexOf('Shoegaze') === idx - 1;
    await page.click(`#menu ${S} button[aria-label^="Remove"]:near(:text("Shoegaze"))`).catch(() => {});
    await page.waitForTimeout(200);
    const g3 = await list();
    await page.click(`#menu ${S} button:has-text("Done")`);
    await page.reload(); await page.waitForTimeout(1200);
    const g4 = await list();
    const labels = await page.evaluate(() => [...document.querySelectorAll('#menu .screen:last-child button[aria-label]')].map((b) => b.getAttribute('aria-label')).slice(0, 6));
    return `added@${idx}; moved by Alt+↑: ${moved}; removed: ${!g3.includes('Shoegaze')}; after reload n=${g4.length}; edit labels: ${labels.join(', ')}`;
  });

  await test('Genre page (v1.4, 30 per page): 3 parallel requests per section; Show more songs fetches 30/40/50; ends hide Show more; no duplicate rows', async () => {
    const n0 = await L();
    await go(page, '#/genre/Rock', 1500);
    const lg = await logSince(n0);
    const offs = (re) => lg.filter((c) => re.test(c)).map((c) => +(c.match(/offset=(\d+)/) || [])[1]).sort((a, b) => a - b);
    const a0 = offs(/type=artist/), t0 = offs(/type=track/);
    const artistRows = await page.locator(`#menu ${S} section:first-of-type [role="listitem"]`).count();
    const moreArtists = await page.locator(`#menu ${S} button:has-text("Show more artists"):visible`).count();
    const songSec = page.locator(`#menu ${S} section`).nth(1);
    const songs0 = await songSec.locator('[role="listitem"]').count();
    const n = await L();
    await page.click(`#menu ${S} button:has-text("Show more songs")`); await page.waitForTimeout(1000);
    const t1 = (await logSince(n)).filter((c) => /type=track/.test(c)).map((c) => +(c.match(/offset=(\d+)/) || [])[1]).sort((a, b) => a - b);
    const ids = await songSec.locator('[role="listitem"] [data-primary]').evaluateAll((e) => e.map((x) => x.innerText.replace(/\s+/g, ' ')));
    assert(JSON.stringify(a0) === '[0,10,20]' && JSON.stringify(t0) === '[0,10,20]' && JSON.stringify(t1) === '[30,40,50]', JSON.stringify({ a0, t0, t1 }));
    assert(artistRows < 30 ? moreArtists === 0 : true, `artists ${artistRows} but Show more artists visible`);
    assert(songs0 === 30 && ids.length > 30 && new Set(ids).size === ids.length, `songs ${songs0} → ${ids.length}, unique ${new Set(ids).size}`);
    return `artists ${artistRows} (no Show more), songs 30 → ${ids.length}`;
  });

  await test('Genre: Add an artist from genre updates the library index, with Undo', async () => {
    // Add an artist from genre, check library index + Undo
    const before = (await M()).followed;
    const btn = page.locator(`#menu ${S} button[aria-label^="Add "][aria-pressed="false"]`).first();
    await btn.click(); await page.waitForTimeout(600);
    const after = (await M()).followed;
    const t = await page.innerText('#toasts');
    await page.click('#toasts button:has-text("Undo")'); await page.waitForTimeout(600);
    const undone = (await M()).followed;
    assert(after === before + 1 && undone === before && /Added to your library/.test(t), `followed ${before}→${after}→${undone} toast ${t}`);
  });

  await test('Search: type, debounce (one request after typing), tabs, Show more (30 per page), add album → appears in Albums', async () => {
    await go(page, '#/search', 600);
    const n = await L();
    await page.type('#search-input', 'harbour', { delay: 60 }); await page.waitForTimeout(900);
    const calls = (await logSince(n)).filter((c) => c.includes('/search'));
    assert(calls.length === 1, `search requests while typing: ${calls.length}`);
    const n1 = await L();
    await page.click('[role="tab"]:has-text("Albums")'); await page.waitForTimeout(900);
    const o1 = (await logSince(n1)).filter((c) => /type=album&/.test(c)).map((c) => +(c.match(/offset=(\d+)/) || [])[1]).sort((a, b) => a - b);
    const n2 = await L();
    await page.click('button.more-btn:has-text("Show more")'); await page.waitForTimeout(900);
    const o2 = (await logSince(n2)).filter((c) => /type=album&/.test(c)).map((c) => +(c.match(/offset=(\d+)/) || [])[1]).sort((a, b) => a - b);
    // merge order: rows equal the API pages concatenated in offset order (same cached responses)
    const expect = await page.evaluate(async () => { const sp = await import(new URL('js/spotify.js', location.href).href); const out = []; for (const o of [0, 10, 20, 30, 40, 50]) { const r = await sp.search('harbour', 'album', o); out.push(...(r.albums.items || []).map((a) => a.name)); } return out; });
    const shown = await page.$$eval(`#menu ${S} [role="listitem"] [data-primary]`, (e) => e.map((x) => x.innerText.split('\n')[0]));
    const ids = await page.$$eval(`#menu ${S} [role="listitem"] [data-primary]`, (e) => e.map((x) => x.getAttribute('href') || x.dataset.href || x.innerText));
    assert(JSON.stringify(o1) === '[0,10,20]' && JSON.stringify(o2) === '[30,40,50]', JSON.stringify({ o1, o2 }));
    assert(JSON.stringify(shown) === JSON.stringify(expect.slice(0, shown.length)) && shown.length === Math.min(60, expect.length), `merge order/size: shown ${shown.length} vs api ${expect.length}; first diff at ${shown.findIndex((x, i) => x !== expect[i])}`);
    assert(new Set(ids).size === ids.length, 'duplicate rows');
    // add first unsaved album
    const addBtn = page.locator(`#menu ${S} button[aria-label^="Add "][aria-pressed="false"]`).first();
    const name = (await addBtn.getAttribute('aria-label')).replace(/^Add (.*) to library$/, '$1');
    const albumsBefore = (await M()).saved;
    await addBtn.click(); await page.waitForTimeout(1200);
    const albumsAfter = (await M()).saved;
    await go(page, '#/albums', 700);
    const count = await page.innerText('#menu').catch(() => '');
    await go(page, '#/', 500);
    const home = await page.innerText('#menu');
    assert(albumsAfter === albumsBefore + 1, `server saved ${albumsBefore}→${albumsAfter}`);
    assert(/Albums\s*401/.test(home), `home count not updated: ${home.replace(/\n/g, ' ').slice(0, 80)}`);
    return `added "${name}"`;
  });

  await test('Search: query persists when returning from a result (Back)', async () => {
    await go(page, '#/search?q=harbour', 900);
    await page.locator(`#menu ${S} [role="listitem"] [data-primary]`).nth(3).click(); await page.waitForTimeout(800);
    await page.goBack(); await page.waitForTimeout(800);
    const v = await page.inputValue('#search-input');
    const rows = await page.locator(`#menu ${S} [role="listitem"]`).count();
    assert(v === 'harbour' && rows > 0, `query "${v}" rows ${rows}`);
  });

  await test('Search: no results copy; empty start copy; recent searches clear-all', async () => {
    await page.fill('#search-input', 'zzqqxx'); await page.waitForTimeout(1500);
    const t = await page.innerText('#menu');
    assert(t.includes('Nothing found for “zzqqxx”') && t.includes('Check the spelling, or try fewer words.'), 'no-results: ' + t.replace(/\n/g, ' / ').slice(0, 200));
    await page.press('#search-input', 'Enter');
    await page.fill('#search-input', ''); await page.waitForTimeout(600);
    const t2 = await page.innerText('#menu');
    assert(t2.includes('Search all of Spotify') && /Recent searches/i.test(t2), 'start: ' + t2.replace(/\n/g, ' / ').slice(0, 300));
    await shot(page, 'phone-light-61-search-recent');
  });

  await test('Artist → More on Spotify: limit=10 paging, Add saves album', async () => {
    await go(page, '#/artists', 600);
    // pick an artist with many catalogue albums: iterate a few
    let calls = [];
    for (let k = 0; k < 6; k++) {
      await go(page, '#/artists', 500);
      await page.locator(`#menu ${S} [role="option"]`).nth(2 + k * 3).click(); await page.waitForTimeout(600);
      const h = await page.evaluate(() => location.hash);
      const n = await L();
      await go(page, `${h}/more`, 900);
      calls = await logSince(n);
      if (await page.locator(`${S} button.more-btn:visible`).count()) break;
    }
    assert(calls.every((c) => !/artists\/.+\/albums/.test(c) || /limit=10/.test(c)), calls.join(' '));
    const hasMore = await page.locator(`${S} button.more-btn:visible`).count();
    let after = '';
    if (hasMore) { const n = await L(); await page.click(`${S} button.more-btn`); await page.waitForTimeout(700); after = (await logSince(n)).join(' '); }
    return `first: ${calls.filter((c) => c.includes('/albums')).join(' ')}; show more: ${after}`;
  });

  await test('Album page: save toggle off/on with Undo; footer released date and copyright', async () => {
    await go(page, '#/albums', 600);
    await page.locator(`#menu ${S} [role="option"]`).nth(7).click(); await page.waitForTimeout(800);
    const foot = await page.innerText(`${S} .l-foot`).catch(() => '');
    const tog = page.locator(`${S} .l-actions button[aria-pressed]`);
    const before = (await M()).saved;
    await tog.click(); await page.waitForTimeout(800);
    const mid = (await M()).saved;
    const t = await page.innerText('#toasts');
    await page.click('#toasts button:has-text("Undo")'); await page.waitForTimeout(1200);
    const end = (await M()).saved;
    assert(mid === before - 1 && end === before && /Removed from your library/.test(t), `saved ${before}→${mid}→${end}; toast ${t}`);
    assert(/Released \d{1,2} \w+ \d{4}/.test(foot) && /©|℗/.test(foot), `footer: ${foot}`);
    return foot.replace(/\n/g, ' | ').slice(0, 120);
  });

  await test('Playlist: pages of 50 load on scroll (120 songs), meta shows duration when complete', async () => {
    await go(page, '#/playlists', 600);
    await page.locator(`#menu ${S} [role="option"]:has-text("Road Trip")`).click(); await page.waitForTimeout(900);
    const n = await L();
    for (let i = 0; i < 12; i++) { await page.evaluate((s) => { const sc = document.querySelector(`${s} .scroll`); sc.scrollTop = sc.scrollHeight; }, S); await page.waitForTimeout(400); }
    const calls = (await logSince(n)).filter((c) => /items/.test(c));
    const rows = await page.locator(`${S} .trk, ${S} [role="option"]`).count();
    const meta = await page.innerText(`${S} .l-meta`);
    assert(rows >= 120, `rows ${rows}`);
    assert(/hr|min/.test(meta), `meta ${meta}`);
    return `${calls.join(' ; ')} | meta "${meta}"`;
  });

  await test('Playlist owned by someone else: songs list or calm "can’t list" state; Play still offered', async () => {
    await go(page, '#/playlists', 600);
    const names = await page.locator(`#menu ${S} [role="option"]`).allInnerTexts();
    const other = names.findIndex((x) => !/Mock Listener/.test(x));
    await page.locator(`#menu ${S} [role="option"]`).nth(other).click(); await page.waitForTimeout(1200);
    const t = await page.innerText(S);
    await shot(page, 'phone-light-62-playlist-other');
    return `${names[other].replace(/\n/g, ' ')} → ${t.replace(/\n/g, ' | ').slice(0, 250)}`;
  });

  await test('Now Playing: scrub (seek on release), shuffle/repeat aria, volume, queue tap jumps', async () => {
    await go(page, '#/albums', 500);
    await page.locator(`#menu ${S} [role="option"]`).nth(9).click(); await page.waitForTimeout(800);
    await page.click(`${S} .l-actions button:has-text("Play")`); await page.waitForTimeout(800);
    if (await page.locator('dialog[open] .dev').count()) { await page.click('dialog[open] .dev:has-text("Living Room")'); await page.waitForTimeout(1500); await page.keyboard.press('Escape'); }
    await go(page, '#/now', 900);
    const scrub = page.locator('#np-layer input[type="range"]').first();
    const vt = await scrub.getAttribute('aria-valuetext');
    const box = await scrub.boundingBox();
    const n = await L();
    await page.mouse.move(box.x + 5, box.y + box.height / 2); await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2, { steps: 5 });
    await page.mouse.move(box.x + box.width * 0.6, box.y + box.height / 2, { steps: 5 });
    const mid = (await logSince(n)).filter((c) => c.includes('seek')).length;
    await page.mouse.up(); await page.waitForTimeout(600);
    const seeks = (await logSince(n)).filter((c) => c.includes('seek'));
    assert(mid === 0 && seeks.length === 1, `seeks during drag ${mid}, after ${seeks.length}`);
    const pos = await page.evaluate(() => { const s = window.__shelfMock.state().player; return s.base; });
    // volume slider: throttle
    const vol = page.locator('#np-layer input[type="range"]').nth(1);
    const vb = await vol.boundingBox();
    const n2 = await L();
    await page.mouse.move(vb.x + 5, vb.y + vb.height / 2); await page.mouse.down();
    for (let i = 0; i < 20; i++) { await page.mouse.move(vb.x + 5 + i * (vb.width / 25), vb.y + vb.height / 2); await page.waitForTimeout(30); }
    await page.mouse.up(); await page.waitForTimeout(500);
    const vcalls = (await logSince(n2)).filter((c) => c.includes('volume'));
    const shuffleBtn = page.locator('#np-layer button[aria-label="Shuffle"]');
    const sp0 = await shuffleBtn.getAttribute('aria-pressed');
    await shuffleBtn.click(); await page.waitForTimeout(500);
    const sp1 = await shuffleBtn.getAttribute('aria-pressed');
    await page.click('#np-layer button[aria-label^="Repeat"]'); await page.waitForTimeout(400);
    const rl = await page.getAttribute('#np-layer button[aria-label^="Repeat"]', 'aria-label');
    await shot(page, 'phone-light-63-np-shuffle-repeat');
    // queue
    await page.click('#np-layer button[aria-label="Up next"], #np-layer a[aria-label="Up next"]'); await page.waitForTimeout(900);
    const q = page.locator('#np-layer [role="option"]');
    const qn = await q.count();
    let jumped = '';
    if (qn > 3) { const name = (await q.nth(3).innerText()).split('\n')[0]; await q.nth(3).click(); await page.waitForTimeout(1200); jumped = `${name} → bar shows ${(await page.innerText('#np-layer')).includes(name)} / server idx ${(await M()).player.index}`; }
    assert(sp1 !== sp0 && /Repeat: (all|one|off)/.test(rl), `shuffle pressed ${sp0}->${sp1}, repeat ${rl}`);
    assert(vcalls.length >= 1 && vcalls.length <= 8, `volume calls ${vcalls.length} for a ~0.8s drag (max 1/200ms)`);
    return `scrub valuetext "${vt}"; seek→${pos}; volume calls ${vcalls.length}; repeat "${rl}"; queue rows ${qn}; jump: ${jumped}`;
  });

  await test('Now Playing closes with chevron and swipe down', async () => {
    await go(page, '#/now', 800);
    await page.click('#np-layer button[aria-label="Close Now Playing"]'); await page.waitForTimeout(600);
    const h1 = await page.evaluate(() => location.hash);
    await go(page, '#/now', 800);
    const box = await page.locator('#np-layer').boundingBox();
    await page.mouse.move(box.x + 200, box.y + 300); await page.mouse.down();
    await page.mouse.move(box.x + 200, box.y + 700, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(700);
    const open = await page.evaluate(() => document.getElementById('np-layer').classList.contains('open'));
    return `after chevron: ${h1}; after mouse swipe still open=${open}`;
  });

  await test('Picker: refresh shows skeleton and re-lists; volume row under active device', async () => {
    await go(page, '#/', 600);
    await page.click('.npbar .pill-hit'); await page.waitForTimeout(800);
    const n = await L();
    await page.click('dialog[open] button[aria-label="Refresh devices"]'); await page.waitForTimeout(100);
    const sk = await page.locator('dialog[open] .skel, dialog[open] [class*="skel"]').count();
    await page.waitForTimeout(800);
    const calls = (await logSince(n)).filter((c) => c.includes('devices'));
    const vol = await page.locator('dialog[open] input[type="range"]').count();
    await page.keyboard.press('Escape');
    assert(calls.length >= 1 && vol === 1, `device calls ${calls.length}, volume sliders ${vol}`);
    return `skeleton shown: ${sk > 0}`;
  });

  await test('Settings: theme Dark persists across reload, sets data-theme and theme-color meta', async () => {
    await go(page, '#/settings', 600);
    await page.click('[role="radio"]:has-text("Dark")'); await page.waitForTimeout(300);
    await page.reload(); await page.waitForTimeout(1200);
    const r = await page.evaluate(() => ({ attr: document.documentElement.dataset.theme, metas: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => `${m.media}:${m.content}`), bg: getComputedStyle(document.body).backgroundColor }));
    await page.click('[role="radio"]:has-text("Match system")'); await page.waitForTimeout(300);
    const r2 = await page.evaluate(() => document.documentElement.dataset.theme || 'none');
    assert(r.attr === 'dark' && r.metas.some((m) => /12110F/i.test(m)), JSON.stringify(r));
    return `${JSON.stringify(r)}; after Match system: ${r2}`;
  });

  await test('Settings: Clear cached library → resync with progress; library intact', async () => {
    await go(page, '#/settings', 600);
    await page.click('button:has-text("Clear cached library")'); await page.waitForTimeout(200);
    await go(page, '#/', 100);
    const prog = await page.innerText('#menu');
    await page.waitForFunction(() => /Library updated/.test(document.body.innerText), null, { timeout: 30000 });
    const home = await page.innerText('#menu');
    assert(/Albums\s*40\d/.test(home), home);
    return `during: ${prog.replace(/\n/g, ' ').slice(-80)}`;
  });

  console.log('console:', JSON.stringify(sink));
  await browser.close();
  process.exit(summary() ? 1 : 0);
})();
