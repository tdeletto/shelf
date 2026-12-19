// Generates /home/user/shelf/design/reference.html and icons.svg
const fs = require('fs');
const ICONS = require('./icons.js');
const OUT = '/home/user/shelf/design/';

const ic = (name, cls = '') => {
  const i = ICONS[name]; if (!i) throw new Error('icon ' + name);
  const attrs = i.fill
    ? 'fill="currentColor" stroke="none"'
    : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  return `<svg class="i ${cls}" viewBox="0 0 24 24" ${attrs} aria-hidden="true">${i.d}</svg>`;
};

// ---------- placeholder artwork (stand-ins for real cover art) ----------
const ARTS = [
  ['#2E4A62', '<rect y="62" width="100" height="38" fill="#24394D"/><circle cx="50" cy="62" r="20" fill="#E8D9B5"/><rect y="62" width="100" height="1.5" fill="#E8D9B5"/>'],
  ['#C9B79C', '<rect x="0" y="18" width="100" height="10" fill="#3B2F2A"/><rect x="0" y="38" width="100" height="10" fill="#3B2F2A"/><rect x="0" y="58" width="100" height="10" fill="#3B2F2A"/><rect x="0" y="78" width="100" height="10" fill="#3B2F2A"/>'],
  ['#7A2E2A', '<circle cx="50" cy="50" r="30" fill="none" stroke="#F0E6D2" stroke-width="8"/>'],
  ['#D8D2C4', '<rect x="22" y="22" width="56" height="56" fill="#2D5B4F"/><rect x="40" y="40" width="20" height="20" fill="#D8D2C4"/>'],
  ['#1E1E1E', '<path d="M15 70a35 35 0 0 1 70 0z" fill="#E2876B"/>'],
  ['#8BA6A0', '<path d="M50 18L84 80H16z" fill="#F4EFE6"/>'],
  ['#E9C46A', '<circle cx="36" cy="40" r="22" fill="#264653"/><circle cx="66" cy="64" r="14" fill="#F4EFE6"/>'],
  ['#3D405B', '<path d="M10 90a40 40 0 0 1 80 0" fill="none" stroke="#F2CC8F" stroke-width="6"/><path d="M26 90a24 24 0 0 1 48 0" fill="none" stroke="#F2CC8F" stroke-width="6"/>'],
  ['#EDE7DC', '<g fill="#A3402B"><circle cx="30" cy="30" r="6"/><circle cx="50" cy="30" r="6"/><circle cx="70" cy="30" r="6"/><circle cx="30" cy="50" r="6"/><circle cx="50" cy="50" r="6"/><circle cx="70" cy="50" r="6"/><circle cx="30" cy="70" r="6"/><circle cx="50" cy="70" r="6"/><circle cx="70" cy="70" r="6"/></g>'],
  ['#5B6E4E', '<rect x="44" y="12" width="12" height="76" fill="#E6E2D3"/><rect x="12" y="44" width="76" height="12" fill="#E6E2D3"/>'],
  ['#B7C4CF', '<circle cx="50" cy="50" r="34" fill="#1F2A36"/><circle cx="50" cy="50" r="6" fill="#B7C4CF"/>'],
  ['#F0D9C9', '<rect x="14" y="14" width="34" height="72" fill="#6B3A2E"/><rect x="52" y="14" width="34" height="34" fill="#C9573D"/>'],
];
const art = (n, cls = 'art') => `<div class="${cls}" role="img" aria-label="Album artwork"><svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice"><rect width="100" height="100" fill="${ARTS[n][0]}"/>${ARTS[n][1]}</svg></div>`;

const logo = (s = '') => `<span class="sp-logo ${s}" aria-label="Spotify">Spotify logo</span>`;

// ---------- building blocks ----------
const back = (label) => `<button class="back" aria-label="Back to ${label}">${ic('chevron-left')}<span>${label}</span></button>`;
const topbar = (l, t, r) => `<header class="topbar"><div class="tb-l">${l || ''}</div><div class="tb-t">${t || ''}</div><div class="tb-r">${r || ''}</div></header>`;
const iconbtn = (name, label, extra = '') => `<button class="iconbtn ${extra}" aria-label="${label}">${ic(name)}</button>`;

const row = ({ t, s, count, artN, sel, playing, hover, chev = true, add, inlib, num, cls = '' }) => `
<div class="row${artN !== undefined ? ' has-art' : ''}${sel ? ' sel' : ''}${playing ? ' playing' : ''}${hover ? ' hover' : ''} ${cls}" role="option"${sel ? ' aria-selected="true"' : ''}>
  ${artN !== undefined ? art(artN) : ''}
  <div class="txt"><div class="t">${t}</div>${s ? `<div class="s">${s}</div>` : ''}</div>
  ${playing ? ic('playing', 'bars') : ''}
  ${count !== undefined ? `<span class="count">${count}</span>` : ''}
  ${add ? `<button class="iconbtn add" aria-label="Add to library">${ic('add-circle')}</button>` : ''}
  ${inlib ? `<button class="iconbtn add on" aria-label="In your library. Remove">${ic('in-library')}</button>` : ''}
  ${chev ? ic('chevron-right', 'chev') : ''}
</div>`;
const card = (rows, label = '') => `<div class="card" role="listbox"${label ? ` aria-label="${label}"` : ''}>${rows.join('')}</div>`;

const pill = (name, icon, remote, compact) => `<button class="pill-hit" aria-label="Output: ${name}. Change"><span class="pill${remote ? ' remote' : ''}${compact ? ' compact' : ''}">${ic(icon)}<span class="pill-name">${name}</span></span></button>`;

