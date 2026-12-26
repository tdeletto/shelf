// Which genres an artist belongs to. Spotify gives this tier no artist genres, so Shelf ships its own
// table (data/genres.json + data/artists.bin, built from MusicBrainz and Wikidata by tools/build-genres.py) and looks
// artists up on the device: nothing about the library leaves it.
// artists.bin: 8-byte records sorted by key: the top 40 bits of the Spotify id, then a 24-bit index
// into genres.json "sets" (each a list of indexes into "names").
import * as bus from './bus.js';

let table = null;      // { names, sets, view, count }
let source = null;     // mock mode: (artistId) => string[]
let loading = null;
const cache = new Map();

export const setSource = (fn) => { source = fn; };
export const ready = () => !!(source || table);

export function load() {
  if (ready()) return Promise.resolve();
  loading ||= Promise.all([
    fetch('data/genres.json').then((r) => { if (!r.ok) throw new Error('genres'); return r.json(); }),
    fetch('data/artists.bin').then((r) => { if (!r.ok) throw new Error('genres'); return r.arrayBuffer(); }),
  ]).then(([meta, buf]) => {
    table = { names: meta.names, sets: meta.sets, view: new DataView(buf), count: buf.byteLength / 8 };
    cache.clear();
    bus.emit('genres:ready');
  }).catch(() => { loading = null; throw new Error('Couldn’t load the genre list. Check your connection and try again.'); });
  return loading;
}

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** Top 40 bits of a 22-character base-62 Spotify id. */
export function keyOf(id) {
  if (!/^[0-9A-Za-z]{22}$/.test(id)) return -1;
  let n = 0n;
  for (const c of id) n = n * 62n + BigInt(DIGITS.indexOf(c));
  return Number(n >> 88n);
}

/** Genre names for an artist ([] when unknown). */
export function genresOf(id) {
  if (source) return source(id) || [];
  if (!table) return [];
  let out = cache.get(id);
  if (out) return out;
  out = [];
  const key = keyOf(id);
  let lo = 0; let hi = table.count - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const k = table.view.getUint8(mid * 8) * 2 ** 32 + table.view.getUint32(mid * 8 + 1);
    if (k === key) {
      const set = (table.view.getUint8(mid * 8 + 5) << 16) | table.view.getUint16(mid * 8 + 6);
      out = table.sets[set].map((i) => table.names[i]);
      break;
    }
    if (k < key) lo = mid + 1; else hi = mid - 1;
  }
  cache.set(id, out);
  return out;
}

// ---------- does "Folk" cover "indie folk"? ----------
const norm = (s) => ` ${s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/\br ?n ?b\b/g, 'r and b')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\brhythm and blues\b/g, 'r and b').replace(/\bhip ?hop\b/g, 'hip hop').trim()} `;
// Styles that belong to a broad genre without naming it.
const FAMILY = {
  'hip hop': 'rap|trap|grime|drill|g funk|boom bap|turntablism|crunk|horrorcore|dirty south|phonk|nerdcore|rapcore|rapping',
  electronic: 'electronica|electro|techno|house|trance|dubstep|drum and bass|idm|ambient|downtempo|trip hop|synth pop|synthpop|electropop|electroclash|edm|chillwave|synthwave|breakbeat|big beat|jungle|uk garage|chill out|electronic dance|hardstyle|psytrance|industrial|ebm|dark wave|darkwave|indietronica|breaks|future bass|glitch|vaporwave|chiptune|breakcore|bassline|darksynth|hyperpop|phonk|gabber|happy hardcore|neurofunk|rave|digicore|aggrotech|minimal synth|coldwave|future garage|folktronica|electroacoustic|electronicore|chillout',
  dance: 'disco|house|techno|trance|eurodance|edm|garage house|drum and bass|dubstep|electro|hi nrg',
  latin: 'salsa|reggaeton|bossa nova|samba|cumbia|bachata|merengue|tango|mpb|musica popular brasileira|mariachi|bolero|ranchera|norteno|corrido|regional mexican|latin american|tropicalia|son cubano|vallenato|banda sinaloense|regional mexicano|sertanejo|sierreno|mambo|bolero',
  country: 'bluegrass|honky tonk|americana|nashville sound|western swing',
  folk: 'americana|singalong|sea shanty|celtic music|neofolk|folktronica|celtic|narodnozabavna glasba',
  metal: 'metalcore|deathcore|grindcore|djent|nu metal|deathgrind|blackgaze|goregrind|electronicore|crossover thrash|mathcore',
  punk: 'emo|screamo|riot grrrl|oi|hardcore punk|post hardcore|melodic hardcore|queercore|powerviolence|easycore',
  reggae: 'dub|dancehall|ska|rocksteady|ragga|roots reggae',
  soul: 'motown|northern soul|quiet storm',
  'r and b': 'new jack swing|quiet storm|urban contemporary',
  classical: 'baroque|opera|symphony|chamber music|orchestral|orchestra|early music|renaissance music|choral|minimal music|romantic music|art music|gregorian chant|string quartet|medieval|renaissance|minimalism|electroacoustic',
  jazz: 'bebop|hard bop|big band|swing|dixieland|ragtime|bossa nova|post bop|free improvisation',
  ambient: 'drone|new age|space music|chillout|dungeon synth',
  rock: 'grunge|shoegaze|shoegazing|krautrock|new wave|post punk|rockabilly|britpop|jangle pop|surf music|punk|emo|post hardcore|jam band|neo psychedelia|heavy psych|aor|symphonic prog|gothic|surf|psychedelic|visual kei|deathrock|rock n roll',
  pop: 'synthpop|synth pop|britpop|electropop|europop|k pop|j pop|disco|schlager|chanson|new wave|mandopop|cantopop|hyperpop|kayokyoku|idol kayo|doo wop',
  indie: 'lo fi',
  alternative: 'indie rock|grunge|shoegaze|shoegazing|britpop|post punk',
  'singer songwriter': 'singer songwriter music',
  shoegaze: 'shoegazing',
};
const pairs = new Map();
export function covers(genre, name) {
  const k = `${genre}|${name}`;
  let hit = pairs.get(k);
  if (hit === undefined) {
    const g = norm(genre); const n = norm(name);
    hit = g.trim() !== '' && (n.includes(g) || (FAMILY[g.trim()] || '').split('|').some((f) => f && n.includes(` ${f} `)));
    pairs.set(k, hit);
  }
  return hit;
}
