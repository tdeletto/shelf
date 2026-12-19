// Deterministic fake catalog + library for mock mode. No real artists, no copyrighted art:
// names are generated from word lists and artwork is a solid-colour SVG.
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ADJ = ['Silver', 'Quiet', 'Electric', 'Golden', 'Paper', 'Velvet', 'Hollow', 'Neon', 'Wild', 'Northern', 'Crimson', 'Lazy', 'Broken', 'Bright', 'Midnight', 'Little', 'Lucky', 'Distant', 'Cold', 'Sunday', 'Glass', 'Faded', 'Secret', 'Static', 'Gentle'];
const NOUN = ['Rivers', 'Owls', 'Machines', 'Lanterns', 'Wolves', 'Harbours', 'Comets', 'Gardens', 'Satellites', 'Foxes', 'Echoes', 'Mountains', 'Tigers', 'Pilots', 'Saints', 'Ghosts', 'Dreamers', 'Waves', 'Strangers', 'Kites'];
const FIRST = ['Ada', 'Bruno', 'Clara', 'Dmitri', 'Esme', 'Felix', 'Greta', 'Hugo', 'Iris', 'Jonah', 'Kaia', 'Leon', 'Mira', 'Nico', 'Odette', 'Pablo', 'Quinn', 'Rosa', 'Sami', 'Tova', 'Ulla', 'Viktor', 'Wren', 'Yara', 'Zane', 'Élodie', 'Åsa', 'Øystein'];
const LAST = ['Marchand', 'Okafor', 'Lindqvist', 'Moreau', 'Tanaka', 'Silva', 'Novak', 'Brennan', 'Haddad', 'Kowalski', 'Ferreira', 'Ahn', 'Delacroix', 'Ivanova', 'Mendes', 'Varga', 'Quill', 'Ostrander'];
const WORD = ['Light', 'Summer', 'Road', 'Heart', 'Night', 'Fire', 'Rain', 'Home', 'Gold', 'Blue', 'Stone', 'Dream', 'River', 'Shadow', 'Morning', 'Ocean', 'City', 'Sky', 'Paper', 'Echo', 'Glass', 'Winter', 'Dust', 'Signal', 'Orbit', 'Velvet', 'Honey', 'Thunder', 'Mirror', 'Harbor'];
const TAIL = ['Song', 'Blues', 'Waltz', 'Theme', 'Lullaby', 'Anthem', 'Interlude', 'Reprise', 'Parade', 'Letter', 'Dance', 'Ballad'];
export const MOCK_GENRES = ['rock', 'pop', 'hip hop', 'jazz', 'classical', 'electronic', 'r&b', 'soul', 'country', 'folk', 'blues', 'metal', 'punk', 'indie', 'alternative', 'reggae', 'latin', 'funk', 'ambient', 'singer-songwriter', 'bossa nova', 'shoegaze'];

const B62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function colorArt(seedStr) {
  let h = 0;
  for (const c of seedStr) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const hex = `hsl(${h % 360} ${35 + (h >>> 9) % 40}% ${30 + (h >>> 17) % 35}%)`;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'><rect width='1' height='1' fill='${hex}'/></svg>`;
  const url = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  return [640, 300, 64].map((s) => ({ url, width: s, height: s }));
}