const npbar = (o = {}) => `
<div class="npbar" role="region" aria-label="Now playing">
  <div class="np-progress"><span style="width:${o.p || 36}%"></span></div>
  ${art(0, 'art')}
  <div class="txt"><div class="t">${o.t || 'The Long Way Round'}</div><div class="s">${o.s || 'Ida Brennan'}</div></div>
  ${o.iconOnly ? `<button class="pill-hit" aria-label="Output: Kitchen. Change"><span class="pill remote icon-only">${ic('speaker')}</span></button>` : pill(o.dev || 'Kitchen', o.devIcon || 'speaker', o.remote !== false, true)}
  <button class="iconbtn" aria-label="Pause">${ic('pause')}</button>
</div>`;
const npbarIdle = () => `
<div class="npbar idle" role="region" aria-label="Now playing">
  <div class="txt"><div class="s">Nothing playing</div></div>
  ${pill('Choose output', 'speaker', false, true)}
</div>`;

const frame = (label, inner, o = {}) => `
<figure class="shot">
  <figcaption>${label}</figcaption>
  <div class="frame${o.cls ? ' ' + o.cls : ''}" data-theme="${o.theme || 'light'}"><div class="app">${inner}</div>${o.overlay || ''}<div class="homeind"></div></div>
</figure>`;

// ---------- data ----------
const TRACKS = [
  ['Morning on the Quay', '3:42'], ['Harbour Lights', '4:18'], ['The Long Way Round', '3:55'],
  ['Lanterns', '2:47'], ['Salt &amp; Silver', '5:06'], ['Ferry at Nine', '3:31'],
  ['Paper Boats', '4:02'], ['Undertow', '4:44'], ['A Letter Home', '3:19'],
  ['Low Tide', '3:58'], ['Northern Song', '4:21'],
];
const trk = (i, o = {}) => {
  const [t, d] = TRACKS[i];
  const playing = o.playing;
  return `<div class="trk${playing ? ' playing' : ''}${o.sel ? ' sel' : ''}${o.hover ? ' hover' : ''}" role="option"${o.sel ? ' aria-selected="true"' : ''}>
    <span class="n">${playing ? ic('playing', 'bars') : i + 1}</span>
    <span class="tt">${t}</span><span class="d">${d}</span></div>`;
};
const tracklist = (from, to, o = {}) => {
  let h = '';
  for (let i = from; i < to; i++) h += trk(i, { playing: i === 2 && !o.noPlaying, sel: o.sel === i, hover: o.hover === i });
  return `<div class="tracks" role="listbox" aria-label="Tracks">${h}</div>`;
};

// ---------- screens ----------
const scrHome = (o = {}) => `
${topbar('', '<span class="wordmark">Shelf</span>', iconbtn('settings', 'Settings'))}
${o.banner || ''}
<main class="scroll">
  ${card([
    row({ t: 'Artists', count: '142' }),
    row({ t: 'Albums', count: '318', sel: o.sel !== false }),
    row({ t: 'Songs', count: '4,812' }),
    row({ t: 'Playlists', count: '27' }),
    row({ t: 'Genres', count: '20' }),
  ], 'Library')}
  ${card([
    row({ t: 'Search' }),
    row({ t: 'Now Playing', s: 'The Long Way Round · Ida Brennan', playing: true }),
  ])}
  <p class="updated">Library updated 2 hours ago · <button class="link">Refresh</button></p>
</main>
${o.idle ? npbarIdle() : npbar()}`;

const AZ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ#'.split('');
const azIndex = (dim = 'QXZ#', compact = false) => `<nav class="az" aria-label="Jump to letter">${AZ.map((l, i) => compact && i % 2 && l !== '#' ? `<span class="dot">•</span>` : `<span class="${dim.includes(l) ? 'dim' : ''}">${l}</span>`).join('')}</nav>`;

const albumRows1 = [
  ['A', [[0 + 4, 'Afterglow Avenue', 'The Low Lanterns'], [2, 'All the Quiet Rooms', 'Ida Brennan'], [6, 'Atlas of Small Things', 'Marlowe &amp; Finch']]],
  ['B', [[7, 'Blue Hour Radio', 'Kestrel'], [1, 'Brass and Paper', 'The Harbourmen'], [5, 'Bright Coast', 'Lina Okafor']]],
  ['C', [[3, 'Cedar Street Sessions', 'June Halloway'], [10, 'Circles in the Rain', 'Odile Marchand'], [8, 'Cold Water Hymns', 'The Wren Assembly']]],
];
const albumRowsH = [
  ['G', [[9, 'Glasshouse', 'Theo Varga'], [6, 'Gold Leaf', 'Marlowe &amp; Finch']]],
  ['H', [[0, 'Harbour Lights', 'Ida Brennan', 'selplay'], [1, 'Hearts of Oak', 'The Harbourmen'], [7, 'Hollow Bell', 'Kestrel'], [11, 'House of Weather', 'Lina Okafor']]],
  ['I', [[3, 'Indigo Mile', 'June Halloway'], [2, 'Into the Orchard', 'Odile Marchand']]],
];
const albumGroups = (groups, o = {}) => groups.map(([L, items]) => `
  <h2 class="sect" id="sec-${L}">${L}</h2>
  ${card(items.map(([n, t, s, f], k) => row({ t, s, artN: n, sel: f === 'selplay' || (o.selFirst && L === 'A' && k === 0), playing: f === 'selplay', hover: o.hoverRow && L === 'B' && k === 1 })))}`).join('');

const scrAlbums = (o = {}) => `
${topbar(back('Music'), 'Albums', iconbtn('sort', 'Sort albums: A to Z'))}
<main class="scroll has-az">${albumGroups(o.groups || albumRows1, o)}</main>
${azIndex()}
${npbar()}`;

const linerHead = (o = {}) => `
  ${art(0, 'cover')}
  <h1 class="l-title">Harbour Lights</h1>
  <p class="l-artist"><a href="#">Ida Brennan</a></p>
  <p class="l-meta">1979 · Northlight Records · 11 songs, 43 min</p>
  <div class="l-actions">
    <button class="btn solid">${ic('play')}Play</button>
    <button class="btn outline">${ic('shuffle')}Shuffle</button>
    <span class="grow"></span>
    <button class="iconbtn lib on" aria-pressed="true" aria-label="In your library. Remove">${ic('in-library')}</button>
    <button class="iconbtn" aria-label="More">${ic('more')}</button>
  </div>`;
