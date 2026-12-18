**Verdict: NOT RELEASABLE**

Shelf is in good shape. The Spotify spec compliance, auth, error handling, PWA, sub-path deploy, performance and nearly all core flows pass. Three things block release: two WCAG AA failures (D-1, B-1) and a loading-state bug that leaves screens blank (B-2). One more major issue is the `L` key, which can change the library by accident (B-3 / D-2). All of these are small fixes.

Tested on 2026-12-18 against `main` @ 321caa9, in mock mode, in Chromium (Playwright). Viewports: 390×844 iPhone UA, Pixel 7, iPad (gen 7), 1280×800, 1440×900, plus 320×568 and a 200 % zoom equivalent. Light, dark and reduced motion. The app was served from `/` and from the sub-path `/shelf/`.

Suites (all mine; the Builder's `app/tests/selfcheck.cjs` also passes 22/22):

| Suite | Result |
|---|---|
| `qa/tests/t1-auth-routing.cjs`: PKCE, setup, sub-path, deep links, history, re-auth, sign-out | 8/8 |
| `qa/tests/t2-faults.cjs`: every fault switch, its copy and retry behaviour | 9/10 (B-5) |
| `qa/tests/t3-lists.cjs`: 5k-song virtualization, A–Z, type-ahead, list keyboard | 6/8 (B-3) |
| `qa/tests/t4-axe.cjs`: axe-core on 18 screens × phone/desktop × light/dark, plus touch targets and labels | see B-1, D-1 (`qa/axe-results.json`) |
| `qa/tests/t5-keyboard.cjs`: global keyboard map, focus, skip link, live region, reduced motion | 17/17 |
| `qa/tests/t6-pwa-perf.cjs`: manifest, installability, offline, SW update, weight, request counts, polling, rapid taps | 9/9 |
| `qa/tests/t7-functional.cjs`: genres edit, genre paging, search, artist more, album save, playlist paging, Now Playing, queue, picker, settings | 14/14 |
| `qa/tests/t8-touch.cjs`: edge swipe, long-press, pull-to-refresh, swipe-to-dismiss | 3/6 (B-9, B-10) |
| `qa/tests/shots.cjs`: every screen at phone/pixel7/ipad/desktop/wide, light and dark | `qa/shots/` |

Logs are in `qa/results/`. There were zero console errors or warnings and no unhandled rejections in any run.

---

## For the Builder

**B-1 · blocker · axe-core reports serious and critical WCAG A/AA violations** (`qa/axe-results.json`)
1. **Add toggles are nested inside `role="option"` rows and are unreachable** (nested-interactive, serious; seen on Search, Genre page and More on Spotify). `ui/rows.js:63` gives the toggle `tabindex="-1"` inside an option. Screen-reader and Tab users can't reach "Add to library" on search or genre results, which is a core flow. The only other route is the undocumented `L` key, and that has its own problem (B-3). Expected: the toggle is reachable and announced, for example as a separate focusable control next to the option, or through an exposed action. Actual: it is not reachable.
2. **The desktop bar scrubber is 20 px tall** (target-size, WCAG 2.5.8 AA). The cause is `css/app.css:526` (`.scrub.inline .range { height: 20px }`). DESIGN §9.9 asks for a 44 px hit area.
3. **`aria-setsize` sits on the listbox element** (aria-allowed-attr, critical). See `views/liner.js:85` and `:154`. It belongs on the options only, and `ui/listbox.js:63` already does that.
4. **The device listbox contains a non-option child**, the volume `<input>` (aria-required-children, critical). See `views/devices.js:39`. Move the volume row out of the `role="listbox"` container, or drop the listbox role and use buttons.

Also noted, minor: label-content-name-mismatch on menu rows. The aria-label is "Artists, 160" while the visible text is "Artists 160". Speech-input impact is low.

**B-2 · major · Skeletons never become visible, so every loading state is a blank screen.** In `css/app.css:445`, `.skel { opacity:0; animation: fade-in … 150ms forwards }` uses `@keyframes fade-in { from { opacity:0 } }` (`:47`). That keyframe has no `to`, so it animates from 0 to the element's own opacity, which is also 0. Repro: on a first sign-in, open Albums or Songs while the sync runs. Or, with the slow fault on, open Search and type, or open any Genre, or press Refresh in the picker. Expected: skeleton rows after 150 ms (DESIGN §9.15; ref `design/shots/11-11-loading-skeleton.png`). Actual: an empty ground (`qa/shots/phone-light-05u-songs-during-sync.png`, `phone-light-39-slow-search-loading.png`, `phone-light-05v-albums-during-sync-*.png`). Measured computed opacity: 0.

**B-3 · major · In a focused list, `L` toggles the library even in the middle of type-ahead.** See `ui/listbox.js:311`. Repro: on Artists, focus the list and type "gl" quickly. The selected artist is unfollowed and the toast "Removed from your library" appears. Pressing `l` alone adds or removes the selected item. Type-ahead to any name that starts with L is impossible. Expected: letters typed as part of a type-ahead buffer never change data. Actual: a silent destructive change, with only Undo to recover. `o`, `n`, `q`, `s` and `r` correctly act as type-ahead inside lists. See D-2 for the spec conflict that causes this.

**B-4 · minor · Error states on the Genre page are duplicated, with empty card slivers.** On a 403, 429 quota or 5xx, each section (Artists and Songs) renders its own full error block. A 4 px empty white card sits under each heading. With quota, the toast also says the same thing a third time. Expected: one page-level error state. Screenshots: `qa/shots/phone-light-31-403.png`, `phone-light-33-quota.png`.

**B-5 · minor · Offline doesn't disable every playback control.** `css/app.css:279` dims `.transport/.playbtn/.volume/.scrub`, but the phone compact bar's play/pause (`.npbar .iconbtn`), the output pill and the library toggles stay active. Tapping play offline shows a toast. Expected (DESIGN §10, Offline): playback controls at 38 % and disabled. Screenshot: `qa/shots/phone-light-36-offline-playing.png`.

**B-6 · minor · On phone, the back label runs into the centred title.** `css/app.css:61` and `:64`: `.back` max 140 px and `.tb-t` max 190 px. In a 390 px bar they meet with no gap. For example, Artist → More on Spotify reads "192 Garde...More on Spotify". Screenshot: `qa/shots/phone-light-05-artist-more.png`.

**B-7 · minor · Toasts cover the content of sheets and Now Playing.** "Playing on Living Room speaker" covers a device row in the picker, and on Now Playing it covers the volume slider and footer for 4 s. Screenshots: `phone-light-18-picker-after.png`, `phone-light-20-nowplaying.png`, `desktop-dark-18-picker-after.png`. See also D-8.

**B-8 · minor · The desktop popover picker doesn't trap focus.** Tab leaves the popover while it stays open. While any dialog is open, `main.js:154` also suppresses all global shortcuts, so Space and Ctrl+→ do nothing once focus has moved to the page. DESIGN §7 says focus is trapped inside. Either trap focus, or close the popover on focusout.

**B-9 · minor · Two touch gestures from DESIGN §4.3 aren't implemented:** the left-edge swipe back, and swipe-down to dismiss Now Playing. The `views/nowplaying.js` header comment claims the second, but there is no handler. Sheet swipe-down and pull-to-refresh work. (`qa/tests/t8-touch.cjs`, CDP touch.)

**B-10 · minor (needs a device check) · A long-press menu closes when the finger lifts.** In Chromium touch emulation, holding a song for 500 ms opens the ⋯ sheet. On release, the synthesized click lands on the new scrim and closes the sheet (`ui/listbox.js` pointer handling). Android Chrome normally suppresses that click after a long-press, and iOS behaves differently again. Please verify on a device, and consider ignoring a scrim click within ~300 ms of opening.

**B-11 · minor · A 404 on Get Playlist Items shows the wrong copy.** The spec says Spotify-owned editorial playlists return 404. `ui/rows.js:221` then shows "Not available. Spotify couldn't find this… removed or isn't available in your country", even though the playlist can still be played. Expected: the same calm "Spotify doesn't list these songs… You can still play it" state that 403 uses.

**B-12 · minor · Album ⋯ → Add to queue sends up to 50 sequential POST /me/player/queue calls for one tap** (`ui/rows.js:156-161`). That burst risks a 429 on a shared Personal quota. Consider capping it lower, or asking for confirmation for large albums.

**B-13 · minor · More on Spotify filters saved albums out of each 10-item page on the client** (`views/artist-more.js:30`). A "Show more" tap can add zero rows, and the user gets no feedback. Keep fetching until at least one new row arrives, or show "Everything here is already in your library".

**B-14 · minor · Small touch targets on phone** (DESIGN §7 asks for ≥44): the Home "Refresh" link (48×32), Search "Clear search" (36×36), "Show all" and "Clear all" (72×32), the Settings segmented control (36 high), Copy/Change (36 high, with no extended hit area), and the artist and album links under liner and Now Playing titles (18–20 high).

**B-15 · minor · The first sync shows no progress.** `library.js` emits `library:progress`, but Home only ever shows "Updating library…" and all counts are blank. A real 5,000-song library takes about 115 sequential requests. The README's "The first sync shows progress" isn't true yet. Suggest "Updating library… 1,200 of 5,000 songs".

**B-16 · polish ·** On tablet, Now Playing opens with a visible focus ring around the title heading (`qa/shots/ipad-light-20-nowplaying.png`). Use `h:focus{outline:none}`, as `.sheet-head h2` does.

**B-17 · polish ·** The spoken track duration reads "1 minutes 50" (`views/liner.js:49`). It should be "1 minute 50".

**B-18 · polish ·** The production service worker precaches `js/mock/*` (56 KB), and the Pages workflow deploys it. Every install downloads mock code. Exclude it from `tools/build-sw.mjs` and from the deploy.

**B-19 · polish ·** The PKCE `randomString` uses `byte % 62`, which adds slight modulo bias (`auth.js`). It's negligible for a 64-character verifier, but rejection sampling would remove it.

**B-20 · polish ·** After a fast fling (a 4,000 px jump), the virtual list paints one frame of empty card before rows render. By the second frame it's filled, and a full 5,000-row scroll found no gaps.

## For the Designer

**D-1 · blocker · The output pill fails AA contrast on the ground.** `--accent-tint` is 10 % blue. Over the ground `#F1EEE8` it composites to `#DCE0E6`, and accent-text `#1F5FD1` on that is **4.38:1**, under 4.5. Your §6.1 row ("accent-text on accent tint 5.03") was computed over white. This affects the remote pill in the phone and tablet Now Playing footer (axe color-contrast, `qa/shots/phone-light-20-nowplaying.png`). Dark theme passes. Fix the token, for example a stronger tint or a darker text colour for the pill, or put the footer pill on a surface.

**D-2 · major · The keyboard map conflicts with itself.** §4.2 says "Letters/digits: type-ahead in the focused list", and the same table gives `L` (library), `S`, `R`, `O`, `N` and `Q` actions. Inside a list the Builder resolved S, R, O, N and Q as type-ahead, but kept L as the toggle, which is destructive (B-3). Please decide. One option: action keys only when no list has focus, and Shift+L (or the ⋯ menu) for library inside lists.

**D-3 · minor · The redirect URI rule in §2.11 is wrong for the deploy target.** "`location.origin + "/callback"`" would give `https://tdeletto.github.io/callback` on GitHub Pages. That is outside the app and is a 404. The Builder correctly uses the folder the app is served from (`…/shelf/`). Update the spec.

**D-4 · minor · §12 uses absolute paths.** The manifest has `"start_url": "/"` and `"scope": "/"`, the icon srcs and the favicon `/icon.svg` are root-relative, and §11 shows `/icons.svg#play`. All of these break under the `/shelf/` sub-path. The Builder used relative paths, which work. Update the spec.

**D-5 · minor · Settings → Account in §2.10 asks for things this tier can't provide.** It wants the email and "Product: Premium" from `/me`. Personal-tier profiles don't return them, and they would need `user-read-email` and `user-read-private`, against least privilege. The Builder shows the display name plus "Playback control needs Spotify Premium". Adopt that.

**D-6 · minor · The playlist save toggle (§2.5) and Add on Search → Playlists (§2.7) need `playlist-modify-public`.** Per `/me/library` security in the spec, that is a write scope that also allows editing the user's public playlists. The Builder silently left both out. Decide whether to drop them from the spec or accept the scope, and say so.

**D-7 · minor · Narrow phones (320 px) aren't specified.**
- In the Now Playing footer, the pill collapses to "L…" beside the logo and "Open in Spotify".
- In the compact bar, the title shrinks to about 4 characters ("Fire …") because the pill takes about 130 px.
- At 200 % zoom, "PLAYING FROM ALBUM" overlaps the close chevron.

Specify narrow-width behaviour, for example an icon-only pill below 360 px, or putting the attribution on its own line. Screenshots: `qa/shots/small-04-now.png`, `small-03-album.png`, `zoom-04-now.png`.

**D-8 · minor · Toast placement doesn't account for sheets or the full-screen Now Playing.** §9.13 says "12 above the bar", and there is no bar under a sheet. Define where toasts go there, or suppress "Playing on X" while the picker is open, since the check mark already says it.

**D-9 · minor (usability) · Albums can only be sorted A–Z.** A demanding user will want "Recently added" or by artist or year. The library already supports these sorts (`library.albums(sort)`). Consider a sort control in the Albums top bar.

**D-10 · polish ·** On desktop, the bar's transport buttons are 40 px and the scrubber is inline. That conflicts with your own "≥44 × 44 everywhere" rule in §7. 40 px passes AA (24 px), so either relax the rule for pointer-fine or keep 44.

**D-11 · polish ·** §7 says popovers trap focus, but §9.11 describes a non-modal popover with no scrim that closes on an outside click. Pick one pattern (see B-8).

**D-12 · polish ·** The phone-only picker note reads "…and this phone appears here". It also shows on tablets, where it should say "this tablet" or "this device".

**D-13 · polish ·** Removing a genre in Edit mode is immediate, with no Undo. Every other removal in the app offers Undo.

**D-14 · polish ·** On phone, Up next sits in the Now Playing layer, so it has no now-playing bar. That's reasonable, but it contradicts checklist item 3 ("every screen after sign-in has the bar"). Clarify the exception.

---

## Verified passing

- **Endpoints:** all are in the Personal spec. Search, genre and artist albums use limit 10, offset + limit ≤ 1000 and q ≤ 250. `/me/library` PUT/DELETE is chunked to 40. Saved and followed lists use limit 50, and playlist items use 50 (max 100). `transfer`, `play`, `seek`, `volume`, `shuffle`, `repeat` and `queue` use valid params.
- **Scopes:** nine, each used, with no `user-read-private` or `user-read-email`. `playlist-read-collaborative` is justified, since it includes collaborative playlists.
- **PKCE:** S256. The verifier is 64 characters and the challenge is verified against it. State is checked: a forged state never reaches the token endpoint. Code, state and error are stripped from the URL. `access_denied` shows calm copy.
- **Tokens:** proactive refresh, refresh-once on 401 (silent). `invalid_grant` leads to "Your Spotify session ended" and Reconnect, and the library is kept. Sign-out clears tokens, IndexedDB, recent searches, quota blocks and art cache.
- **Redirect URI:** computed from the served folder, also correct under `/shelf/`. Shown in full with working Copy (clipboard, "Copied" for 2 s, toast). There is a localhost warning and a non-HTTPS warning. No client secret anywhere, and the CSP allows only self plus Spotify hosts. I couldn't load the real Web Playback SDK here because sdk.scdn.co is blocked in this sandbox, so the CSP is untested with the live SDK.
- **429:** QUOTA_EXCEEDED shows the calm state and blocks that endpoint, which isn't called again, including the player poll. The block persists across reload, and only the manual "Try again now" in Settings lifts it. Other 429s show a "Trying again in N seconds" toast, honour Retry-After and retry at most 3 times.
- **Other errors:** 403 lists the three causes with Reconnect and Open dashboard. 403 Premium shows "Playback needs Premium". 5xx retries GETs twice, then shows the copy with error 503. A 404 for no device opens the picker and retries the play on the chosen device. A sleeping speaker gets one retry and the sheet stays open.
- **Attribution and artwork:** the official logo at 24 px with "Open in Spotify" appears on album, playlist and artist footers, on Now Playing (phone and desktop pane), on setup and in About. Artwork is `object-fit: contain`, radius 4, never cropped. No innerHTML is used, and playlist descriptions are HTML-stripped inertly.
- **Library sync:** incremental resync with no changes takes 5 requests. After a change made elsewhere, the total check triggers a full album resync. First sync is 115 requests for 400 albums, 5,000 songs, 160 artists and 7 playlists.
- **Polling:** idle polls 1 per 60 s, playing polls every 5 s, and nothing is sent while the tab is hidden.
- **Lists:** Songs (5,000) scrolls end to end with no gaps, at most 34 options and about 313 DOM nodes. A–Z index jumps (44 px hit area), and type-ahead with a 700 ms reset works (except `l`). ↑↓, PageDown, Home, End, Enter, → and Backspace work, as do the right-click ⋯ menu and Enter-to-play with 100 queued.
- **Keyboard (desktop):** `/`, Space, Ctrl+←/→, Ctrl+↑/↓ (±5), Shift+→ (+10 s), S, R (off → all → one), O, N, Q, L (current track) and ? all work. → moves into the pane. The Tab order is menu → pane → bar. The skip link works, and the live region says "Now playing: X by Y". Reduced motion removes every transition and animation. The 2 px focus ring is in place.
- **Phone picker:** "This browser" never appears on iPhone, Pixel 7 or iPad UAs. On desktop it does, ordered active → this browser → A–Z.
- **Flows:**
  - Genres: add, Alt+↑ reorder and remove all persist.
  - Genre page: Show more fetches offset 10. Add/Undo updates the index.
  - Search: debounced (one request per typing burst). Tabs and Show more work. Adding an album updates Home's count right away. The query survives Back. No-results, start and recent-searches copy all match.
  - Album: save/unsave with Undo. The footer shows the release date and © ℗.
  - Playlists: page in 50s while scrolling (120 songs, "8 hr 24 min"). Someone else's playlist lists its songs, per the December 2026 correction.
  - Now Playing: seek is sent on release only, and volume is throttled (6 calls per drag). Shuffle uses `aria-pressed`. Queue tap jumps to the track.
  - Settings: theme persists and updates theme-color. Clear cached library resyncs.
- **History and deep links:** back/forward through drill-downs restores the screen and selection. Desktop arrowing uses replaceState, so there is no history spam. Reloading any route works at `/` and at `/shelf/`.
- **PWA:**
  - The manifest is valid, relative and standalone. Icons are 192, 512 and 512 maskable, and their real pixel sizes match. Chromium reports no installability errors.
  - The service worker is scoped to the sub-path. The shell, library and cached album pages work offline after reload, and `offline.html` is served as the fallback.
  - The update flow works: a new SW triggers the "A new version of Shelf is ready" toast, Reload swaps it in, and old caches are deleted.
- **Weight:** a cold load is 38 requests: JS 150 KB, CSS 54 KB, fonts 116 KB (unminified, uncompressed, local). FCP was about 110–160 ms locally.
- **Robustness:** rapid taps (10× next, 6× play/pause) leave the UI matching the server state. There are no console errors in any flow.
