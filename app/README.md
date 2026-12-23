# Shelf

Shelf is an installable web app for your own Spotify Premium library, in the spirit of a classic iPod.
You can browse Artists, Albums, Songs, Genres and Playlists, search the catalog and save to your library,
see what's playing, and choose where it plays (Spotify Connect speakers, Cast groups, phones, computers,
or this browser on desktop). It has no feeds, recommendations or podcasts.

It's plain ES modules with no framework and no build step. It talks only to Spotify (accounts, Web API,
Web Playback SDK, image CDN) and uses Authorization Code with PKCE, so there's no backend and no client secret.

## Run locally

```sh
cd app
python3 -m http.server 8000 --bind 127.0.0.1
# open http://127.0.0.1:8000/   (use 127.0.0.1, not "localhost": Spotify rejects localhost redirect URIs)
```

Any static server works (`npx http-server -a 127.0.0.1 -p 8000`).

## Mock mode (no Spotify account needed)

Open `http://127.0.0.1:8000/?mock=1`. Mock mode is remembered until you open `?mock=0` or press
**Exit mock mode** in Settings.

- It swaps only the network layer (`js/transport.js`) for a fake Spotify (`js/mock/server.js`). Auth, API
  error handling, caching, library sync, player and views run the same code as with the real API.
  The fake follows the Personal-tier spec: same paths, parameter limits and error bodies.