const linerFoot = () => `
  <footer class="l-foot">
    <p>Released 14 March 1979</p>
    <p>© 1979 Northlight Records Ltd.<br>℗ 1979 Northlight Records Ltd.</p>
    <div class="attrib">${logo()}<a class="open-sp" href="#">Open in Spotify ${ic('external')}</a></div>
  </footer>`;

const scrAlbum = () => `
${topbar(back('Albums'), '', iconbtn('more', 'More'))}
<main class="scroll liner">${linerHead()}${tracklist(0, 4)}</main>
${npbar()}`;

const scrAlbumScrolled = () => `
${topbar(back('Albums'), '<span class="tb-fade">Harbour Lights</span>', iconbtn('more', 'More'))}
<main class="scroll liner">
  <div class="tracks-top"></div>
  ${tracklist(3, 11, { sel: 6 })}
  ${linerFoot()}
</main>
${npbar()}`;

const scrub = (p = 36, a = '1:24', b = '3:55', cls = '') => `
<div class="scrub ${cls}">
  <div class="track" role="slider" aria-label="Seek" aria-valuetext="${a} of ${b}"><span class="fill" style="width:${p}%"></span><span class="thumb" style="left:${p}%"></span></div>
  <div class="times"><span>${a}</span><span>-${b === '3:55' ? '2:31' : b}</span></div>
</div>`;

const scrNow = () => `
<header class="topbar">
  <div class="tb-l">${iconbtn('chevron-down', 'Close Now Playing')}</div>
  <div class="tb-t np-from"><span class="caps">Playing from album</span><span class="from">Harbour Lights</span></div>
  <div class="tb-r">${iconbtn('queue', 'Up next')}</div>
</header>
<main class="np">
  ${art(0, 'np-art')}
  <div class="np-head">
    <div class="txt">
      <h1 class="np-title">The Long Way Round</h1>
      <p class="np-artist"><a href="#">Ida Brennan</a></p>
      <p class="np-album"><a href="#">Harbour Lights</a> · 1979</p>
    </div>
    <button class="iconbtn lib on" aria-pressed="true" aria-label="In your library. Remove">${ic('in-library')}</button>
  </div>
  ${scrub()}
  <div class="transport">
    <button class="iconbtn t-side on" aria-pressed="true" aria-label="Shuffle on">${ic('shuffle')}<span class="dot"></span></button>
    <button class="iconbtn t-skip" aria-label="Previous">${ic('skip-prev')}</button>
    <button class="playbtn" aria-label="Pause">${ic('pause')}</button>
    <button class="iconbtn t-skip" aria-label="Next">${ic('skip-next')}</button>
    <button class="iconbtn t-side" aria-pressed="false" aria-label="Repeat off">${ic('repeat')}</button>
  </div>
  <div class="volume">${ic('volume-low')}<div class="track" role="slider" aria-label="Volume" aria-valuenow="60"><span class="fill" style="width:60%"></span><span class="thumb" style="left:60%"></span></div>${ic('volume-high')}</div>
  <div class="np-foot">
    ${pill('Kitchen', 'speaker', true)}
    <a class="open-sp" href="#">${logo('sm')}<span>Open in Spotify</span></a>
  </div>
</main>`;

const devRow = (icon, name, sub, active) => `
<div class="dev${active ? ' active' : ''}" role="option" aria-selected="${!!active}">
  <span class="tile">${ic(icon)}</span>
  <div class="txt"><div class="t">${name}</div><div class="s">${sub}</div></div>
  ${active ? ic('check', 'tick') : ''}
</div>${active ? `<div class="dev-vol">${ic('volume-low')}<div class="track" role="slider" aria-label="Kitchen volume"><span class="fill" style="width:60%"></span><span class="thumb" style="left:60%"></span></div><span class="vol-n">60</span></div>` : ''}`;

const pickerBody = (o = {}) => `
  <div class="sheet-head"><h2 id="pk">Play on</h2>${iconbtn('refresh', 'Refresh devices')}</div>
  ${o.phoneNote ? `<p class="note">Phones and tablets play through the Spotify app. Open it once and this device appears here. <button class="link">Open Spotify</button></p>` : ''}
  <div class="devs" role="listbox" aria-labelledby="pk">
    ${devRow('speaker', 'Kitchen', 'Google Nest speaker', true)}
    ${devRow('speaker-group', 'Downstairs', 'Speaker group · 3 speakers')}
    ${devRow('tv', 'Living Room TV', 'Cast device')}
    ${devRow('computer', 'Studio MacBook', 'Computer · Spotify app')}
    ${o.browser ? devRow('browser', 'This browser', 'Plays here, in Shelf') : ''}
  </div>
  <p class="hint">${ic('bluetooth')}<span>Bluetooth? Connect it in your phone or computer settings, then pick that device here.</span></p>`;

const sheetOverlay = (o = {}) => `
<div class="scrim"></div>
<section class="sheet" role="dialog" aria-modal="true" aria-labelledby="pk">
  <div class="grabber"></div>
  ${pickerBody({ phoneNote: true, ...o })}
</section>`;

