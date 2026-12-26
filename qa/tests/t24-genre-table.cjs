// Round 16: the real genre table in a real browser (no mock source): loads, right answers, offline, speed.
const { chromium, signedIn } = require('./lib.cjs');
const { test, assert, summary } = require('./runner.cjs');
(async () => {
  const browser = await chromium.launch(); const sink = [];
  const { page: p, ctx } = await signedIn(browser, 'phone', { sink });
  const real = (fn, arg) => p.evaluate(`(async (arg) => { const m = (f) => import(new URL('js/' + f, location.href).href); const ag = await m('artistgenres.js'); ag.setSource(null); return (${fn})(ag, m, arg); })(${JSON.stringify(arg ?? null)})`);
  await test('Known artists get sensible genres; unknown and malformed ids get none', async () => {
    const r = await real(async (ag) => { await ag.load(); const is = (id, g) => ag.genresOf(id).some((n) => ag.covers(g, n)); return { wilco: is('2QoU3awHVdcHS8LrZEKvSM', 'Folk'), miles: is('0kbYTNQb4Pb1rPbbaF0pT4', 'Jazz'), marley: is('2QsynagSdAqZj3U9HgDzjD', 'Reggae'), metallica: is('2ye2Wgw4gimLv2eAKyk1NB', 'Metal'), bach: is('5aIqB5nVVvmFsvSdExz408', 'Classical'), notJazz: !is('2ye2Wgw4gimLv2eAKyk1NB', 'Jazz'), none: !ag.genresOf('0000000000000000000000').length && !ag.genresOf('x').length }; });
    assert(Object.values(r).every(Boolean), JSON.stringify(r));
  });
  await test('Every record resolves; keys are sorted; no empty names', async () => {
    const r = await real(async () => { const j = await (await fetch('data/genres.json')).json(); const b = new DataView(await (await fetch('data/artists.bin')).arrayBuffer()); let bad = 0; let prev = -1; for (let i = 0; i < b.byteLength; i += 8) { const k = b.getUint8(i) * 2 ** 32 + b.getUint32(i + 1); const s = (b.getUint8(i + 5) << 16) | b.getUint16(i + 6); if (k <= prev || !j.sets[s]?.length) bad++; prev = k; } return { n: b.byteLength / 8, bad, empty: j.names.filter((x) => !x.trim()).length, range: j.sets.flat().every((i) => i < j.names.length) }; });
    assert(r.n > 100000 && !r.bad && !r.empty && r.range, JSON.stringify(r)); return JSON.stringify(r);
  });
  await test('5,000 songs by real artists: genre sheet counts are quick with the processor slowed 4x', async () => {
    const c = await ctx.newCDPSession(p); await c.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const ms = await real(async (ag, m) => { const f = await m('genrefilter.js'); const b = new DataView(await (await fetch('data/artists.bin')).arrayBuffer()); const A = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'; const ids = Array.from({ length: 1500 }, (_, i) => { const o = i * 90 * 8; let n = (BigInt(b.getUint8(o)) << 32n | BigInt(b.getUint32(o + 1))) << 88n; let s = ''; for (let k = 0; k < 22; k++) { s = A[Number(n % 62n)] + s; n /= 62n; } return s; }); const songs = Array.from({ length: 5000 }, (_, i) => ({ id: `s${i}`, artists: [{ id: ids[i % 1500] }] })); const t = performance.now(); const o = f.options('songs', songs); return { ms: Math.round(performance.now() - t), known: o.known, kept: o.kept.length, more: o.more.length }; });
    await c.send('Emulation.setCPUThrottlingRate', { rate: 1 }); assert(ms.ms < 1500 && ms.known === 1 && ms.kept > 15, JSON.stringify(ms)); return JSON.stringify(ms);
  });
  await test('The table is not in the app download, is cached on first use, and then works offline', async () => {
    await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForTimeout(1500); await real(async (ag) => { await ag.load(); });
    const keys = await p.evaluate(async () => Object.fromEntries(await Promise.all((await caches.keys()).map(async (k) => [k.replace(/-[0-9a-f]{10}$/, ''), (await (await caches.open(k)).keys()).filter((r) => r.url.includes('/data/')).length])))); assert(keys['shelf-data'] === 2 && keys['shelf-shell'] === 0, JSON.stringify(keys));
    await ctx.setOffline(true); await p.reload(); await p.waitForTimeout(1200); const ok = await real(async (ag) => { await ag.load(); return ag.genresOf('0kbYTNQb4Pb1rPbbaF0pT4').length > 0; }); await ctx.setOffline(false); assert(ok);
  });
  await test('No console errors', async () => assert(!sink.length, JSON.stringify(sink.slice(0, 4))));
  await browser.close(); summary();
})();
