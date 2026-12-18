// QA harness helpers (Tester's own; independent of app/tests).
const { chromium, devices } = require('playwright');
const BASE = process.env.SHELF_BASE || 'http://127.0.0.1:8000/';
const SHOTS = require('path').join(__dirname, '..', 'shots');

const VIEWPORTS = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, userAgent: devices['iPhone 13'].userAgent },
  pixel7: { ...devices['Pixel 7'], deviceScaleFactor: 1 },
  ipad: { ...devices['iPad (gen 7)'], deviceScaleFactor: 1 },
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  wide: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};

function watch(page, sink, label = '') {
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) sink.push(`[${label}] ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => sink.push(`[${label}] pageerror: ${e.message}`));
}

async function signedIn(browser, vp = 'phone', { colorScheme = 'light', reducedMotion = 'no-preference', base = BASE, sink = [], latency = 5, label } = {}) {
  const ctx = await browser.newContext({ ...VIEWPORTS[vp], colorScheme, reducedMotion });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  watch(page, sink, label || vp);
  await page.goto(`${base}?mock=1`);
  await page.waitForFunction(() => !!window.__shelfMock);
  await page.evaluate((l) => window.__shelfMock.setConfig({ latency: l, fault: 'none' }), latency);
  await page.waitForSelector('.btn-signin');
  await page.click('.btn-signin');
  await page.waitForSelector('#mock-agree');
  await page.$eval('#mock-agree', (b) => b.click());
  await page.waitForFunction(() => !!localStorage.getItem('shelf.tokens'));
  await page.waitForFunction(() => /Library updated/.test(document.body.innerText), null, { timeout: 60000 });
  return { ctx, page };
}
const go = async (page, hash, wait = 400) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(wait); };
const shot = (page, name, opts = {}) => page.screenshot({ path: `${SHOTS}/${name}.png`, ...opts });
const reqLog = (page) => page.evaluate(() => window.__shelfMock.log.map((e) => `${e[0]} ${e[1]}`));
module.exports = { chromium, BASE, VIEWPORTS, watch, signedIn, go, shot, reqLog, SHOTS };