const scrSetup = () => `
<main class="scroll setup">
  <div class="setup-head">
    <h1 class="wordmark xl">Shelf</h1>
    <p class="tag">Your music library, and nothing else.</p>
  </div>
  <div class="card pad">
    <h2 class="h2">Connect your Spotify account</h2>
    <p class="body2">Shelf uses a small Spotify app that you own. It takes about two minutes, once.</p>
    <ol class="steps">
      <li><span class="sn">1</span><div>Open the <a href="#">Spotify Developer Dashboard ${ic('external')}</a> and choose <b>Create app</b>.</div></li>
      <li><span class="sn">2</span><div>Name it anything. Under APIs, tick <b>Web API</b> and <b>Web Playback SDK</b>.</div></li>
      <li><span class="sn">3</span><div>Add this Redirect URI, exactly:
        <div class="uri"><span class="uri-v">https://name.github.io<wbr>/shelf/</span><button class="btn outline sm">${ic('copy')}Copy</button></div></div></li>
      <li><span class="sn">4</span><div>Save, then copy the app’s <b>Client ID</b> into the box below.</div></li>
    </ol>
    <label class="field-l" for="cid">Client ID</label>
    <input class="field" id="cid" placeholder="32 letters and numbers" />
    <button class="btn solid block">Connect Spotify</button>
    <p class="fine">Sharing with your household? Add their Spotify emails on the app’s <b>User Management</b> page (up to 5 people). The account that owns the app needs Premium.</p>
  </div>
  <div class="attrib center">${logo()}<span>Content from Spotify</span></div>
</main>`;

const scrArtist = (o = {}) => o.notLib ? scrArtistNotLib() : `
${topbar(back('Artists'), '', iconbtn('more', 'More'))}
<main class="scroll liner">
  ${art(2, 'artist-img')}
  <h1 class="l-title">Ida Brennan</h1>
  <p class="l-meta">6 albums · 48 songs in your library</p>
  <div class="l-actions">
    <button class="btn solid">${ic('play')}Play</button>
    <button class="btn outline">${ic('shuffle')}Shuffle</button>
    <span class="grow"></span>
    <button class="iconbtn lib on" aria-pressed="true" aria-label="Follow Ida Brennan">${ic('in-library')}</button>
  </div>
  <h2 class="sect">In your library</h2>
  ${card([
    row({ t: 'Harbour Lights', s: '1979', artN: 0, playing: true }),
    row({ t: 'All the Quiet Rooms', s: '1981', artN: 2 }),
    row({ t: 'All songs', count: '48' }),
  ])}
  <h2 class="sect">Popular</h2>
  <p class="scope tight">Ranked by Spotify search, which favours the most-played songs.</p>
  ${card([
    rank(1, 'Harbour Lights', 'Harbour Lights · 1979', true),
    rank(2, 'Paper Boats', 'Harbour Lights · 1979', true),
    rank(3, 'Winter Coat', 'Field Recordings · 1984', false),
    row({ t: 'See all popular songs' }),
  ])}
  <h2 class="sect">Discography</h2>
  ${card([row({ t: 'All releases', s: 'Albums, singles, compilations, appearances' })])}
</main>
${npbar()}`;

const scrArtistNotLib = () => `
${topbar(back('Search'), '', iconbtn('more', 'More'))}
<main class="scroll liner">
  ${art(7, 'artist-img')}
  <h1 class="l-title">Ned Calloway</h1>
  <p class="l-meta">Not in your library</p>
  <div class="l-actions">
    <button class="btn solid">${ic('play')}Play</button>
    <button class="btn outline">${ic('shuffle')}Shuffle</button>
    <span class="grow"></span>
    <button class="iconbtn lib" aria-pressed="false" aria-label="Follow Ned Calloway">${ic('add-circle')}</button>
  </div>
  <h2 class="sect">Popular</h2>
  <p class="scope tight">Ranked by Spotify search, which favours the most-played songs.</p>
  ${card([
    rank(1, 'Harbour Songs', 'Harbour Songs · 2004', false),
    rank(2, 'Lantern Road', 'Lantern Road · 2009', false),
    rank(3, 'Salt Wind', 'Harbour Songs · 2004', false),
    rank(4, 'Blackwater', 'Lantern Road · 2009', false),
    rank(5, 'The Crossing', 'Single · 2021', false),
    row({ t: 'See all popular songs' }),
  ])}
  <h2 class="sect">Discography</h2>
  ${card([row({ t: 'All releases', s: 'Albums, singles, compilations, appearances' })])}
</main>
${npbar()}`;

const rank = (n, t, s, inlib, cls = '') => `<div class="row rank ${cls}" role="listitem"><span class="rk">${n}</span><div class="txt"><div class="t">${t}</div><div class="s">${s}</div></div><button class="iconbtn add${inlib ? ' on' : ''}" aria-pressed="${inlib}" aria-label="Add ${t} to library">${ic(inlib ? 'in-library' : 'add-circle')}</button></div>`;

const scrPopular = () => `
${topbar(back('Ida Brennan'), 'Popular', '')}
<main class="scroll">
  <p class="scope">${ic('search')}<span>Ranked by Spotify search, which favours the most-played songs. Tap a song to play from there.</span></p>
  ${card([
    rank(1, 'Harbour Lights', 'Harbour Lights · 1979', true),
    rank(2, 'Paper Boats', 'Harbour Lights · 1979', true),
    rank(3, 'Winter Coat', 'Field Recordings · 1984', false),
    rank(4, 'The Long Way Round', 'Harbour Lights · 1979', true, 'playing'),
    rank(5, 'Quiet Rooms', 'All the Quiet Rooms · 1981', false),
    rank(6, 'Ferry at Nine', 'Harbour Lights · 1979', false),
    rank(7, 'Telegraph Hill', 'Field Recordings · 1984', false),
    rank(8, 'Low Tide', 'Harbour Lights · 1979', false),
  ])}
  <button class="more-btn">Show more</button>
</main>
${npbar()}`;