export function generate(seed = 20261218) {
  const r = mulberry32(seed);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const pick = (a) => a[Math.floor(r() * a.length)];
  const id = () => Array.from({ length: 22 }, () => B62[Math.floor(r() * 62)]).join('');
  const used = new Set();
  const unique = (fn) => { for (let i = 0; i < 50; i++) { const n = fn(); if (!used.has(n)) { used.add(n); return n; } } const n = `${fn()} ${used.size}`; used.add(n); return n; };

  const artistName = () => {
    const k = r();
    if (k < 0.3) return `The ${pick(ADJ)} ${pick(NOUN)}`;
    if (k < 0.65) return `${pick(FIRST)} ${pick(LAST)}`;
    if (k < 0.85) return `${pick(ADJ)} ${pick(NOUN)}`;
    if (k < 0.93) return `${int(2, 999)} ${pick(NOUN)}`;
    return `${pick(FIRST)} & the ${pick(NOUN)}`;
  };
  const title = (n) => Array.from({ length: n }, () => pick(WORD)).join(' ');
  const trackName = () => { const k = r(); return k < 0.5 ? title(int(1, 3)) : k < 0.8 ? `${pick(WORD)} ${pick(TAIL)}` : `The ${title(2)}`; };

  const artists = [];
  const albums = [];
  const tracks = [];
  for (let i = 0; i < 260; i++) {
    const g = new Set([pick(MOCK_GENRES)]);
    if (r() < 0.5) g.add(pick(MOCK_GENRES));
    const a = { id: id(), name: unique(artistName), genres: [...g], albums: [] };
    a.images = colorArt(a.id);
    artists.push(a);
  }
  for (const a of artists) {
    const n = int(2, 6);
    for (let j = 0; j < n; j++) {
      const k = r();
      const type = k < 0.72 ? 'album' : k < 0.93 ? 'single' : 'compilation';
      const year = int(1965, 2025);
      const al = {
        id: id(), name: type === 'single' ? trackName() : r() < 0.2 ? `${title(2)} (Deluxe Edition)` : title(int(1, 3)),
        type, year, date: `${year}-${String(int(1, 12)).padStart(2, '0')}-${String(int(1, 28)).padStart(2, '0')}`,
        artistIds: [a.id], trackIds: [],
      };
      al.images = colorArt(al.id);
      const count = type === 'single' ? int(1, 3) : type === 'compilation' ? int(15, 22) : int(8, 14);
      for (let t = 0; t < count; t++) {
        const tr = { id: id(), name: trackName(), albumId: al.id, artistIds: [a.id], no: t + 1, disc: 1, dur: int(95, 420) * 1000, explicit: r() < 0.12 };
        tracks.push(tr);
        al.trackIds.push(tr.id);
      }
      albums.push(al);
      a.albums.push(al.id);
    }
  }
  // One big two-disc album to exercise album track paging (> 50 tracks).
  const big = albums.find((al) => al.type === 'album');
  big.name = `${big.name} (Complete Sessions)`;
  for (let t = big.trackIds.length; t < 64; t++) {
    const tr = { id: id(), name: trackName(), albumId: big.id, artistIds: [...big.artistIds], no: 0, disc: 1, dur: int(95, 420) * 1000, explicit: false };
    tracks.push(tr);
    big.trackIds.push(tr.id);
  }
  const byId = (list) => new Map(list.map((x) => [x.id, x]));
  const T = byId(tracks);
  big.trackIds.forEach((tid, i) => { const tr = T.get(tid); tr.disc = i < 32 ? 1 : 2; tr.no = i < 32 ? i + 1 : i - 31; });

  // Library: 150 artists' worth of music.
  const libArtists = artists.slice(0, 150);
  const libAlbumPool = libArtists.flatMap((a) => a.albums);
  // features: some tracks credit a second library artist
  for (const tr of tracks) if (r() < 0.06) { const other = pick(libArtists).id; if (!tr.artistIds.includes(other)) tr.artistIds.push(other); }

  const shuffled = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const A = byId(albums);
  const savedAlbumIds = shuffled(libAlbumPool.filter((x) => A.get(x).type !== 'single')).slice(0, 400);
  if (!savedAlbumIds.includes(big.id)) savedAlbumIds[0] = big.id;
  const libTrackPool = libAlbumPool.flatMap((x) => A.get(x).trackIds);
  const likedIds = shuffled(libTrackPool).slice(0, 5000);
  const now = Date.UTC(2026, 11, 1);
  const stamp = (i, step) => new Date(now - i * step).toISOString().replace(/\.\d+Z$/, 'Z');
  const savedAlbums = savedAlbumIds.map((x, i) => [x, stamp(i, 86_400_000)]);
  const liked = likedIds.map((x, i) => [x, stamp(i, 3_600_000 * 3)]);
  const followed = [...shuffled(libArtists).slice(0, 60), ...artists.slice(150, 160)].map((a) => a.id);

  const plTracks = (n) => shuffled(tracks).slice(0, n).map((t) => t.id);
  const playlists = [
    { id: id(), name: 'Road Trip', owner: 'mockuser', collaborative: false, trackIds: plTracks(120) },
    { id: id(), name: 'Deep Focus', owner: 'mockuser', collaborative: false, trackIds: plTracks(350) },
    { id: id(), name: 'Everything, Ever', owner: 'mockuser', collaborative: false, trackIds: plTracks(1200) },
    { id: id(), name: 'Empty for Now', owner: 'mockuser', collaborative: false, trackIds: [] },
    { id: id(), name: 'Friends Mix', owner: 'friend', ownerName: 'A Friend', collaborative: true, trackIds: plTracks(45) },
    { id: id(), name: 'Someone Else’s Picks', owner: 'otheruser', ownerName: 'Other User', collaborative: false, trackIds: plTracks(60) },
    { id: id(), name: 'Private Radio', owner: 'thirdparty', ownerName: 'Third Party', collaborative: false, locked: true, trackIds: plTracks(30) },
  ];
  playlists[0].description = 'Songs for the long drive. <a href="spotify:playlist:x">Windows down</a>, volume up.';
  playlists[1].description = 'Quiet, steady music for reading, writing and thinking. Mostly instrumental, mostly slow, with the odd vocal track where it helps the mood rather than breaking it. Updated whenever something new fits.';
  for (const p of playlists) p.images = colorArt(p.id);

  // v1.4: a prolific catalogue artist who isn't in the library, so Popular and All releases need
  // "Show more" after 30, with re-releases ("- Remastered", "(Live)", singles of album songs)
  // to exercise de-duplication, and guest spots on other artists' records for "Appears on".
  const pro = { id: id(), name: 'The Endless Harbours', genres: ['indie', 'folk'], albums: [] };
  pro.images = colorArt(pro.id);
  artists.push(pro);
  const addAlbum = (type, name, year) => {
    const al = { id: id(), name, type, year, date: `${year}-0${int(1, 9)}-1${int(0, 9)}`, artistIds: [pro.id], trackIds: [] };
    al.images = colorArt(al.id);
    albums.push(al); A.set(al.id, al); pro.albums.push(al.id);
    return al;
  };
  const addTrack = (al, name, dur) => {
    const tr = { id: id(), name, albumId: al.id, artistIds: [pro.id], no: al.trackIds.length + 1, disc: 1, dur, explicit: false };
    tracks.push(tr); T.set(tr.id, tr); al.trackIds.push(tr.id);
    return tr;
  };
  const comp = addAlbum('compilation', 'Harbour Lights: The Best Of', 2020);
  const live = addAlbum('compilation', 'Live at the Lantern', 2016);
  const songNames = new Set();
  for (let y = 2025, n = 0; n < 36; n++, y--) {
    const al = addAlbum('album', `${title(int(1, 2))} ${n + 1}`, y);
    for (let k = 0; k < 10; k++) {
      let nm = trackName();
      for (let g = 0; songNames.has(nm.toLowerCase()) && g < 20; g++) nm = `${trackName()} ${n + 1}`;
      if (songNames.has(nm.toLowerCase())) nm = `${nm} (${n + 1}.${k + 1})`;
      songNames.add(nm.toLowerCase());
      const tr = addTrack(al, nm, int(150, 330) * 1000);
      // Re-releases right after the original, so the first search page holds duplicates.
      if (k === 0 && n < 12) addTrack(comp, `${nm} - Remastered 2011`, tr.dur + 1000);
      if (k === 1 && n < 12) addTrack(live, `${nm} (Live)`, tr.dur + 25000);
      if (k === 2 && n < 14) addTrack(addAlbum('single', nm, y), nm, tr.dur);
    }
  }
  addAlbum('compilation', 'Rarities', 2012).trackIds.length || addTrack(albums[albums.length - 1], 'Rarity', 200000);
  // Guest spots on records by artists outside the library.
  for (const other of artists.slice(200, 215)) {
    const al = A.get(other.albums[0]);
    const tr = T.get(al.trackIds[0]);
    if (!tr.artistIds.includes(pro.id)) tr.artistIds.push(pro.id);
  }

  return { artists, albums, tracks, A: byId(artists), AL: A, T, savedAlbums, liked, followed, playlists, pro: pro.id };
}
