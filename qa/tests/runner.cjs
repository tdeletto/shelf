const results = [];
async function test(name, fn) {
  const t = Date.now();
  try { const note = await fn(); results.push(['PASS', name, Date.now() - t, note || '']); console.log('PASS', name, note || ''); }
  catch (e) { results.push(['FAIL', name, Date.now() - t, e.message.split('\n')[0]]); console.log('FAIL', name, '::', e.message.split('\n').slice(0, 3).join(' | ')); }
}
const assert = (c, msg) => { if (!c) throw new Error(msg); };
function summary() { const f = results.filter((r) => r[0] === 'FAIL').length; console.log(`\n${results.length - f}/${results.length} passed`); return f; }
module.exports = { test, assert, summary, results };