- Its library is deterministic: 260 catalog artists, about 1,045 albums and 10,000 tracks. About 160
  of the artists are in your library, along with 400 saved albums, 5,000 liked songs and 6 playlists
  (one belongs to someone else, so Spotify won't share its songs). There are 4 devices, including a
  Cast group and a sleeping speaker, plus "Shelf (this browser)" through a fake Web Playback SDK.
  Playback progress is simulated. Artwork is solid colours.
- Sign-in shows a fake consent page with the real authorize URL. Press **Agree** to continue.
- **Settings → Mock mode** has fault switches: 401 once, refresh failure, 403 allowlist, 403 Premium,
  429 quota, 429 rate limit, no active device, offline, 5xx, slow network. It can also give you
  short-lived tokens, expire the token now, simulate changes made in another app, or reset the library.
  `?mock=1&fault=429-quota` sets a fault from the URL.
- For tests, `window.__shelfMock` has `setFault`, `setConfig`, `state()`, `log` (every request),
  `externalChange()`, `expireToken()` and `lastAuthorizeUrl`.

## Spotify dashboard setup (one time)

1. Open <https://developer.spotify.com/dashboard> and choose **Create app**. Any name and description will do.
2. Accept the Developer Terms and Design Guidelines. (Spotify's current dashboard has no list of APIs to tick.)
3. Add the **Redirect URI** that Shelf's setup screen shows, then save. Use the screen's Copy button.
   It's the folder Shelf is served from, for example `https://tdeletto.github.io/shelf/` or `http://127.0.0.1:8000/`.
   It must match exactly, including the trailing slash.
4. Open the app's **Settings**, copy the **Client ID** and paste it into Shelf's setup screen. Shelf never needs a client secret.
5. To share your Shelf, open **User Management** and add each person's name and Spotify account email.
   You can add up to 5 people. Anyone else gets a 403 even after signing in.

Requirements: the app owner needs Spotify Premium, because without it every request returns 403.
Controlling playback also needs Premium. The app is on the **Personal** tier, for personal,
non-commercial use. For wider use, apply at <https://developer.spotify.com/business/apply>.

## Scopes

| Scope | Why |
| - | - |
| `user-library-read` | saved albums and liked songs; checking what's saved |
| `user-library-modify` | save/remove albums and songs (`/me/library`) |
| `user-follow-read` | followed artists |
| `user-follow-modify` | save/remove artists (`/me/library` with artist URIs) |
| `playlist-modify-public` | add/remove playlists (`/me/library` with playlist URIs); older sign-ins are asked on first use |
| `playlist-read-private` | your playlists and their songs |
| `playlist-read-collaborative` | include collaborative playlists in your list |
| `user-read-playback-state` | now playing, devices, queue |
| `user-modify-playback-state` | play, pause, skip, seek, volume, shuffle, repeat, transfer, queue |
| `streaming` | play in this browser (Web Playback SDK) |
| `user-read-email`, `user-read-private` | required on the token by the Web Playback SDK; without them it refuses to sign in ("Invalid token scopes") |

Shelf never reads, shows or stores the email or other profile details; Personal-tier profiles don't
include country, subscription or email anyway. Shelf only calls `/me` for the user id and display name.
If you signed in before these two scopes were added, Shelf asks once to **Reconnect Spotify** (also in
Settings › Playback), and doesn't start the browser player until you do.

## How it behaves

- **Library index:** an IndexedDB copy of the minimal fields (ids, names, URIs, durations,
  track numbers, years, image URLs). The first sync shows progress. After that, cached data shows
  instantly and refreshes when it's more than 12 hours old, on demand, or never more often than
  every 15 minutes automatically. Incremental refreshes stop at the first known item and compare
  totals, so removals made elsewhere trigger a full re-sync. Signing out deletes the index.
- **Genres:** artist genres aren't available on this tier, so Genres is your own editable list.
  Each genre page searches the whole catalog for `genre:"name"` artists and songs.
- **Errors:** for a 429 with `QUOTA_EXCEEDED`, Shelf stops calling that endpoint until Retry-After
  passes, never retries automatically, and you can retry by hand from Settings. Other 429s wait
  for Retry-After, up to 3 times. A 401 refreshes the token and retries once, then asks you to
  sign in again. For a 403, Shelf names the likely cause: not on the allowlist, missing scope, or
  Premium. A 404 with no active device opens the output picker and retries there. Failed reads on
  5xx are retried twice.
- **Player:** Shelf polls `/me/player` only while the page is visible: every 5s while playing,
  every 30s while paused, every 60s while idle. When this browser is playing, it uses SDK events
  instead.
- **PWA:** the service worker caches the versioned app shell (cache-first) and album art (capped
  at 400 images), and never caches the API. There's an offline page and install prompt handling,
  plus an iOS "Add to Home Screen" hint in Settings.

## Deploy to GitHub Pages

`.github/workflows/pages.yml` publishes `app/` to Pages on every push to `main`, leaving out
tests and tools. In the repo's **Settings → Pages**, set Source to **GitHub Actions**. The site is
served at `https://tdeletto.github.io/shelf/`. Register that exact URL as a Redirect URI.

After changing app files, refresh the service worker's precache list and version:

```sh
node app/tools/build-sw.mjs      # rewrites the PRECACHE block in app/sw.js
node app/tools/make-icons.mjs    # regenerates PNG icons from design/icon.svg
```

## Self-checks

```sh
node app/tests/selfcheck.cjs     # Playwright, mock mode; fails on any console error
```

## Modules

`js/config.js` settings and scopes · `auth.js` PKCE · `transport.js` network seam · `api.js` fetch wrapper
(token, errors, de-dup, cache) · `spotify.js` endpoints · `library.js` index/sync/queries · `genres.js` ·
`player.js` · `sdk.js` Web Playback SDK · `devices.js` · `router.js` (menu column, pane, Now Playing
layer) · `theme.js` · `session.js` sign-out · `ui/` (listbox, A–Z index, screen chrome, now-playing bars,
transport controls, output pill, sheet/popover, toast, rows, install) · `views/` (one per screen) ·
`mock/` (fake data, server, SDK, consent, controls).

## Design

The look comes from `design/` (`DESIGN.md` is the spec). `tokens.css`, `icons.svg` and `fonts/` are
copied unchanged from there. `img/spotify-logo.svg` is Spotify's official full logo (green, RGB),
from the logo pack in Spotify's Design Guidelines; it is self-hosted so the app makes no extra
requests. It appears at 24px height next to "Open in Spotify".
