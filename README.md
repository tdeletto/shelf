# Shelf

Shelf is an installable web app for your own Spotify Premium library, in the spirit of a classic
iPod. You browse by Artists, Albums, Songs, Genres and Playlists, search and save, see what's
playing, and choose where it plays. It has no feeds or recommendations.

- `app/` holds the app (static, no build step). See [app/README.md](app/README.md) for how to run
  it, mock mode, Spotify dashboard setup and deployment.
- `design/` holds the visual design.
- `qa/` holds the tests.

Live at <https://tdeletto.github.io/shelf/> (GitHub Pages, deployed by `.github/workflows/pages.yml`).

## Genre data

Spotify gives Personal-tier apps no artist genres, so genre filters use a table shipped in `app/data`,
built by `app/tools/build-genres.py` from [MusicBrainz](https://musicbrainz.org) (genres are
CC BY-NC-SA 3.0) and [Wikidata](https://www.wikidata.org) (CC0). See `app/data/LICENSE.txt`.
Lookups happen on the device; your library is not sent to either.
