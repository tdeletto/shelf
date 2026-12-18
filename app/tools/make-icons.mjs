// Render PNG icons from an SVG with Playwright. Prefers ../design/icon.svg when present.
// Usage: node app/tools/make-icons.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { readFileSync, existsSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const designIcon = join(app, '..', 'design', 'icon.svg');
const svgPath = join(app, 'icons', 'icon.svg');
if (existsSync(designIcon)) copyFileSync(designIcon, svgPath);
const svg = readFileSync(svgPath, 'utf8');

const browser = await chromium.launch();
const page = await browser.newPage();
const out = [
  ['icon-192.png', 192, 0], ['icon-512.png', 512, 0], ['apple-touch-icon.png', 180, 0],
  ['icon-512-maskable.png', 512, 0], // the SVG is full-bleed with marks inside the safe zone
];
for (const [name, size] of out) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0}svg{width:${size}px;height:${size}px;display:block}</style>${svg}`);
  await page.screenshot({ path: join(app, 'icons', name), omitBackground: false });
}
await browser.close();
console.log('icons written');