const scrDiscog = () => `
${topbar(back('Ida Brennan'), 'Discography', '')}
<div class="tabs scrollx" role="tablist">${['Albums', 'Singles &amp; EPs', 'Compilations', 'Appears on'].map((t, i) => `<button role="tab" aria-selected="${i === 0}" class="${i === 0 ? 'on' : ''}">${t}</button>`).join('')}</div>
<main class="scroll">
  <p class="list-meta">9 albums · newest first</p>
  ${card([
    row({ t: 'Northern Songs', s: '2019', artN: 10, add: true, chev: false }),
    row({ t: 'Lantern Year', s: '2011', artN: 5, add: true, chev: false }),
    row({ t: 'Field Recordings', s: '1984 · In your library', artN: 9, inlib: true, chev: false }),
    row({ t: 'All the Quiet Rooms', s: '1981 · In your library', artN: 2, inlib: true, chev: false }),
    row({ t: 'Harbour Lights', s: '1979 · In your library', artN: 0, inlib: true, chev: false, playing: true }),
    row({ t: 'First Light', s: '1977', artN: 3, add: true, chev: false }),
  ])}
  <button class="more-btn">Show more</button>
</main>
${npbar()}`;

const scrSong = () => `
${topbar(back('Search'), '', iconbtn('more', 'More'))}
<main class="scroll liner">
  ${art(0, 'cover song-cover')}
  <p class="caps-k">Song</p>
  <h1 class="l-title">The Long Way Round</h1>
  <p class="l-artist"><a href="#">Ida Brennan</a> &amp; <a href="#">Ned Calloway</a></p>
  <p class="l-album">From <a href="#">Harbour Lights</a> · 1979</p>
  <p class="l-meta">Track 3 of 11 · 3:55</p>
  <div class="l-actions">
    <button class="btn solid">${ic('play')}Play</button>
    <button class="btn outline">${ic('queue')}Add to queue</button>
    <span class="grow"></span>
    <button class="iconbtn lib on" aria-pressed="true" aria-label="Add The Long Way Round to library">${ic('in-library')}</button>
  </div>
  <h2 class="sect">On this record</h2>
  ${card([
    row({ t: 'Harbour Lights', s: 'Album · 1979', artN: 0 }),
    row({ t: 'Ida Brennan', s: 'Artist', artN: 2 }),
    row({ t: 'Ned Calloway', s: 'Artist', artN: 7 }),
  ])}
  <div class="attrib">${logo()}<a class="open-sp" href="#">Open in Spotify ${ic('external')}</a></div>
</main>
${npbar()}`;

const searchField = (q) => `<div class="searchbar"><div class="field search">${ic('search')}<span class="q">${q}</span>${q ? `<button class="clear" aria-label="Clear search">${ic('close')}</button>` : ''}</div></div>`;
const tabs = (active) => `<div class="tabs" role="tablist">${['All', 'Artists', 'Albums', 'Songs', 'Playlists'].map(t => `<button role="tab" aria-selected="${t === active}" class="${t === active ? 'on' : ''}">${t}</button>`).join('')}</div>`;

const scrSearch = () => `
${topbar(back('Music'), 'Search', '')}
${searchField('harbour')}
${tabs('All')}
<main class="scroll">
  <h2 class="sect">Artists <button class="sect-more">Show all</button></h2>
  ${card([row({ t: 'The Harbourmen', s: 'Artist', artN: 1, inlib: true, chev: false })])}
  <h2 class="sect">Albums <button class="sect-more">Show all</button></h2>
  ${card([row({ t: 'Harbour Lights', s: 'Ida Brennan · 1979', artN: 0, inlib: true, chev: false }), row({ t: 'Harbour Songs', s: 'Ned Calloway · 2004', artN: 7, add: true, chev: false })])}
  <h2 class="sect">Songs <button class="sect-more">Show all</button></h2>
  ${card([row({ t: 'Harbour Lights', s: 'Ida Brennan · Harbour Lights', inlib: true, chev: false }), row({ t: 'Harbour Bells', s: 'The Wren Assembly · Cold Water Hymns', add: true, chev: false })])}
</main>
${npbar()}`;

const scrGenre = () => `
${topbar(back('Genres'), 'Folk', '')}
<main class="scroll">
  <p class="scope">${ic('search')}<span>Folk from all of Spotify, not just your library. Add what you like.</span></p>
  <h2 class="sect">Artists</h2>
  ${card([
    row({ t: 'The Wren Assembly', s: 'In your library', artN: 8, inlib: true, chev: false }),
    row({ t: 'Ned Calloway', s: 'Artist', artN: 7, add: true, chev: false }),
    row({ t: 'Saoirse Lane', s: 'Artist', artN: 5, add: true, chev: false }),
  ])}
  <button class="more-btn">Show more artists</button>
  <h2 class="sect">Songs</h2>
  ${card([
    row({ t: 'Cold Water Hymn', s: 'The Wren Assembly', add: false, inlib: true, chev: false }),
    row({ t: 'Lantern Road', s: 'Ned Calloway', add: true, chev: false }),
    row({ t: 'Blackthorn', s: 'Saoirse Lane', add: true, chev: false }),
  ])}
  <button class="more-btn">Show more songs</button>
</main>
${npbar()}`;

const skelRow = (w1, w2) => `<div class="row has-art skel-row" aria-hidden="true"><span class="sk art"></span><div class="txt"><span class="sk l1" style="width:${w1}%"></span><span class="sk l2" style="width:${w2}%"></span></div></div>`;
const scrLoading = () => `
${topbar(back('Music'), 'Albums', '')}
<main class="scroll" aria-busy="true">
  <h2 class="sect"><span class="sk letter"></span></h2>
  <div class="card">${skelRow(62, 38)}${skelRow(48, 30)}${skelRow(70, 42)}${skelRow(55, 26)}</div>
  <h2 class="sect"><span class="sk letter"></span></h2>
  <div class="card">${skelRow(58, 34)}${skelRow(66, 40)}${skelRow(44, 30)}</div>
</main>
${npbar()}`;

const empty = (icon, title, body, btn) => `
<div class="empty" role="status">
  ${ic(icon)}
  <h2>${title}</h2>
  <p>${body}</p>
  ${btn ? `<button class="btn outline">${btn}</button>` : ''}
</div>`;

