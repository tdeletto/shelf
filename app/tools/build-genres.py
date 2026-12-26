#!/usr/bin/env python3
"""Build app/data/genres.json + app/data/artists.bin: the genres of artists, keyed by Spotify artist id.

Sources (nothing here comes from Spotify):
  MusicBrainz artist JSON dump: artist → Spotify link and genres. Genres are CC BY-NC-SA 3.0, the rest CC0.
  Wikidata: artist (P434 MusicBrainz id, P1902 Spotify id) → genre (P136). CC0.

  DIR must hold mb.tsv, made with:
    curl https://data.metabrainz.org/pub/musicbrainz/data/json-dumps/<LATEST>/artist.tar.xz \
      | xz -dc | tar xO mbdump/artist | python3 build-genres.py extract > DIR/mb.tsv
  and from https://query.wikidata.org/sparql (CSV):
    wdmb.csv   SELECT ?m ?g WHERE { ?a wdt:P434 ?m ; wdt:P136 ?g }
    wdsp.csv   SELECT ?s ?g WHERE { ?a wdt:P1902 ?s ; wdt:P136 ?g }
    labels.json  {"Q11399": "rock music", …} English label of each genre
  python3 build-genres.py build DIR 2026-12-23
"""
import collections, csv, json, os, re, struct, sys

LINK = re.compile(r'open\.spotify\.com/artist/([0-9A-Za-z]{22})')
DIGITS = {c: i for i, c in enumerate('0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ')}
MAX = 6

def extract():
    for line in sys.stdin.buffer:
        if b'open.spotify.com/artist' not in line: continue
        a = json.loads(line)
        ids = {m.group(1) for r in a.get('relations', []) if r.get('url') for m in [LINK.search(r['url']['resource'])] if m}
        if ids:
            g = sorted(((t['count'], t['name']) for t in a.get('genres', []) if t['count'] > 0), key=lambda x: (-x[0], x[1]))
            print(json.dumps([a['id'], sorted(ids), g]))

def key(sid):
    n = 0
    for c in sid: n = n * 62 + DIGITS[c]
    return n >> 88

# Wikidata's names for things MusicBrainz calls something shorter; None: not a genre worth offering.
RENAME = {'hip-hop': 'hip hop', 'rapping': 'hip hop', 'synth-pop': 'synth-pop', 'traditional folk music': 'folk', 'rhythm and blues': 'r&b', 'heavy metal music': 'heavy metal', 'electronic dance music': 'edm', 'rock and roll': 'rock and roll', 'art music': 'classical', 'popular music': None, 'music': None, 'vocal music': None, 'instrumental music': None, 'song': None, 'pornographic film': None, 'indian film': None, 'video game': None, 'musical play': None, 'poetry': None}
def tidy(name):
    n = name.strip().lower()
    if n in RENAME: return RENAME[n]
    return re.sub(r' music$', '', n) if n.count(' ') and n not in ('world music', 'early music', 'chamber music', 'sacred music') else n

def build(d, date):
    labels = json.load(open(f'{d}/labels.json'))
    def wd(f):
        out = collections.defaultdict(list)
        for r in csv.reader(open(f'{d}/{f}')):
            n = len(r) == 2 and tidy(labels.get(r[1].rsplit('/', 1)[-1], ''))
            if n and not re.fullmatch(r'q\d+', n) and n not in out[r[0]]: out[r[0]].append(n)
        return out
    by_mb, by_sp = wd('wdmb.csv'), wd('wdsp.csv')
    art = {}
    def add(sid, names):
        have = art.setdefault(sid, [])
        have.extend(n for n in names if n not in have)
    for line in open(f'{d}/mb.tsv'):
        r = json.loads(line); mbid, ids, g = r[0], r[1], r[2]
        top = g[0][0] if g else 0
        names = [n for c, n in g if c >= top * .15][:MAX]
        if len(names) < 3: names += [n for n in by_mb.get(mbid, []) if n not in names]
        for s in ids: add(s, names)
    for s, names in by_sp.items():
        if re.fullmatch(r'[0-9A-Za-z]{22}', s) and len(art.get(s, [])) < 3: add(s, names)
    linked = len(art)
    art = {s: n[:MAX] for s, n in art.items() if n}
    used = collections.Counter(n for g in art.values() for n in g)
    names = [n for n, _ in used.most_common()]
    at = {n: i for i, n in enumerate(names)}
    sets, rows = {}, {}
    for s, g in art.items(): rows[key(s)] = sets.setdefault(tuple(at[n] for n in g), len(sets))
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data'); os.makedirs(out, exist_ok=True)
    with open(f'{out}/artists.bin', 'wb') as f:
        for k in sorted(rows): f.write(struct.pack('>BI', k >> 32, k & 0xffffffff) + rows[k].to_bytes(3, 'big'))
    json.dump({'date': date, 'names': names, 'sets': [list(s) for s in sets]}, open(f'{out}/genres.json', 'w'), separators=(',', ':'), ensure_ascii=False)
    print(f'{linked} artists linked, {len(rows)} with genres, {len(names)} genres, {len(sets)} combinations'); print(names[:60])

if __name__ == '__main__':
    extract() if sys.argv[1] == 'extract' else build(sys.argv[2], sys.argv[3])
