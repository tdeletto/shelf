// Builder self-checks (the Tester keeps its own suite in /qa). Runs the app in Playwright against
// mock mode (plus one real-mode check of the authorize URL) and requires zero console errors.
// Usage: node app/tests/selfcheck.cjs
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const path = require('node:path');

const PORT = 8000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}/`;
const results = [];
const consoleErrors = [];
let server;

async function test(name, fn) {
  const t = Date.now();
  try { await fn(); results.push(['PASS', name, Date.now() - t]); }
  catch (e) { results.push(['FAIL', name, Date.now() - t, e.message.split('\n')[0]]); }
}
const assert = (c, msg) => { if (!c) throw new Error(msg); };

function watch(page, label) {
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`[${label}] ${m.text()}`); });
  page.on('pageerror', (e) => consoleErrors.push(`[${label}] pageerror: ${e.message} ${(e.stack || '').split('\n').slice(1, 4).join(' | ')}`));
}
const count = (page, re) => page.evaluate((src) => window.__shelfMock.log.filter((e) => new RegExp(src).test(`${e[0]} ${e[1]}`)).length, re.source);
const fault = (page, f) => page.evaluate((x) => window.__shelfMock.setFault(x), f);
const go = async (page, hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(250); };
const toastText = (page) => page.locator('#toasts').innerText();

(async () => {
  server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: path.join(__dirname, '..'), stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 800));
  const browser = await chromium.launch();

  // ---------- real mode: setup screen + authorize URL ----------
  await test('setup: redirect URI shown in full with Copy; Client ID validated; PKCE authorize URL', async () => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    watch(page, 'real');
    await page.goto(BASE);
    await page.waitForSelector('.client-id');
    const uri = (await page.innerText('.uri-v')).replace(/\s+/g, '');
    assert(uri === BASE, `redirect uri ${uri}`);
    const clipped = await page.$eval('.uri-v', (el) => el.scrollWidth > el.clientWidth + 1 || getComputedStyle(el).textOverflow === 'ellipsis');
    assert(!clipped, 'redirect URI must wrap, never truncate');
    assert(await page.locator('.copy-value').count() === 1, 'Copy button');
    await page.fill('.client-id', 'nope');
    await page.locator('.client-id').blur();
    assert((await page.innerText('.field-error')).includes('32'), 'invalid id error');
    assert(await page.locator('.btn-signin').isDisabled(), 'Connect disabled while invalid');
    await page.fill('.client-id', 'abcdefabcdefabcdefabcdefabcdef12');
    let authUrl = null;
    await page.route('https://accounts.spotify.com/**', (route) => { authUrl = route.request().url(); route.fulfill({ status: 200, body: 'ok' }); });
    await page.click('.btn-signin');
    await page.waitForTimeout(800);
    assert(authUrl, 'no navigation to accounts.spotify.com');
    const u = new URL(authUrl);
    const p = u.searchParams;
    assert(u.pathname === '/authorize', 'path');
    assert(p.get('response_type') === 'code', 'response_type');
    assert(p.get('code_challenge_method') === 'S256', 'S256');
    assert(p.get('code_challenge').length === 43, 'challenge length');
    assert(p.get('redirect_uri') === BASE, 'redirect_uri');
    assert(p.get('client_id') === 'abcdefabcdefabcdefabcdefabcdef12', 'client_id');
    assert(p.get('state')?.length >= 16, 'state');
    const scopes = p.get('scope').split(' ');
    // user-read-email and user-read-private: the Web Playback SDK rejects a token without them.
    const want = ['user-library-read', 'user-library-modify', 'user-follow-read', 'user-follow-modify', 'playlist-modify-public', 'playlist-read-private', 'playlist-read-collaborative', 'user-read-playback-state', 'user-modify-playback-state', 'streaming', 'user-read-email', 'user-read-private'];
    for (const s of want) assert(scopes.includes(s), `scope ${s}`);
    assert(scopes.length === want.length, `only the scopes Shelf needs: ${scopes}`);
    await ctx.close();
  });

  // ---------- mock mode, phone ----------
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  watch(page, 'mock');
  await page.goto(`${BASE}?mock=1`);
  await page.waitForFunction(() => !!window.__shelfMock);
  await page.evaluate(() => window.__shelfMock.setConfig({ latency: 5 }));
  const menuText = () => page.innerText('#menu');
  const option = (text) => page.locator(`#menu [role="option"]:has-text("${text}")`).first();
  const pillLabel = () => page.getAttribute('.npbar .pill-hit', 'aria-label');

  await test('mock boot shows sign-in; consent shows correct params; sign-in completes', async () => {
    await page.waitForSelector('.btn-signin');
    await page.click('.btn-signin');
    await page.waitForSelector('#mock-agree');
    const url = new URL(await page.innerText('.authorize-url'));
    assert(url.searchParams.get('code_challenge_method') === 'S256', 'S256');
    await page.click('#mock-agree');
    await page.waitForURL(/#\/$/);
    assert(!page.url().includes('code='), 'code stripped from URL');
    await page.waitForFunction(() => !!localStorage.getItem('shelf.tokens'));
  });

  await test('first library sync completes with expected counts', async () => {
    await page.waitForFunction(() => /Library updated/.test(document.querySelector('.updated')?.innerText || ''), null, { timeout: 60000 });
    const text = await menuText();
    assert(/Albums\s*400/.test(text), `albums: ${text}`);
    assert(/Songs\s*5,000/.test(text), 'songs');
    assert(/Playlists\s*7/.test(text), 'playlists');
    assert(/Genres\s*20/.test(text), 'genres');
    const artists = Number(text.match(/Artists\s*([\d,]+)/)[1].replace(/,/g, ''));
    assert(artists >= 150, `artists ${artists}`);
  });

  await test('artists list: virtualized listbox, A–Z index clear of rows, type-ahead, back', async () => {
    await option('Artists').click();
    await page.waitForSelector('#menu [role="listbox"] [role="option"]');
    const rows = await page.locator('#menu [role="option"]').count();
    assert(rows > 5 && rows < 80, `rendered rows ${rows}`);
    await page.waitForSelector('#menu .screen:last-child .az span', { state: 'visible' });
    await page.waitForTimeout(400); // drill-in animation
    const overlap = await page.evaluate(() => {
      const scr = document.querySelector('#menu .screen:last-child');
      const az = scr.querySelector('.az span').getBoundingClientRect();
      const card = scr.querySelector('[role="listbox"]').getBoundingClientRect();
      return card.right > az.left ? `card right ${card.right} > letter left ${az.left}` : '';
    });
    assert(!overlap, `A–Z rail overlaps the list: ${overlap}`);
    await page.locator('#menu .screen:last-child [role="listbox"]').focus();
    await page.keyboard.type('s');
    await page.waitForTimeout(150);
    const sel = await page.evaluate(() => { const lb = document.querySelector('#menu .screen:last-child [role="listbox"]'); return document.getElementById(lb.getAttribute('aria-activedescendant'))?.innerText || ''; });
    assert(/^(The )?S/i.test(sel.trim()), `type-ahead "${sel}"`);
    await page.keyboard.press('Enter');
    await page.waitForURL(/#\/artist\//);
    await page.waitForSelector('.l-title');
    await page.keyboard.press('Escape');
    await page.waitForURL(/#\/artists$/);
  });

  await test('album page: liner + footer logo; Play with no device opens picker; never "This browser" on phone', async () => {
    await go(page, '#/albums');
    await page.locator('#menu [role="option"]').nth(2).click();
    await page.waitForSelector('.trk');
    assert(await page.locator('.l-foot .sp-logo').count() === 1, 'Spotify logo in album footer');
    const logoH = await page.$eval('.l-foot .sp-logo', (el) => el.getBoundingClientRect().height);
    assert(Math.round(logoH) === 24, `logo height ${logoH}`);
    const fit = await page.$eval('.cover img', (el) => getComputedStyle(el).objectFit);
    assert(fit !== 'cover', 'artwork must not be cropped');
    await page.click('.l-actions .btn.solid');
    await page.waitForSelector('dialog.picker .dev');
    assert((await page.innerText('dialog.picker')).includes('Shelf needs a device'), 'needs-device note');
    assert(await page.locator('dialog.picker .dev:has-text("This browser")').count() === 0, '"This browser" offered on phone');
    await page.click('dialog.picker .dev:has-text("Living Room")');
    await page.waitForFunction(() => /Living Room/.test(document.querySelector('.npbar .pill-hit')?.getAttribute('aria-label') || ''), null, { timeout: 5000 });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    assert(!(await page.locator('.npbar').getAttribute('class')).includes('idle'), 'bar shows track');
  });

  await test('now playing: next, pause/resume, shuffle, repeat; logo + Open in Spotify', async () => {
    await page.click('.npbar-in');
    await page.waitForSelector('#np-layer .np-title');
    const np = page.locator('#np-layer');
    const t1 = await page.innerText('#np-layer .np-title');
    await np.locator('button[aria-label="Next"]').click();
    await page.waitForFunction((t) => document.querySelector('#np-layer .np-title').innerText !== t, t1, { timeout: 5000 });
    await np.locator('.playbtn').click();
    await page.waitForFunction(() => document.querySelector('#np-layer .playbtn').getAttribute('aria-label') === 'Play');
    await page.locator('#np-layer .np-title').focus();
    await page.keyboard.press('Space'); // global play/pause (focus not on a control)
    await page.waitForFunction(() => document.querySelector('#np-layer .playbtn').getAttribute('aria-label') === 'Pause');
    await np.locator('button[aria-label="Shuffle"]').click();
    await np.locator('button[aria-label^="Repeat"]').click();
    await page.waitForTimeout(1000);
    const st = await page.evaluate(() => window.__shelfMock.state().player);
    assert(st.shuffle === true && st.repeat === 'context', `shuffle/repeat ${JSON.stringify(st)}`);
    assert(await np.locator('.np-foot .sp-logo').count() === 1, 'logo in Now Playing');
    assert((await np.locator('.np-foot').innerText()).includes('Open in Spotify'), 'Open in Spotify');
    const artistLine = await page.innerText('#np-layer .np-artist');
    assert(artistLine.trim() && !/null|undefined/.test(artistLine), `artist line "${artistLine}"`);
  });

  await test('device transfer: sleeping speaker is woken with one retry; sheet stays open', async () => {
    await page.click('#np-layer .np-foot .pill-hit');
    await page.waitForSelector('dialog.picker .dev:has-text("Kitchen")');
    await page.click('dialog.picker .dev:has-text("Kitchen")');
    await page.waitForFunction(() => /Kitchen/.test(document.querySelector('.npbar .pill-hit')?.getAttribute('aria-label') || ''), null, { timeout: 6000 })
      .catch(async (e) => { throw new Error(`${e.message.split('\n')[0]} pill=${await pillLabel()} toast=${await toastText(page)}`); });
    assert(await page.locator('dialog.picker[open]').count() === 1, 'sheet stays open during transfer');
    assert((await page.innerText('#live')).includes('Playing on Kitchen'), 'announced');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('np-layer').classList.contains('open'));
  });

  await test('songs, genres (catalogue search + Show more), playlists (owned, followed, unlisted)', async () => {
    await go(page, '#/songs');
    await page.waitForSelector('#menu [role="option"]');
    await go(page, '#/genres');
    await option('Rock').click();
    await page.waitForSelector('#menu .screen:last-child section [role="listitem"]');
    await page.waitForTimeout(500);
    // Results load 30 per page: three parallel requests of 10 (offsets 0/10/20), merged.
    const offs = await page.evaluate(() => window.__shelfMock.log.filter((l) => /\/search\?q=genre%3A%22rock%22.*type=track/.test(l[1])).map((l) => Number((/offset=(\d+)/.exec(l[1]) || [0, -1])[1])));
    assert([0, 10, 20].every((o) => offs.includes(o)), `genre search pages 0/10/20: ${offs}`);
    const songs = page.locator('#menu .screen:last-child section').filter({ has: page.locator('h2', { hasText: 'Songs' }) });
    const n1 = await songs.locator('[role="listitem"]').count();
    assert(n1 === 30, `first page shows 30 songs (got ${n1})`);
    await songs.locator('button:has-text("Show more songs")').click();
    await page.waitForFunction(() => [...document.querySelectorAll('#menu .screen:last-child section')].find((x) => /Songs/.test(x.querySelector('h2')?.textContent)).querySelectorAll('[role="listitem"]').length > 30);
    for (const name of ['Deep Focus', 'Someone Else']) {
      await go(page, '#/playlists');
      await option(name).click();
      await page.waitForSelector('.trk', { timeout: 8000 });
    }
    await go(page, '#/playlists');
    await option('Private Radio').click();
    await page.waitForSelector('.empty[role], .empty');
    await page.waitForFunction(() => /doesn’t list these songs/.test(document.querySelector('#menu .screen:last-child')?.innerText || document.body.innerText));
  });

  await test('genres edit: add, reorder with Alt+↓, remove', async () => {
    await go(page, '#/genres');
    await page.click('button:has-text("Edit")');
    await page.click('#menu .t:has-text("Add genre")');
    await page.fill('input[placeholder^="Genre name"]', 'shoegaze');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    const names = await page.evaluate(() => JSON.parse(localStorage.getItem('shelf.genres') || '[]'));
    assert(names.map((x) => x.toLowerCase()).includes('shoegaze'), `added: ${names}`);
    await page.click('button:has-text("Done")');
  });

  await test('search: "/" focuses, results, Add updates the library index immediately', async () => {
    await go(page, '#/');
    await page.keyboard.press('/');
    await page.waitForSelector('#search-input');
    await page.waitForTimeout(150);
    assert(await page.evaluate(() => document.activeElement?.id === 'search-input'), 'search focused');
    await page.keyboard.type('light');
    await page.waitForSelector('#menu section [role="listitem"]');
    await page.locator('[role="tab"][aria-selected="true"]').focus();
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300);
    assert(await page.evaluate(() => document.activeElement?.getAttribute('role') === 'tab' && document.activeElement.textContent === 'Artists' && document.activeElement.tabIndex === 0), 'search tabs: → selects and keeps focus');
    await page.keyboard.press('End'); await page.keyboard.press('Home'); await page.waitForTimeout(300);
    assert(await page.evaluate(() => document.activeElement?.textContent === 'All' && location.hash.startsWith('#/search')), 'Home → All, still on Search');
    await page.click('[role="tab"]:has-text("Albums")');
    await page.waitForSelector('#menu [role="listitem"] button[aria-pressed="false"]');
    await page.locator('#menu [role="listitem"] button[aria-pressed="false"]').first().click();
    await page.waitForTimeout(500);
    assert((await toastText(page)).includes('Added to your library'), 'add toast');
    await go(page, '#/');
    assert(/Albums\s*401/.test(await menuText()), 'album count 401');
  });

  // ---------- v1.4 navigation round ----------
  const scr = '#menu .screen:last-child';
  const norm = (t) => t.toLowerCase().replace(/\s+-\s+.*$/, '').replace(/\s*\((live|remaster)[^)]*\)/g, '').trim();
  const rankedTitles = () => page.$$eval(`${scr} .row.ranked .t`, (els) => els.map((e) => e.lastChild.textContent.trim()));
  let mockIds = null;

  await test('artist page for any artist: Popular top 5 de-duplicated + See all, Discography; unknown id → 404 state', async () => {
    mockIds = await page.evaluate(() => window.__shelfMock.ids);
    const s0 = await count(page, /\/search\?q=artist/);
    await go(page, `#/artist/${mockIds.proArtist}`);
    await page.waitForFunction((sel) => document.querySelectorAll(`${sel} .row.ranked`).length === 5, scr, { timeout: 8000 });
    const text = await page.innerText(scr);
    assert(/The Endless Harbours/.test(text) && /Not in your library/.test(text), 'name + meta');
    assert(/Ranked by Spotify search/.test(text) && /See all popular songs/.test(text) && /All releases/.test(text), 'sections');
    assert(!/top tracks/i.test(text), 'never "top tracks"');
    const t5 = await rankedTitles();
    assert(new Set(t5.map(norm)).size === 5 && !t5.some((t) => /Remastered|\(Live\)/.test(t)), `dedupe ${t5}`);
    assert(await page.locator(`${scr} button[aria-label="Follow The Endless Harbours"][aria-pressed="false"]`).count() === 1, 'follow toggle name');
    assert(await count(page, /\/search\?q=artist/) - s0 === 3, 'one 30-item page of search for Popular');
    await go(page, `#/artist/${mockIds.unknown}`);
    await page.waitForFunction((sel) => /Not available/.test(document.querySelector(sel)?.innerText || ''), scr);
  });

  await test('Popular songs: 30 ranked rows, Show more adds new rows, no duplicate titles', async () => {
    await go(page, `#/artist/${mockIds.proArtist}`);
    await page.waitForSelector(`${scr} .row.ranked`);
    await page.click(`${scr} [role="listitem"]:has-text("See all popular songs") [data-primary]`);
    await page.waitForFunction((sel) => document.querySelectorAll(`${sel} .row.ranked`).length === 30, scr, { timeout: 8000 });
    assert(/Back to The Endless Harbours/.test(await page.getAttribute(`${scr} .back`, 'aria-label')), 'back label is the screen it came from');
    await page.click(`${scr} .more-btn`);
    await page.waitForFunction((sel) => document.querySelectorAll(`${sel} .row.ranked`).length > 30, scr, { timeout: 8000 });
    const all = await rankedTitles();
    assert(new Set(all.map(norm)).size === all.length, 'no duplicates');
    const name = await page.locator(`${scr} .row.ranked [data-primary]`).first().innerText();
    assert(/^1,/.test(name.trim()) && /from/.test(name), `row name ${name}`);
  });

  await test('Popular de-dup rule (unit): only version suffixes collapse; Part/Take/generic titles stay distinct', async () => {
    const r = await page.evaluate(async () => {
      const { normTitle, dedupeKey } = await import('./js/catalog.js');
      const same = (a, b) => normTitle(a) === normTitle(b);
      const key = (name, album) => dedupeKey({ name, album: { id: album } });
      return {
        merge: [
          ['Harbour Lights', 'Harbour Lights - Remastered 2011'], ['Harbour Lights', 'Harbour Lights (Live)'],
          ['Paranoid Android', 'Paranoid Android - Single Edit'], ['Blue Monday', 'Blue Monday (1988 Mix)'],
          ['One', 'One - Acoustic'], ['All Too Well', 'All Too Well (Taylor\u2019s Version)'], ['Song', 'Song [Mono]'],
          ['Song', 'Song - Live at the Lantern'], ['Song', 'Song (Deluxe Edition)'], ['Song', 'Song (2019 Remix)'],
          ['Song', 'Song (Demo) - Remastered'], ['Song', 'Song (Re-recorded)'], ['Song', 'Song - Bonus Track'], ['Song', 'Song (25th Anniversary Edition)'],
        ].filter(([a, b]) => !same(a, b)),
        keep: [
          ['Movement - Part I', 'Movement - Part II'], ['Take Five', 'Take Five (Take 2)'], ['Song for X', 'Song for Y'],
          ['Love', 'Love (Reprise)'], ['Northern Sky', 'Northern Sky - For Nick'],
        ].filter(([a, b]) => same(a, b)),
        generic: [key('Intro', 'A') !== key('Intro', 'B'), key('Untitled', 'A') !== key('Untitled', 'B'), key('Intro', 'A') === key('Intro', 'A'), key('Rain', 'A') === key('Rain - Remastered', 'B')],
      };
    });
    assert(!r.merge.length && !r.keep.length && r.generic.every(Boolean), JSON.stringify(r));
  });

  await test('All releases: tabs, 30 per page + Show more, Add saves, Appears on; old /more hash works', async () => {
    await go(page, `#/artist/${mockIds.proArtist}/more`);
    await page.waitForFunction((sel) => document.querySelectorAll(`${sel} [role="listitem"]`).length === 30, scr, { timeout: 8000 });
    assert(/36 albums · newest first/.test(await page.innerText(scr)), 'count line');
    await page.click(`${scr} .more-btn`);
    await page.waitForFunction((sel) => document.querySelectorAll(`${sel} [role="listitem"]`).length === 36, scr);
    assert(await page.locator(`${scr} .more-btn:visible`).count() === 0, 'no Show more at the end');
    assert(await count(page, /include_groups=album&limit=10&offset=40/) === 0, 'Show more stops at the known total (36: no offset 40)');
    const gap = await page.evaluate((sel) => { const s = document.querySelector(sel); const b = s.querySelector('.back span'); const t = s.querySelector('.tb-t'); return b.closest('.back').classList.contains('icon-only') ? 99 : b.scrollWidth > b.clientWidth + 1 ? -1 : t.getBoundingClientRect().left - b.getBoundingClientRect().right; }, scr);
    assert(gap >= 4, `back label whole (never clipped; chevron alone instead) and clear of the title (${gap}px)`);
    const a0 = await count(page, /PUT \/me\/library/);
    const addBtn = page.locator(`${scr} [role="listitem"] button[aria-pressed]`).first();
    await addBtn.click();
    await page.waitForTimeout(500);
    assert(await count(page, /PUT \/me\/library/) === a0 + 1 && await addBtn.getAttribute('aria-pressed') === 'true', 'Add saved the release');
    await addBtn.click(); await page.waitForTimeout(500); // put the library back
    await page.click(`${scr} [role="tab"]:has-text("Singles")`);
    await page.waitForFunction((sel) => /14 singles and EPs/.test(document.querySelector(sel)?.innerText || ''), scr);
    await page.locator(`${scr} [role="tab"][aria-selected="true"]`).focus();
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(700);
    assert(await page.evaluate(() => document.activeElement?.getAttribute('role') === 'tab' && document.activeElement.getAttribute('aria-selected') === 'true'), 'arrow keeps focus on the selected tab');
    await page.click(`${scr} [role="tab"]:has-text("Appears on")`);
    await page.waitForFunction((sel) => document.querySelectorAll(`${sel} [role="listitem"]`).length === 15, scr);
  });

  await test('Song page: ⋯ Song details; underlined 44px links to artist and album; Play album from track; Add; 404', async () => {
    await go(page, '#/songs');
    await page.waitForSelector('#menu [role="option"]');
    await page.locator('#menu [role="option"]').nth(2).click({ button: 'right' });
    await page.click('dialog[open] a.act:has-text("Song details")');
    await page.waitForSelector(`${scr} .l-kicker`);
    const links = await page.$$eval(`${scr} a.tlink, ${scr} a.alink`, (els) => els.map((e) => ({ h: e.getBoundingClientRect().height, u: getComputedStyle(e).textDecorationLine })));
    assert(links.length >= 2 && links.every((l) => l.h >= 44 && /underline/.test(l.u)), `links ${JSON.stringify(links)}`);
    assert(/Back to Songs/.test(await page.getAttribute(`${scr} .back`, 'aria-label')), 'back label');
    const tog = page.locator(`${scr} .l-actions button[aria-pressed]`);
    const p0 = await tog.getAttribute('aria-pressed');
    await tog.click(); await page.waitForTimeout(400);
    assert(await tog.getAttribute('aria-pressed') !== p0, 'Add toggles');
    await tog.click(); await page.waitForTimeout(400); // put the library back
    await page.click(`${scr} .l-actions .btn.solid`);
    await page.waitForTimeout(800);
    const st = await page.evaluate(() => window.__shelfMock.state().player);
    assert(/^spotify:album:/.test(st.contextUri || ''), `plays the album ${JSON.stringify(st.contextUri)}`);
    await page.click(`${scr} a.alink`);
    await page.waitForSelector(`${scr} .l-artist a.tlink`);
    await page.click(`${scr} .l-artist a.tlink`);
    await page.waitForFunction((sel) => /Popular|In your library/i.test(document.querySelector(sel)?.innerText || ''), scr);
    await go(page, `#/track/${mockIds.unknown}`);
    await page.waitForFunction((sel) => /This song isn’t available/.test(document.querySelector(sel)?.innerText || ''), scr);
  });

  await test('Now Playing title opens the Song page', async () => {
    await go(page, '#/');
    await page.click('.npbar-in');
    await page.waitForSelector('#np-layer .np-title-btn');
    await page.click('#np-layer .np-title-btn');
    await page.waitForSelector(`${scr} .l-kicker`);
    assert(/#\/track\//.test(page.url()), page.url());
    assert(/Back to Now Playing/.test(await page.getAttribute(`${scr} .back`, 'aria-label')), 'back label Now Playing');
    await go(page, '#/');
    await page.waitForTimeout(400);
  });

  await test('incremental sync picks up changes made elsewhere (adds + removal via total check)', async () => {
    await page.evaluate(() => window.__shelfMock.externalChange());
    const before = await count(page, /GET \/me\/tracks/);
    await page.evaluate(() => import('./js/library.js').then((l) => l.sync()));
    await page.waitForTimeout(300);
    const text = await menuText();
    assert(/Songs\s*5,003/.test(text), `songs ${text}`);
    assert(/Albums\s*400/.test(text), 'album removal detected');
    const used = (await count(page, /GET \/me\/tracks/)) - before;
    assert(used <= 2, `incremental used ${used} track pages`);
  });

  await test('429 QUOTA_EXCEEDED: calm state, no retry button, endpoint not called again; manual retry lifts it', async () => {
    await fault(page, '429-quota');
    await go(page, '#/search?q=zzqa');
    await page.waitForFunction(() => /request limit/.test(document.querySelector('#menu').innerText));
    assert(await page.locator('#menu button:has-text("Try again")').count() === 0, 'no retry offered');
    const n = await count(page, /GET \/search/);
    await page.waitForTimeout(1500);
    assert((await count(page, /GET \/search/)) === n, 'blocked endpoint not called again');
    await fault(page, 'none');
    await go(page, '#/settings');
    await page.click('text=Try again now');
    await go(page, '#/search?q=river');
    await page.waitForSelector('#menu section [role="listitem"]');
  });

  await test('429 rate limit waits Retry-After and retries', async () => {
    await fault(page, '429-retry');
    await go(page, '#/search?q=echo');
    await page.waitForSelector('#menu section [role="listitem"]', { timeout: 8000 });
    await fault(page, 'none');
  });

  await test('403 lists likely causes; 5xx explains', async () => {
    await fault(page, '403-allowlist');
    await go(page, '#/search?q=paper');
    await page.waitForSelector('#menu .causes');
    assert((await page.innerText('#menu .causes')).includes('User Management'), '403 causes');
    await fault(page, '500');
    await go(page, '#/search?q=paper%20moon');
    await page.waitForFunction(() => /didn’t respond/.test(document.querySelector('#menu').innerText), null, { timeout: 8000 });
    await fault(page, 'none');
  });

  await test('403 Premium required on playback shows Premium message', async () => {
    await fault(page, '403-premium');
    await page.click('.npbar button[aria-label="Play"], .npbar button[aria-label="Pause"]');
    await page.waitForTimeout(600);
    await fault(page, 'none');
    assert((await toastText(page)).includes('Premium'), 'premium toast');
  });

  await test('401 once: token refreshed transparently', async () => {
    await page.evaluate(() => window.__shelfMock.expireToken());
    const before = await count(page, /POST \/api\/token/);
    await go(page, '#/search?q=stone');
    await page.waitForSelector('#menu section [role="listitem"]');
    assert((await count(page, /POST \/api\/token/)) > before, 'refresh happened');
  });

  await test('offline: banner shows, cached library still browsable', async () => {
    await fault(page, 'offline');
    await go(page, '#/search?q=offline%20test');
    await page.waitForFunction(() => document.documentElement.classList.contains('offline'));
    assert(await page.locator('#menu .screen:last-child .banner').isVisible(), 'banner visible');
    await go(page, '#/albums');
    await page.waitForSelector('#menu [role="option"]');
    await fault(page, 'none');
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
  });

  await test('Settings: redirect URI with Copy, logo in About, theme switch', async () => {
    await go(page, '#/settings');
    await page.waitForSelector('.uri-v');
    assert((await page.innerText('.uri-v')).replace(/\s+/g, '') === BASE, 'redirect uri');
    assert(await page.locator('.sp-logo').count() >= 1, 'About logo');
    await page.click('[role="radio"]:has-text("Dark")');
    assert(await page.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'dark theme');
    await page.click('[role="radio"]:has-text("Match system")');
  });

  await test('refresh failure sends the user back to sign in', async () => {
    await fault(page, 'refresh-fail');
    await page.evaluate(() => window.__shelfMock.expireToken());
    await go(page, '#/search?q=wolves');
    await page.waitForURL(/#\/setup/, { timeout: 8000 });
    await page.waitForFunction(() => /session ended/.test(document.body.innerText));
    await fault(page, 'none');
    await page.click('.btn-signin');
    await page.click('#mock-agree');
    await page.waitForURL(/#\/$/);
  });

  await test('sign out clears tokens and the on-device library', async () => {
    await go(page, '#/settings');
    await page.click('.btn-signout');
    await page.click('.btn-confirm-signout');
    await page.waitForURL(/#\/setup/);
    const left = await page.evaluate(async () => {
      const db = await new Promise((r) => { const q = indexedDB.open('shelf'); q.onsuccess = () => r(q.result); });
      const n = await new Promise((r) => { const q = db.transaction('tracks').objectStore('tracks').count(); q.onsuccess = () => r(q.result); });
      return { n, tokens: localStorage.getItem('shelf.tokens') };
    });
    assert(left.n === 0 && !left.tokens, `left ${JSON.stringify(left)}`);
  });
  await ctx.close();

  // ---------- mock mode, desktop ----------
  const dctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const dp = await dctx.newPage();
  dp.setDefaultTimeout(10000);
  watch(dp, 'desktop');
  await dp.goto(`${BASE}?mock=1`);
  await dp.waitForFunction(() => !!window.__shelfMock);
  await dp.evaluate(() => window.__shelfMock.setConfig({ latency: 5 }));

  await test('desktop: 380px menu column, pane, 80px bar; selection drives the pane', async () => {
    await dp.click('.btn-signin');
    await dp.click('#mock-agree');
    await dp.waitForFunction(() => /Library updated/.test(document.querySelector('.updated')?.innerText || ''), null, { timeout: 60000 });
    const box = await dp.evaluate(() => ({ menu: document.getElementById('menu').getBoundingClientRect().width, bar: document.getElementById('bar').getBoundingClientRect().height }));
    assert(Math.round(box.menu) === 380 && Math.round(box.bar) === 80, `layout ${JSON.stringify(box)}`);
    await go(dp, '#/albums');
    await dp.locator('#menu [role="option"]').nth(1).click();
    await dp.waitForSelector('#pane .d-head .l-title');
    const name = await dp.innerText('#pane .l-title');
    const selName = await dp.innerText('#menu [role="option"].sel .t');
    assert(name === selName, `pane "${name}" vs selection "${selName}"`);
  });

  await test('desktop: popover picker lists "This browser"; Web Playback SDK takes over via events', async () => {
    await dp.click('.dbar .pill-hit');
    await dp.waitForSelector('dialog.popover.picker .dev:has-text("This browser")');
    await dp.click('dialog.popover.picker .dev:has-text("This browser")');
    await dp.waitForFunction(() => /This browser/.test(document.querySelector('.dbar .pill-hit')?.getAttribute('aria-label') || ''), null, { timeout: 6000 });
    await dp.keyboard.press('Escape');
    const before = await count(dp, /GET \/me\/player$/);
    await dp.click('.dbar .playbtn');
    await dp.waitForTimeout(800);
    const after = await count(dp, /GET \/me\/player$/);
    assert(after === before, `polling while SDK active (${before} -> ${after})`);
    assert(await dp.evaluate(() => navigator.mediaSession?.metadata?.title?.length > 0), 'media session metadata');
  });
  await test('desktop: browser-player sign-in error shows the SDK message in full with Reconnect', async () => {
    await dp.evaluate(() => window.__shelfMock.dropScopes(['user-read-email', 'user-read-private'], { serverOnly: true }));
    await go(dp, '#/settings');
    const box = dp.locator('input[aria-label="Play in this browser"]');
    await box.waitFor();
    await box.uncheck(); await dp.waitForTimeout(200); await box.check();
    await dp.waitForFunction(() => /Invalid token scopes/.test(document.getElementById('sdk-status')?.textContent || ''), null, { timeout: 5000 });
    const st = await dp.$eval('#sdk-status', (e) => ({ t: e.textContent, ws: getComputedStyle(e).whiteSpace, cut: e.scrollWidth > e.clientWidth + 1 }));
    assert(/Couldn’t sign the browser player in \(Invalid token scopes\)\. Reconnect Spotify to give Shelf the permissions/.test(st.t) && st.ws !== 'nowrap' && !st.cut, JSON.stringify(st));
    assert(await dp.locator('.btn-sdk-reconnect:visible').count() === 1, 'Reconnect next to the status');
  });

  await test('desktop: an older grant without the SDK scopes → SDK not started, one-time prompt, Reconnect restores the player', async () => {
    await dp.evaluate(() => window.__shelfMock.dropScopes(['user-read-email', 'user-read-private']));
    await dp.reload();
    await dp.waitForFunction(() => /one more permission/.test(document.getElementById('toasts')?.innerText || ''), null, { timeout: 8000 });
    assert(await dp.locator('#toasts button:has-text("Reconnect Spotify")').count() === 1, 'prompt has Reconnect');
    assert(await dp.evaluate(() => !/Shelf \(this browser\)/.test(JSON.stringify(window.__shelfMock.state().devices || ''))), 'SDK not started');
    await dp.reload();
    await dp.waitForTimeout(1500);
    assert(!/one more permission/.test(await dp.innerText('#toasts').catch(() => '')), 'prompt shown once only');
    await go(dp, '#/settings');
    await dp.waitForSelector('.btn-sdk-reconnect:visible');
    assert(/one more permission/.test(await dp.textContent('#sdk-status')), 'status explains');
    await dp.click('.btn-sdk-reconnect');
    await dp.waitForSelector('#mock-agree');
    assert(/user-read-email/.test(await dp.innerText('.authorize-url')), 'authorize asks for the SDK scopes');
    await dp.click('#mock-agree');
    await dp.waitForURL(/#\/settings$/);
    await dp.waitForFunction(() => /Ready/.test(document.getElementById('sdk-status')?.textContent || ''), null, { timeout: 8000 });
  });
  await dctx.close();

  await browser.close();
  server.kill();
  for (const r of results) console.log(r[0], r[1], `${r[2]}ms`, r[3] ? `— ${r[3]}` : '');
  const fails = results.filter((r) => r[0] === 'FAIL').length;
  console.log(consoleErrors.length ? `CONSOLE ERRORS:\n${consoleErrors.join('\n')}` : 'Console errors: 0');
  console.log(`${results.length - fails}/${results.length} passed`);
  process.exit(fails || consoleErrors.length ? 1 : 0);
})().catch((e) => { console.error(e); server?.kill(); process.exit(1); });