const scrEmpty = () => `
${topbar(back('Music'), 'Playlists', '')}
<main class="scroll center">${empty('playlist', 'No playlists yet', 'Playlists you make or follow on Spotify show up here.', 'Search Spotify')}</main>
${npbar()}`;

const scr403 = () => `
${topbar(back('Music'), 'Albums', '')}
<main class="scroll center">
<div class="empty wide" role="alert">
  ${ic('alert')}
  <h2>Spotify turned this request away</h2>
  <p>This usually means one of these:</p>
  <ul class="causes">
    <li>Your Spotify account isn’t on this app’s User Management list.</li>
    <li>The account that owns the app doesn’t have Premium.</li>
    <li>Shelf is missing a permission. Reconnecting fixes this.</li>
  </ul>
  <div class="btn-row"><button class="btn solid">Reconnect</button><button class="btn outline">Open dashboard ${ic('external')}</button></div>
  <p class="code">Error 403</p>
</div>
</main>
${npbar()}`;

const scrQuota = () => `
${topbar(back('Music'), 'Search', '')}
${searchField('lanterns')}
<main class="scroll center">
${empty('clock', 'Spotify’s request limit is reached', 'This app has used its share of requests for now. Your saved library still works. Try again later; Shelf won’t retry on its own.', 'Back to library')}
</main>
${npbar()}`;

const scrOffline = () => scrHome({
  banner: `<div class="banner" role="status">${ic('offline')}<span>Offline. Your saved library is still here.</span></div>`,
}) + `<div class="toast" role="status"><span>Spotify is busy. Trying again in 8 seconds.</span></div>`;

const scrExpired = () => `
${topbar('', '<span class="wordmark">Shelf</span>', '')}
<main class="scroll center">
${empty('sign-out', 'Your Spotify session ended', 'Reconnect to carry on. Your library and settings are still here.', null)}
<div class="btn-col"><button class="btn solid">Reconnect Spotify</button></div>
</main>`;


const scrNowNarrow = () => scrNow().replace('<div class="np-foot">', '<div class="np-foot narrow">');
const scrAlbumNarrow = () => `
${topbar(back('Music'), 'Albums', iconbtn('sort', 'Sort albums: A to Z'))}
<main class="scroll has-az">${albumGroups(albumRows1)}</main>
${azIndex('QXZ#', true)}
${npbar({ iconOnly: true })}`;

const seg = (opts, on) => `<div class="seg" role="radiogroup" aria-label="Appearance">${opts.map(o => `<button role="radio" aria-checked="${o === on}" class="${o === on ? 'on' : ''}">${o}</button>`).join('')}</div>`;
const scrSettings = () => `
${topbar(back('Music'), 'Settings', '')}
<main class="scroll">
  <h2 class="sect">Appearance</h2>
  <div class="card pad-s">${seg(['Match system', 'Light', 'Dark'], 'Match system')}</div>
  <h2 class="sect">Keyboard</h2>
  <div class="card">
    <div class="row sw-row"><div class="txt"><div class="t">Keyboard shortcuts</div><div class="s wrap">Single-key shortcuts like Shift+S and /. Turn off if you use speech input or they get in your way.</div></div><span class="switch on" role="switch" aria-checked="true" aria-label="Keyboard shortcuts"></span></div>
  </div>
  <h2 class="sect">Account</h2>
  ${card([
    `<div class="row acct"><span class="avatar" aria-hidden="true">M</span><div class="txt"><div class="t">Maya Brennan</div><div class="s">Signed in to Spotify</div></div></div>`,
    `<div class="row"><div class="txt"><div class="s wrap">Playback control needs Spotify Premium on this account. Browsing works without it.</div></div></div>`,
    `<div class="row"><div class="txt"><div class="t">Sign out</div></div>${ic('sign-out', 'chev')}</div>`,
  ])}
  <h2 class="sect">Library</h2>
  ${card([row({ t: 'Last updated', count: '2 hours ago', chev: false }), `<div class="row"><div class="txt"><div class="t link-t">Refresh library</div></div></div>`])}
  <h2 class="sect">Spotify app</h2>
  ${card([row({ t: 'Client ID', count: '•••• 3f9a', chev: true })])}
</main>
${npbar()}`;

const sortSheet = () => `
<div class="scrim"></div>
<section class="sheet" role="dialog" aria-modal="true" aria-labelledby="srt">
  <div class="grabber"></div>
  <div class="sheet-head"><h2 id="srt">Sort albums</h2></div>
  <div class="devs" role="radiogroup" aria-labelledby="srt">
    ${['Title', 'Artist', 'Year, newest first', 'Recently added'].map((t, i) => `<div class="dev sortopt" role="radio" aria-checked="${i === 0}"><div class="txt"><div class="t">${t}</div></div>${i === 0 ? ic('check', 'tick') : ''}</div>`).join('')}
  </div>
</section>`;

