// Regenerate the PRECACHE block in sw.js: every shell file, and a VERSION hash of their contents.
// Run after changing app files: node app/tools/build-sw.mjs
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['data', 'tests', 'tools', 'sw.js', 'README.md', 'node_modules']);
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    if (SKIP.has(name) || name.startsWith('.')) continue;
    const p = join(dir, name);
    const rel = relative(app, p).split('\\').join('/');
    if (rel === 'js/mock' || /^fonts\/LICENSE/.test(rel)) continue; // dev-only mock; licence texts
    if (statSync(p).isDirectory()) walk(p); else files.push(rel);
  }
})(app);
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(app, f)));
const version = hash.digest('hex').slice(0, 10);
// The genre table is large and rarely changes: cached on first use, under its own version.
const dataHash = createHash('sha256');
for (const f of ['data/genres.json', 'data/artists.bin']) dataHash.update(readFileSync(join(app, f)));
const dataVersion = dataHash.digest('hex').slice(0, 10);
const block = `// PRECACHE-START\nconst VERSION = '${version}';\nconst DATA_VERSION = '${dataVersion}';\nconst PRECACHE = ${JSON.stringify(['./', ...files], null, 2)};\n// PRECACHE-END`;
const swPath = join(app, 'sw.js');
const sw = readFileSync(swPath, 'utf8').replace(/\/\/ PRECACHE-START[\s\S]*?\/\/ PRECACHE-END/, block);
writeFileSync(swPath, sw);
console.log(`sw.js: ${files.length} files, version ${version}`);