// ---------- desktop ----------
const desktop = (theme = 'light', pop = false, cap = 'Desktop · 1280 × 800 · menu column + liner pane + persistent bar') => `
<figure class="shot">
  <figcaption>${cap}</figcaption>
  <div class="frame desk-frame" data-theme="${theme}">
    <div class="app desk">
      <aside class="d-menu">
        ${topbar(back('Music'), 'Albums', iconbtn('sort', 'Sort albums: A to Z') + iconbtn('search', 'Search (/)'))}
        <div class="scroll has-az">${albumGroups(albumRowsH)}</div>
        ${azIndex()}
      </aside>
      <main class="d-pane">
        <div class="d-liner">
          <div class="d-head">
            ${art(0, 'cover')}
            <div class="d-head-t">
              <h1 class="l-title">Harbour Lights</h1>
              <p class="l-artist"><a href="#">Ida Brennan</a></p>
              <p class="l-meta">1979 · Northlight Records · 11 songs, 43 min</p>
              <div class="l-actions">
                <button class="btn solid">${ic('play')}Play</button>
                <button class="btn outline">${ic('shuffle')}Shuffle</button>
                <button class="iconbtn lib on" aria-pressed="true" aria-label="In your library. Remove">${ic('in-library')}</button>
                <button class="iconbtn" aria-label="More">${ic('more')}</button>
              </div>
            </div>
          </div>
          ${tracklist(0, 11, { hover: 5 })}
          ${linerFoot()}
        </div>
      </main>
      <footer class="dbar" role="region" aria-label="Now playing">
        <div class="db-l">${art(0, 'art')}<div class="txt"><div class="t">The Long Way Round</div><div class="s">Ida Brennan · Harbour Lights</div></div>
          <button class="iconbtn lib on sm" aria-label="In your library">${ic('in-library')}</button></div>
        <div class="db-c">
          <div class="transport sm">
            <button class="iconbtn t-side on" aria-label="Shuffle on">${ic('shuffle')}<span class="dot"></span></button>
            <button class="iconbtn" aria-label="Previous">${ic('skip-prev')}</button>
            <button class="playbtn sm" aria-label="Pause">${ic('pause')}</button>
            <button class="iconbtn" aria-label="Next">${ic('skip-next')}</button>
            <button class="iconbtn t-side" aria-label="Repeat off">${ic('repeat')}</button>
          </div>
          <div class="scrub inline"><span class="tm">1:24</span><div class="track"><span class="fill" style="width:36%"></span><span class="thumb" style="left:36%"></span></div><span class="tm">3:55</span></div>
        </div>
        <div class="db-r">
          ${iconbtn('queue', 'Up next')}
          <div class="volume sm">${ic('volume-high')}<div class="track"><span class="fill" style="width:60%"></span><span class="thumb" style="left:60%"></span></div></div>
          ${pill('Kitchen', 'speaker', true)}
        </div>
      </footer>
      ${pop ? `<section class="popover" role="dialog" aria-labelledby="pk">${pickerBody({ browser: true })}</section>` : ''}
    </div>
  </div>
</figure>`;

// ---------- components ----------
const swatch = (name, varname, note) => `<div class="sw"><span class="chip" style="background:var(${varname})"></span><div><b>${name}</b><code>${varname}</code><small>${note}</small></div></div>`;
const components = (theme) => `
<section class="comp" data-theme="${theme}">
  <div class="comp-in">
  <h3>List rows · ${theme}</h3>
  <div class="cgrid">
    <div>
      <p class="lbl">Default · hover · selected · playing · selected + playing</p>
      ${card([
        row({ t: 'Afterglow Avenue', s: 'The Low Lanterns', artN: 4 }),
        row({ t: 'All the Quiet Rooms', s: 'Ida Brennan', artN: 2, hover: true }),
        row({ t: 'Atlas of Small Things', s: 'Marlowe &amp; Finch', artN: 6, sel: true }),
        row({ t: 'Harbour Lights', s: 'Ida Brennan', artN: 0, playing: true }),
        row({ t: 'Harbour Lights', s: 'Ida Brennan', artN: 0, playing: true, sel: true }),
      ])}
      <p class="lbl">Text rows with counts · search result with add / in library</p>
      ${card([row({ t: 'Artists', count: '142' }), row({ t: 'Songs', count: '4,812', sel: true })])}
      <div style="height:12px"></div>
      ${card([row({ t: 'Lantern Road', s: 'Ned Calloway', add: true, chev: false }), row({ t: 'Cold Water Hymn', s: 'The Wren Assembly', inlib: true, chev: false })])}
    </div>
    <div>
      <p class="lbl">Liner track rows: default · hover · playing · keyboard selection</p>
      <div class="liner-demo">${trk(0)}${trk(1, { hover: true })}${trk(2, { playing: true })}${trk(3, { sel: true })}</div>
      <p class="lbl">Buttons</p>
      <div class="btn-row wrap">
        <button class="btn solid">${ic('play')}Play</button>
        <button class="btn outline">${ic('shuffle')}Shuffle</button>
        <button class="btn text">Show more</button>
        <button class="btn solid" disabled>Connect Spotify</button>
      </div>
      <div class="btn-row wrap">
        <button class="iconbtn lib" aria-label="Add to library">${ic('add-circle')}</button>
        <button class="iconbtn lib on" aria-label="In your library">${ic('in-library')}</button>
        <button class="iconbtn" aria-label="More">${ic('more')}</button>
        <button class="iconbtn focus-demo" aria-label="Settings">${ic('settings')}</button>
        <span class="lbl inline">← focus ring</span>
      </div>
      <p class="lbl">Output pill: this browser · remote device · nothing chosen · compact</p>
      <div class="btn-row wrap">
        ${pill('This browser', 'browser', false)}
        ${pill('Kitchen', 'speaker', true)}
        ${pill('Choose output', 'speaker', false)}
        ${pill('Downstairs', 'speaker-group', true, true)}
      </div>
      <p class="lbl">Section header · scrubber</p>
      <h2 class="sect" style="padding-left:0">In your library</h2>
      ${scrub(36)}
    </div>
    <div>
      <p class="lbl">A–Z index while scrubbing (bubble shows the letter)</p>
      <div class="az-demo">${azIndex()}<div class="az-bubble" aria-hidden="true">H</div></div>
      <p class="lbl">Toast · skeleton · empty state</p>
      <div class="toast static" role="status"><span>Added to your library</span><button class="toast-act">Undo</button></div>
      <div style="height:12px"></div>
      <div class="card">${skelRow(60, 36)}${skelRow(46, 28)}</div>
      <div class="card" style="margin-top:12px">${empty('song', 'No liked songs yet', 'Songs you like on Spotify, or add here, show up in this list.', null)}</div>
    </div>
  </div>
  </div>
</section>`;

const iconSheet = () => `
<section class="comp" data-theme="light"><div class="comp-in">
  <h3>Icons · 24px grid · 2px stroke · round caps and joins (transport and “playing” are filled)</h3>
  <div class="icons">${Object.keys(ICONS).map(k => `<div class="icn">${ic(k)}<span>${k}</span></div>`).join('')}</div>
  <h3 style="margin-top:32px">Colour · light / dark</h3>
  <div class="swatches">
    <div data-theme="light" class="swcol">
      ${swatch('Ground', '--ground', '#F1EEE8 · app background')}
      ${swatch('Surface', '--surface', '#FFFFFF · cards, sheets')}
      ${swatch('Ink', '--ink', '#17150F · 15.8:1 on ground')}
      ${swatch('Ink 2', '--ink-2', '#5F5950 · 6.0:1 on ground')}
      ${swatch('Accent', '--accent', '#1F5FD1 · white on it 5.8:1')}
      ${swatch('Playing', '--playing', '#A3402B · 5.5:1 on ground')}
    </div>
    <div data-theme="dark" class="swcol">
      ${swatch('Ground', '--ground', '#12110F')}
      ${swatch('Surface', '--surface', '#1C1A17')}
      ${swatch('Ink', '--ink', '#EEEAE2 · 15.7:1 on ground')}
      ${swatch('Ink 2', '--ink-2', '#A8A196 · 7.4:1 on ground')}
      ${swatch('Accent', '--accent', '#2A63CF · white on it 5.6:1')}
      ${swatch('Playing', '--playing', '#E2876B · 7.1:1 on ground')}
    </div>
  </div>
</div></section>`;

// ---------- page CSS ----------
const css = fs.readFileSync(__dirname + '/ref.css', 'utf8');

const html = `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Shelf · Shelf · visual reference v1.1</title>
<link rel="stylesheet" href="tokens.css">
<style>
${css}
</style>
</head>
<body>
<div class="page">
  <header class="page-head">
    <div><span class="wordmark">Shelf</span><span class="ph-sub">Visual reference v1.1 · Menu with Liner pages</span></div>
    <p>Static reference for build and QA. Artwork is placeholder; real covers are shown unaltered. The dashed “Spotify logo” box is a slot for the official asset.</p>
  </header>

  <h2 class="row-title">Phone · 390 × 844 · key screens</h2>
  <div class="strip">
    ${frame('1 · Home menu', scrHome())}
    ${frame('2 · Albums, A–Z index', scrAlbums({ selFirst: true }))}
    ${frame('3 · Album (liner page)', scrAlbum())}
    ${frame('4 · Now Playing', scrNow())}
    ${frame('5 · Output picker sheet', scrNow(), { overlay: sheetOverlay() })}
  </div>

  <h2 class="row-title">Phone · more screens</h2>
  <div class="strip">
    ${frame('6 · First run / setup', scrSetup())}
    ${frame('7 · Artist page, not in library (from Search)', scrArtist({ notLib: true }))}
    ${frame('8 · Album, scrolled (keyboard selection on 7)', scrAlbumScrolled())}
    ${frame('9 · Search, All tab', scrSearch())}
    ${frame('10 · Genre page (whole catalog)', scrGenre())}
  </div>

  <h2 class="row-title">Phone · states</h2>
  <div class="strip">
    ${frame('11 · Loading skeleton', scrLoading())}
    ${frame('12 · Empty', scrEmpty())}
    ${frame('13 · Error 403', scr403())}
    ${frame('14 · Request limit reached', scrQuota())}
    ${frame('15 · Offline banner + rate-limit toast', scrOffline())}
    ${frame('16 · Session ended', scrExpired())}
  </div>

  <h2 class="row-title">Phone · artist, discography, popular, song (v1.4)</h2>
  <div class="strip">
    ${frame('21 · Artist page: library, Popular, Discography', scrArtist())}
    ${frame('22 · Popular songs (search-ranked)', scrPopular())}
    ${frame('23 · Discography: all releases', scrDiscog())}
    ${frame('24 · Song page', scrSong())}
  </div>

  <h2 class="row-title">Phone · settings, sort, narrow (320 × 568)</h2>
  <div class="strip">
    ${frame('17 · Settings', scrSettings())}
    ${frame('18 · Albums sort sheet', scrAlbums(), { overlay: sortSheet() })}
    ${frame('19 · 320 px: icon-only pill in bar', scrAlbumNarrow(), { cls: 'narrow' })}
    ${frame('20 · 320 px: Now Playing, footer wraps', scrNowNarrow(), { cls: 'narrow' })}
  </div>

  <h2 class="row-title">Desktop</h2>
  <div class="strip">${desktop('light')}</div>
  <div class="strip">${desktop('light', true, 'Desktop · output picker as popover above the pill')}</div>

  <h2 class="row-title">Dark theme</h2>
  <div class="strip">
    ${frame('D1 · Home menu', scrHome(), { theme: 'dark' })}
    ${frame('D2 · Album', scrAlbum(), { theme: 'dark' })}
    ${frame('D3 · Now Playing', scrNow(), { theme: 'dark' })}
    ${frame('D4 · Output picker', scrNow(), { theme: 'dark', overlay: sheetOverlay() })}
  </div>
  <div class="strip">${desktop('dark', false, 'Desktop · dark')}</div>

  <h2 class="row-title">Components</h2>
  ${components('light')}
  ${components('dark')}
  ${iconSheet()}
</div>
</body>
</html>`;
fs.writeFileSync(OUT + 'reference.html', html);

// sprite
const sprite = `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">\n<!-- Shelf icons. 24px grid, 2px stroke. Use: <svg class="i"><use href="icons.svg#play"/></svg> -->\n` +
  Object.entries(ICONS).map(([k, v]) => {
    const a = v.fill ? 'fill="currentColor" stroke="none"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
    return `<symbol id="${k}" viewBox="0 0 24 24" ${a}>${v.d}</symbol>`;
  }).join('\n') + '\n</svg>\n';
fs.writeFileSync(OUT + 'icons.svg', sprite);
console.log('ok', html.length);
