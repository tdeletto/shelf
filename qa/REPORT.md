**Verdict (round 11): RELEASABLE for the urgent update fix. A waiting version now takes over at launch, a new version during a session shows the toast, there is no reload loop, offline still works, and precaching skips the HTTP cache. But the fix fails two of the stated requirements in edge cases (R11-1, R11-2). Each is a small change, so I recommend fixing both before this deploy. No other regressions.**

# Round 11

Tested on 2026-12-20 against `main` @ b146505 (lead: launch auto-swap, mid-session toast, `reg.update()` on visibilitychange, precache with `cache: 'reload'`).

| Suite | Round 11 |
|---|---|
| t1 | 8/8 |
| t2 | 10/10 |
| t3 | 9/9 |
| t5 | 17/17 |
| t6 | 8/8 (old SW test moved to t15) |
| t7 | 15/15 |
| t8 | 6/6 |
| t9 | 20/20 |
| t10 | 20/20 |
| t11 | 29/29 |
| t12 | 8/8 |
| t13 | 15/15 |
| t14 | 5/5 |
| **t15-round11** (new) | 7/9 (R11-1, R11-2) |
| t4 axe, 96 runs | 0 violations |
| Builder selfcheck | 30/30 |
| Shots, 5 viewports × 2 themes | 0 console errors |

`app/` was left unchanged.

**How t15 works.**
- It deploys scratch copies of the app (`git archive`, with VERSION and a build marker patched in) to a temp directory.
- `qa/tests/static-server.cjs` serves them on :8002 with `Cache-Control: max-age=600` on every file except `sw.js`, as a CDN would. So stale-cache bugs show up.
- `app/sw.js` is no longer edited during tests.
- "Returning user" means the page was loaded under the worker. In Chromium, the first-visit page and the first reload after it both report no controller while `main.js` runs.

## Verified

- **(a) New version deployed, app reopened.**
  - It switches to the new build after one automatic reload, with no toast.
  - Only the new shell cache is left.
  - In the 16s after that, there are no more reloads (no loop).
- **(a2) The user's case: a worker already waiting at launch.**
  - Mid-session the toast appears.
  - If it's ignored, the next launch or reload activates the waiting worker automatically, with one reload and no toast.
- **(b) New version arrives mid-session (>15s).**
  - The `visibilitychange` check finds it and shows "A new version of Shelf is ready." with Reload, and there is no automatic reload.
  - Reload swaps to the new build with exactly one reload, and the old cache is removed.
- **Offline after an update.** The shell loads from the new cache, with the offline banner.
- **Stale HTTP cache.** Every file is served with max-age=600 and the browser's HTTP cache already holds the old files, yet the new precache's `js/main.js` is the new build. `cache: 'reload'` works.
- **Two tabs.**
  - Tab 1 is playing in this browser and has the toast. Opening a second Shelf tab does not reload tab 1, and the music keeps going.
  - Tab 2 also stays on the old build while tab 1 is open. That is acceptable.
- **Migration from the previous build (2b44174).**
  - Reload 1 shows the old build's toast.
  - Reloads 2 and 3 stay on the old build with no toast.
  - After all Shelf tabs are closed and Shelf is reopened, it runs the new build, and it stays on it.
  - **So the user needs one manual step on their current install:** tap Reload on the toast if it shows, or fully close every Shelf tab or window (on a phone, swipe the installed app away) and reopen. Reloading alone keeps them on the old build. From then on, the new code applies updates by itself.

## Defects

- **R11-1 (minor): Reload on the toast does nothing in a first-visit tab.**
  - `hadController` is read once, while `main.js` runs. In a tab that became controlled through `clients.claim()` (the first visit, and in Chromium also the first reload after it), it is `false`.
  - When a new version arrives later in that session:
    - the toast still shows (by then the page has a controller);
    - tapping Reload activates the new worker and deletes the old cache;
    - but the page never reloads, so the old JS keeps running against the new cache.
  - Fix: in `offer()`, record that this page asked for the swap (or check the controller when `controllerchange` fires) and reload on that, not on the load-time controller.
- **R11-2 (minor, but it breaks "never cut off"): the automatic swap can cut off music.**
  - The launch rule only looks at time (<15s). If playback starts in this browser before the new worker finishes installing (a slow network, or tapping Play right away), the auto swap reloads the page and stops the music.
  - In t15, playing at about 5s while the update installed cut the music, with an automatic reload.
  - Fix: in `offer()`, skip the auto swap and show the toast if anything is playing (or has played) in this browser, or if the player has been connected.


# Round 10 (2026-12-19, `main` @ b629f32 + working tree)

**Round-10 verdict: RELEASABLE.**

Tested on 2026-12-19 against `main` @ b629f32 plus the lead's uncommitted fix in the working tree, in mock mode:

- `.back` right padding 12px → 8px.
- `.back.icon-only` has a min-width of 44px, centred, with no padding.
- The service-worker file list is rebuilt.

| Suite | Round 10 |
|---|---|
| t12 | 8/8 |
| t13 | 15/15 |
| t14 | 5/5 (hit-box check now requires 44×44) |

Logs are in `qa/results/r10-*.log`.

- **R9-1 fixed.** On the phone Song page opened from Now Playing, "Now Playing" now shows whole at 390: it needs 139px and the column is 140px. At 320 the column is 105px, so it correctly shows the chevron alone. "Gold 1" now fits at 320 as well.
- **R9-2 fixed.** The chevron-only back button is 44×44 at 320.
- **Header.** On all 22 screens (11 paths × 320/390):
  - no label is clipped;
  - the name is always "Back to <full name>";
  - the gap to the title is at least 4px;
  - the grid columns and title are unchanged, because the side columns are `1fr` and don't depend on the button.
- **Note, not a defect.** In 1 of 5 runs, "Gold 1" at 320 (needs 88, column 88.75) showed the chevron instead of the label. The probable cause is sub-pixel rounding in `ceil(chrome)` while the screen slides in. It always errs toward the chevron, so the rule still holds. t14 now tolerates the chevron when the label is within 1.5px of fitting.


# Round 9 (2026-12-19, `main` @ 1058745)

**Round-9 verdict: RELEASABLE.**

Tested on 2026-12-19 against `main` @ 1058745 (Builder: the back label shows only when the whole label fits), in mock mode.

| Suite | Round 9 |
|---|---|
| t1 | 8/8 |
| t2 | 10/10 |
| t3 | 9/9 |
| t5 | 17/17 |
| t6 | 9/9 |
| t7 | 15/15 |
| t8 | 6/6 |
| t9 | 20/20 |
| t10 | 20/20 |
| t11 | 29/29 (Now Playing check updated, see below) |
| t12 | 8/8 (R6-1 check updated to the new rule) |
| t13 | 15/15 (R7-2 check updated to the new rule) |
| **t14-round9** (new) | 5/5 |
| t4 axe, 96 runs | 0 violations |
| Builder selfcheck | 30/30 |
| Shots, 5 viewports × 2 themes | 0 console errors |

Logs are in `qa/results/t*.log`, `qa/results/selfcheck.log` and `qa/results/r9-shots-*.log`.

## R7-2 verified (lead rule: whole label or chevron only)

- **Paths checked.** The ellipsis scan in t14 covers 11 paths at both 390 and 320, 22 screens in all:
  - Popular
  - releases
  - album from releases
  - song from album
  - artist from song
  - long album from Albums
  - artist from long album
  - song deep link
  - artist from Artists
  - playlist
  - artist from search
- **On every screen:**
  - no visible label is clipped;
  - the label is shown exactly when its full width plus the chevron fits the column, and is the full destination name when shown;
  - the name is "Back to <full name>";
  - the gap to the title is at least 4px.
- **Shown whole:**
  - at 390: "Discography", "Gold 1", "Songs", "Artists", "Playlists" and "Search";
  - at 320: "Artists".
  - Everything else is chevron only.
- **Resize round trip (390→320→290→390→430→290→390).** "Playlists" drops to the chevron when it would be cut and comes back when there is room again. The label never flickers and is never cut off.
- **Tests updated.**
  - The t12 R6-1 and t13 R7-2 checks now fail on any clipped label, not only labels under 48px.
  - The t11 "Song page from Now Playing" check now asserts the name "Back to Now Playing", and a label that is either the whole text "Now Playing" or the chevron alone.
  - I agree with the Builder that the old assertion of visible "Now Playing" text no longer matches the rule.

## Polish (not blocking)

- **R9-1 The header leaves the label too little room. "Now Playing" should fit at 390.**
  - On the phone Song page opened from Now Playing:
    - "Now Playing" plus the chevron needs 143px;
    - the left column is 140px at 390 and 105px at 320;
    - so at 390 it misses by 3px and shows the chevron alone.
  - Two things take the room:
    - The bar is a `1fr auto 1fr` grid. The liner title is invisible (opacity 0 until you scroll), but it still reserves its auto column ("Fire Signal", 86px, and more for longer titles; on the long album page the left column is only 88px).
    - The `.back` button's 12px right padding is counted in the 42px of chrome around the label.
  - Several other labels miss by only a few pixels:
    - at 320: "Songs" (94/89), "Gold 1" (92/89) and "Playlists" (109/108.9);
    - at 390: "Albums" (103/88).
  - Either of these would let "Now Playing" show at 390 and these labels show at 320:
    - not reserving the hidden title's width until it fades in;
    - trimming the back button's right padding.
- **R9-2 The chevron-only back button is 42×44.** DESIGN §7 calls for every touch target to be at least 44×44 (the hit box is 4 + 24 icon + 2 + 12 padding). It passes WCAG 2.5.8 AA (24px). Chevron-only is now the usual state at 320, so the 2px shortfall comes up more often.

The `app/` and `design/` trees were left unchanged.


# Round 8 (2026-12-19, `main` @ 6e50c1f)

**Round-8 verdict: RELEASABLE.**

Tested on 2026-12-19 against `main` @ 6e50c1f (Builder 9af2dfd, de20c9c, 6e50c1f), in mock mode. The mock browser player now rejects a token without the required scopes, as the real Spotify player does, with an authentication_error of "Invalid token scopes".

| Suite | Round 8 |
|---|---|
| t1 | 8/8 |
| t2 | 10/10 |
| t3 | 9/9 |
| t5 | 17/17 |
| t6 | 9/9 |
| t7 | 15/15 |
| t8 | 6/6 |
| t9 | 20/20 |
| t10 | 20/20 |
| t11 | 29/29 |
| t12 | 8/8 |
| t4 axe, 96 runs | 0 violations |
| **t13-round8** (new) | 13/15. The two failures are R7-2 at 390px and at 320px. |
| Builder selfcheck | passes |
| Shots, 5 viewports × 2 themes | 0 console errors |

Logs are in `qa/results/r8-*.log`.

## Browser player ("Play in this browser") verified

- **Scopes.** The sign-in request asks for exactly 11 scopes: the previous 9 plus `user-read-email` and `user-read-private`, with no duplicates. The Spotify Web Playback SDK requires those two (see `design/spotify-docs/scopes.md`), so this is the cause of the authentication_error the user saw.
- **Session from an older sign-in.** The browser player isn't started. One prompt appears, "Shelf needs one more permission to play in this browser." with a **Reconnect Spotify** button. After a reload and navigation it doesn't appear again. Settings keeps the status line and a Reconnect row; the generic Reconnect row isn't shown twice. Phones get no prompt, because the browser player isn't offered there.
- **Reconnecting.** It returns to the same route (`#/albums` → `#/albums`). The new grant includes both scopes, the browser player reaches "ready", and there is no further prompt or Reconnect row after a reload.
- **Player rejects the token anyway.** Settings shows the full message: "Couldn't sign the browser player in (Invalid token scopes). Reconnect Spotify, and check that Web Playback SDK is ticked under APIs used in your Spotify app's settings." It shows a Reconnect button and the error is logged to the console as a warning.
- **Readability.** The status text wraps and isn't clipped or overlapped by the toggle at 1280px or at 1024px, the narrowest desktop width. The Playback card exists only on desktop, so at 320px (phone layout) there is no browser-player copy to check.
- **Email.**
  - I scanned localStorage, sessionStorage and IndexedDB (`shelf`) and found no email address and no "email" key.
  - The profile request (`/me`) is cached in memory only. Only the id, display name and avatar are kept. No app code reads `.email`.
  - Limitation: the mock's profile response has no email field. The live check therefore relies on reading the code, plus that scan.

**Note for the user:** after deploying, Shelf will ask once to reconnect Spotify. This also requires "Web Playback SDK" to be ticked under "APIs used" in the Spotify app's settings on the developer dashboard.

## Round 7 items

| ID | Status | Evidence |
|---|---|---|
| R7-1, Now Playing title hit area | **Resolved** | 44px on desktop and phone, and the artist and album links stay at 44px. |
| R7-2, back label cut text | **Open · polish** | Still shows "Son…" for "Songs" (47px) and "Gold…" (47px) at 320px, and "Alb…" (46px) at 390px. The new check (`room = column − 38`) overestimates the space by a few pixels, so labels just over the limit are cut instead of switching to the chevron. See `qa/shots/phone-320-r8-back-song.png`. Fix: measure the actual space (button width minus chevron and padding) and switch when the label's natural width is larger and the space is under 48px. |
| R7-3, Search tabs arrow keys | **Resolved** | ←, →, Home and End keep focus on the selected tab, with exactly one tab in the Tab order. |

**Not tested here:** the live Spotify Web Playback SDK (sdk.scdn.co is blocked in this sandbox), real devices, and the live API. After deploying, do a real-account smoke test of "Play in this browser".

---

# Round 7 (2026-12-19, `main` @ 65b91eb)

**Round-7 verdict: RELEASABLE (polish R7-1..R7-3).**

Tested on 2026-12-19 against `main` @ 65b91eb (Builder 728dd99, 57038b0, 65b91eb; DESIGN v1.4.1 @ feb6832), in mock mode. I verified each fix independently with the new suite `qa/tests/t12-round7.cjs`. The Builder selfcheck passes.

| Suite | Round 7 |
|---|---|
| t1 | 8/8 |
| t2 | 10/10 |
| t3 | 9/9 |
| t5 | 17/17 |
| t6 | 9/9 |
| t7 | 15/15 |
| t8 | 6/6 |
| t9 | 20/20 |
| t10 | 20/20 |
| t11 | 29/29. The de-dup check now follows v1.4.1. |
| t4 axe, 96 runs | 0 violations |
| **t12-round7** | 7/8. The one failure is R7-1 (polish). |
| Shots, 5 viewports × 2 themes | 0 console errors |

Logs are in `qa/results/r7-*.log`.

## Fix verification

**R6-1, phone back label: resolved.** I walked 11 paths at both 390px and 320px: Artist, Popular, Discography, album from releases, song from album, artist from song, a long album name from Albums, artist from the long album, playlist, and artist from search. Results:
- The label never touches the title. The minimum gap is 20px.
- Long names ellipsize ("The Endless Harb…").
- The accessible name is always "Back to <full destination>".
- At 320px the label drops to the chevron alone when there's no room.

Screenshots: `qa/shots/phone-390-light-r7-back-long.png`, `phone-320-light-r7-back-long.png`.

**R6-2, release tabs: resolved.** Pressing →, →, ←, End, Home and ← keeps focus on the selected tab each time. Exactly one tab has `tabindex="0"`, and Tab moves into the panel.

**R6-3, de-dup: resolved, and it matches v1.4.1.** I checked 10 pairs that should merge and 10 that should stay separate:
- **Merged (version suffixes):** Remastered 2011, (Live), [2019 Mix], (Taylor's Version), Single Edit, (Live) [Remastered], "- Live at …", "– Acoustic", (Demo), Mono.
- **Kept separate:** Part I/II, Pt. 1/2, Take 2, (Reprise), (feat. …), and titles that merely contain a keyword ("Live Forever", "Mix Tape", "Single Ladies").
- **Generic titles:** "Intro" and "Untitled" merge only within one album.

In the app, Popular shows no duplicate keys and no re-release rows.

**R6-4, hit areas: partly resolved.** The Song page links measure 44px (album) and 46px (artist). The Now Playing title button is still under 44px; see R7-1.

**R6-5, fetching past a known total: resolved.**
- All releases: Show more for 36 albums fetches only offset 30.
- `searchPage` with a known total of 25 never asks for offset 30 or beyond.
- Popular's maximum offset was 410, below the total of 414.

## Remaining items (all polish)

**R7-1 · polish · Builder · The Now Playing title button's hit area is 36–37px**, on both phone and desktop. It is drawn at 44px, but the artist line's padded links (`z-index: 1`) cover its bottom 7px. That passes AA's 24px but misses §9.20's 44px. Fix: let the title button sit above the artist line, or reduce the artist link's top padding by 7px.

**R7-2 · polish · Builder · Some back labels show cut text when the spec says chevron only.** v1.4.1 says that below 48px the back button shows the chevron alone. Two cases show cut text instead:
- 390px: "Alb…" at 46px, on a long album.
- 320px: "Gold…" at 47px, on a song page.

In the first case the liner title is still invisible at the top (opacity 0), but its 190px cell is reserved anyway. Fix: apply the 48px rule. Optionally, size the cap from the visible title only.

**R7-3 · polish · pre-existing · Search tabs ignore arrow keys.** The All releases tabs now support them.

**Not tested here:**
- the live Web Playback SDK under the CSP;
- touch gestures on a real device;
- the live Spotify API (rate limits and real catalogue titles for de-duplication).

Do a short smoke test with a real account after deploy.

---

# Round 6 (2026-12-19, `main` @ 41b5192)

**Round-6 verdict: NOT RELEASABLE (R6-1).**

Tested on 2026-12-19 against `main` @ 41b5192 (DESIGN v1.4 @ 3285f87; lead 8a77c0a; Builder dc9017a, 339f866, 41b5192), in mock mode. The mock includes the deep-catalogue artist "The Endless Harbours", who isn't in the library. The Builder selfcheck passes 27/27.

| Suite | Round 6 |
|---|---|
| t1 | 8/8 |
| t2 | 10/10 |
| t3 | 9/9 |
| t5 | 17/17 |
| t6 | 9/9 (first sync still 115 requests) |
| t7 | 15/15 |
| t8 | 6/6 |
| t9 | 20/20 |
| t10 | 20/20 |
| t4 axe: 24 screens (6 new) × phone/desktop × light/dark = 96 runs | **0 violations** |
| **t11-round6** (new, 29 checks) | 25/29. The failures are R6-1, R6-2, R6-3 and R6-4. |
| Screenshots, 5 viewports × 2 themes | 0 console errors |

Logs are in `qa/results/r6-*.log`.

**Test updates:**
- **t7, genre page:** each section now fires 3 parallel requests (offsets 0/10/20), and "Show more songs" fetches offsets 30/40/50. Show more artists is hidden when there are 21 artists, and no rows are duplicated.
- **t7, Search Albums tab:** the tab loads offsets 0/10/20 and Show more fetches 30/40/50. The rows equal the API pages concatenated in offset order (merge order checked), with no duplicates.
- **t9:** the B-13 check now reads `artist-releases.js`; `artist-more.js` was removed in v1.4.
- **t4:** now also covers the artist page for an artist not in the library, Popular, All releases (Albums and Appears on), the Song page and the unavailable-song state.

## Verified working

- **30 per page.** `searchPage` fires offsets n, n+10 and n+20 in parallel. It respects the offset ceiling: 980 fetches 980 and 990, 990 fetches only 990, and `next` is null at the ceiling. If a later page fails, paging stops without leaving a gap.
- **Artist page for any artist.**
  - Not in library: "Not in your library", Play and Shuffle, and "Follow <name>" with `aria-pressed`. No library section. Popular shows 5 ranked rows (named "1, Title, from Album, year", each with an Add toggle), the honest scope note and "See all popular songs". Discography leads to All releases.
  - In library: In your library (albums plus All songs), then Popular and Discography.
  - Play on a non-library artist plays the Popular list.
  - Cost: the first visit is GET /artists/{id} plus 3 searches; a revisit in the same session makes no requests. Nowhere does the UI say "top tracks" or show popularity.
- **Popular page.**
  - 30 unique rows; opening it fetched 3 more searches to fill 30 after de-duplication.
  - Show more continues the ranks from 31. It stops when a page adds nothing; for the mock artist that was 370 rows at a maximum offset of 410, well under 1000.
  - Tapping a row plays from that row. The ⋯ menu has Song details.
- **All releases.**
  - Tabs are a proper tablist. Albums shows "36 albums · newest first", 30 rows in non-increasing year order with Add toggles; Show more brings it to 36 and then hides.
  - Appears on rows read "Year · Album artist". Saved albums show "· In your library" and are pressed.
  - The deep link `?tab=single` is restored.
- **Song page (frame 24).**
  - Layout: SONG kicker, title, underlined artist links, "From <Album> · year" link, "Track 1 of 10 · 5:06", Play, Add to queue, the toggle "Add <title> to library", ⋯, On this record and attribution.
  - Play plays the album from this track, and Next follows the record. Add to queue sends one POST.
  - Tab reaches the artist link and then the album link, and Enter follows.
  - An unknown id shows "This song isn't available…", and an unknown artist shows a calm 404 on all three screens.
  - Song details works from library Songs (Shift+F10), album tracks, Popular and Up next. The Now Playing title opens the Song page on desktop and phone; on phone the back label reads "Now Playing".
- **Sub-path `/shelf/`:** Song, Popular and All releases deep links survive a reload.
- **Visuals:** match frames 07 and 21–24, apart from R6-1.

## Round 6 findings

**R6-1 · major · Builder · On phone, the back label overlaps the title.**
- 339f866 made the back label the previous screen's name, but `.back` is `max-width: 100%`, so long names run under the centred title.
- Measured overlaps: Popular −49 px ("The Endless Harbours" over "Popular"), Discography −69 px, and an artist page reached from the album "Blue Shadow (Complete Sessions)" −182 px.
- Screenshots: `qa/shots/phone-light-r6-popular.png`, `phone-light-r6-releases.png`, `phone-light-r6-back-overlap.png`.
- This brings back B-6 in a worse form, on any deep path. Frame 23 wraps the label onto two lines. Fix: either cap and ellipsize it, as B-6 did (for example `max-width: min(140px, 38%)`), or wrap it as in the frame.

**R6-2 · minor · Builder · Arrow keys on the All releases tabs lose focus** (WCAG 2.4.3). ←, →, Home and End switch the tab, but the async repaint replaces the focused tab button, so focus falls to `<body>` and further arrow presses do nothing.

Separately, the existing Search tabs don't respond to arrow keys at all (polish, pre-existing).

**R6-3 · minor · Builder, with the spec for the Designer · Popular de-duplication.**

My judgement: **title-only is the right basis for users.** The spec's "title + duration within 2 s" rule would keep "(Live)" versions, which are +25 s in the mock and usually differ in reality, and users don't want those as separate popular songs.

But `normTitle` is too greedy. It strips any " - …" suffix and any bracket containing take, session, mix and similar words, so genuinely different songs merge. Measured:
- "Movement - Part I" and "Movement - Part II" → merged.
- "Take Five (Take 2)" → merged.
- Identical generic titles from different records ("Intro", "Untitled") → merged.

Fix:
1. Strip a " - " suffix only when it contains a version keyword: Remaster, Live, Edit, Mix, Version, Mono, Stereo, Demo, Acoustic, Single.
2. Keep "Part …" and numbered suffixes.
3. For generic titles, key on title + album.
4. Designer: update §2.3 to describe that rule.

**R6-4 · polish · Builder · Two targets under 44 px:**
- The Song page album link's hit area is **40 px** (the artist link is 44). §9.20 asks for ≥44.
- The phone Now Playing title button (new in v1.4) is drawn and hit at 30 px. That passes AA's 24 px.

**R6-5 · polish · Builder (quota judgement)**
- All releases opens with 6 requests: Albums 3 × 10, plus offset-0 probes for Singles, Compilations and Appears on. I accept the probes: three requests, made once, to avoid dead tabs is reasonable for a personal quota. They could use `limit=1` to cut the payload; the count stays the same.
- `parallelPage` ignores a known `total`. With 36 albums, Show more fetches offsets 30, 40 and 50, and 50 is wasted. Cap the offsets at `total` when it's known.
- A search tab or genre section with ≤10 results still costs 3 requests. That's inherent in the parallel design, and acceptable.

## Earlier findings

Everything from rounds 1–5 is still resolved, apart from B-6, which R6-1 brings back.

---

# Round 5 (2026-12-19, `main` @ be9e69a)

**Round-5 verdict: RELEASABLE.**

Tested on 2026-12-19 against `main` @ be9e69a, with the same setup as before.

**R4-1 is resolved.**
- **Shortcuts On:** Space toggles play/pause when focus is outside text fields and controls.
- **Focused control:** Space activates only that control; the switch flips and no play request is sent.
- **Text field:** Space types a space.
- **Shortcuts Off:** Space only activates the focused control.
- **`?` sheet:** reads "Space: Play / pause" again.

**Test change:** the t10 Space check now verifies the change in player state. On "This browser" the toggle goes through the (mock) Web Playback SDK, not a Web API call, and the check now accepts either path. That is correct behaviour.

| Suite | Round 5 |
|---|---|
| t1 | 8/8 |
| t2 | 10/10 |
| t3 | 9/9 |
| t5 | 17/17 |
| t6 | 9/9 |
| t7 | 14/14 |
| t8 | 6/6 |
| t9 | 20/20 |
| t10 | 20/20 |
| t4 axe, 72 runs | 0 violations |
| Screenshots, 5 viewports × 2 themes | 0 console errors |

Logs are in `qa/results/r5-*.log`.

**Not covered by testing here (carried from round 1):**
- The live Web Playback SDK is untested under the CSP, because sdk.scdn.co is blocked in this sandbox.
- Long-press and swipe gestures were tested only with Chromium touch emulation.
- Everything ran in mock mode, never against the live Spotify API.

Do a short real-device and real-account smoke test after deploy.

---

# Round 4 (2026-12-19, `main` @ 20360ec)

**Round-4 verdict: NOT RELEASABLE (R4-1).**

Tested on 2026-12-19 against `main` @ 20360ec (DESIGN v1.3 @ 363b64d), with the same setup as before.

| Suite | Round 4 |
|---|---|
| t1 auth/routing | 8/8 |
| t2 faults | 10/10 |
| t3 lists | 9/9 |
| t6 PWA/perf | 9/9 |
| t7 functional | 14/14 |
| t8 touch | 6/6 |
| t9 round 2 | 20/20 |
| t4 axe, 72 runs | 0 violations |
| **t5 keyboard** | 16/17. The failure is "Space toggles play/pause" (R4-1). |
| **t10 round 3** | 19/20. The failure is "Space ruling (On)" (R4-1). |
| Shots, 5 viewports × 2 themes | 0 console errors |

Logs are in `qa/results/r4-*.log`.

**Test change (t10).** The Shift+N/Q "did nothing when Off" check no longer reads the pane's text. That text now contains the hidden "Now Playing" h1, and the desktop pane shows Now Playing by default, so the old check misread it. The new check looks for real effects from Settings: no route change, no Up next screen, and focus left where it was.

I also added two Space tests that follow the lead's ruling:
- **On:** Space with focus on no control toggles playback.
- **On a focused control:** Space activates only that control (it flips the switch and sends no play request), and in a text field it types a space.

## R4-1 · major · Builder · With shortcuts On, Space no longer toggles playback

Commit 3a59027 removed `case ' '` from the global key handler in `main.js`. The `?` sheet now says "Space: Press the focused button".

Repro: start playback, click an empty area so nothing is focused, and press Space. Nothing happens and no play/pause request is sent (t5, t10).

This contradicts DESIGN v1.3 §4.2 ("Space | Play / pause, when focus is not in a text field") and the lead's ruling. It removes a primary documented control for keyboard users.

What still works correctly:
- With shortcuts Off, Space only activates the focused control.
- With shortcuts On, Space on a focused button activates that button.

Fix: restore the global case, gated as follows:
- `shortcutsOn()` is true;
- focus is not in a text field;
- focus is not on a button, link, summary, slider or switch.

Also restore the `?` sheet entry "Space: Play or pause".

## Round-3 findings

| ID | Status | Evidence |
|---|---|---|
| R3-1 switch Off contrast | **Resolved** | The Off track is `--ink-2`. Contrast is 6.93:1 Off and 5.81:1 On in light, and 6.78:1 Off and 3.13:1 On in dark. See `qa/shots/desktop-light-r4-switch-off.png`. |
| R3-2 shortcuts Off gaps | **Resolved** | With shortcuts Off, Shift+L on a row does nothing, and Space with nothing focused does nothing. |
| R3-3 Now Playing focus | **Resolved** | Shift+N focuses play/pause on phone, and on desktop through the new pane button. The hidden h1 "Now Playing" is in place and the track title is now an h2. Esc returns focus to the opener on both, and tapping the bar also focuses play/pause. A hidden heading left over from the outgoing screen is `aria-hidden`. |
| R3-4 popover Shift+Tab | **Resolved** | Both Tab and Shift+Tab out close the popover, and focus stays on the pill. A re-render inside it doesn't close it. |
| R3-5 switch name | **Resolved** | The accessible name is "Keyboard shortcuts", with the helper text as its description. |

No other regressions: every round-1, round-2 and round-3 check still passes.

---

# Round 3 (2026-12-19, `main` @ 1ad7a7b)

**Round-3 verdict: NOT RELEASABLE (R3-1).**

Tested on 2026-12-19 against `main` @ 1ad7a7b (DESIGN v1.2 @ 71cdb26), with the same setup as round 2. I checked each ruling against DESIGN v1.2, not against the Builder's notes.

| Suite | Round 3 |
|---|---|
| t1 auth/routing | 8/8 |
| t2 faults | 10/10 |
| t3 lists | 9/9 |
| t5 keyboard | 17/17 |
| t6 PWA/perf | 9/9 |
| t7 functional | 14/14 |
| t8 touch | 6/6 |
| t9 round 2 | 20/20 |
| t4 axe, 72 runs | 0 violations |
| **t10-round3** (new: one check per v1.2 ruling) | 11/18. The failures are R3-1 to R3-5. |
| Shots, 5 viewports × 2 themes | 0 console errors |

Logs are in `qa/results/r3-*.log`.

Test changes:
- **t5:** the first test no longer expects focus to stay inside the open popover. It now checks that Tab-out closes the popover, and that focus lands on the opener rather than `<body>`. It passes.
- **t9:** the Add toggle check now follows the lead's ruling: a constant name "Add X to library", with state carried by `aria-pressed`.

## Rulings verified

- **R2-1, Keyboard shortcuts switch: partly done.**
  - Working: `role="switch"`, default On. Space and Enter both toggle it, and the setting persists across reload. With it Off, Shift+S/R/L/N/Q/O/A, `/` and `?` do nothing outside fields. Type-to-jump, arrows, Enter and Ctrl+→ still work. Turning it On restores the shortcuts.
  - Open: see R3-1, R3-2 and R3-5.
- **R2-2, Now Playing focus: not as ruled.** See R3-3. On phone, Esc does return focus to the opener.
- **R2-3, genre removal focus: resolved.** Focus moves to the next row, the previous row after removing the last one, and "+ Add genre" once the list is empty. Undo focuses the restored row at its old position.
- **R2-4, popover: half done.**
  - Working: Tab past the last device closes the popover and focus goes to the pill. A re-render inside it (Refresh devices) keeps it open.
  - Open: Shift+Tab out of it does not close it (R3-4).
- **R2-5, decade headers: resolved.** They render "2020s" … "1960s", in the menu and the sticky header. Letter headers stay uppercase.
- **R2-6, Add toggle: resolved.** The name stays "Add X to library" through on, off and Undo, `aria-pressed` flips, and focus stays on the button.

## Round 3 findings

**R3-1 · blocker (AA) · Designer + Builder · The Off state of the Keyboard shortcuts switch fails non-text contrast** (WCAG 1.4.11).
- The Off track is `--line-strong`, 24 % ink. On the card that works out to **1.69:1** in light and **2.03:1** in dark. The thumb against that track has the same ratios, so neither the control nor its state reaches 3:1.
- On measures 5.81:1 in light and 3.13:1 in dark.
- Screenshots: `qa/shots/phone-light-r3-switch-off.png`, `phone-dark-r3-switch-off.png`.
- Fix: make the Off track `--ink-2`, or give the track a 1px `--ink-2` border. Add the switch to the §6 contrast table.

**R3-2 · minor · Builder · Shortcuts Off doesn't cover two keys that §4.2 says it should.**
1. Shift+L on a focused list row still toggles the library (`ui/listbox.js:335` and `:357` ignore the preference).
2. Space with nothing focused still toggles playback (`main.js` exempts `' '`). §4.2 says Space "no longer toggles playback globally" when Off.

Neither is a WCAG 2.1.4 failure on its own: Shift+L is only active while the list has focus, and Space isn't a character key. Both contradict the spec, and both can be fired by speech input.

**R3-3 · minor · Builder · R2-2 isn't implemented as ruled.**
- Phone: Shift+N focuses the `h1.np-title` instead of play/pause.
- There is no visually hidden "Now Playing" heading.
- Desktop: Shift+N shows Now Playing in the pane but doesn't move focus at all. Focus stays in the menu list, or on `<body>`. §6 says "On desktop, the same happens in the pane."

Focusing the title on phone is accessible in itself. Only the desktop part leaves keyboard users without a focus move.

**R3-4 · minor · Builder · Shift+Tab out of the desktop popover leaves it open.**
- Focus moves to the pill, and the popover stays open because `sheet.js` exempts `.pill-hit` from focusout.
- A second Shift+Tab reaches "Up next" with the popover still open.
- §9 says it closes on "Shift+Tab before the heading".
- Fix: only exempt the pill for pointer events, so that a click on the pill still toggles the popover.

**R3-5 · polish · Builder · The switch's accessible name includes its helper text.** It reads as "Keyboard shortcuts Single-key shortcuts like Shift+S and /. …", and the same text is announced again through `aria-describedby`. Fix: point `aria-labelledby` at the title element.

## Status of round-2 findings

| ID | Status |
|---|---|
| R2-1 shortcuts can't be turned off | **Resolved for WCAG 2.1.4.** Gaps against the spec are R3-2 and R3-5; the switch contrast is R3-1. |
| R2-2 Shift+N focus | **Partly resolved.** Phone moves focus into the layer and returns it to the opener. Desktop and the play/pause target are R3-3. |
| R2-3 genre removal focus | Resolved |
| R2-4 popover Tab-out | **Partly resolved.** Forward Tab works; Shift+Tab is R3-4. |
| R2-5 decade headers | Resolved |
| R2-6 Add toggle | Resolved |

No regressions: every round-1 and round-2 check still passes.

---

# Round 2 (2026-12-18, `main` @ bb36bff)

**Round-2 verdict: NOT RELEASABLE (R2-1).**

Tested on 2026-12-18 against `main` @ bb36bff (Design v1.1 at d80e59e; Builder 060849b..bb36bff), in mock mode, in Chromium (Playwright). I re-ran all six areas of the plan. Viewports: 390×844 iPhone, Pixel 7, iPad, 1280×800 and 1440×900, plus 320×640 and a 200 % zoom equivalent (195×422), each in light and dark. The app was served from `/` and from `/shelf/`. The Builder's selfcheck passes 22/22.

| Suite | Round 2 |
|---|---|
| `t1-auth-routing.cjs` (sign-out now goes through the confirm sheet) | 8/8 |
| `t2-faults.cjs` | 10/10 |
| `t3-lists.cjs` (+ Shift+L on a selected row, with Undo) | 9/9 |
| `t4-axe.cjs`: 18 screens × phone/desktop × light/dark = 72 runs | **0 axe violations** (`qa/axe-results.json`) |
| `t5-keyboard.cjs` (Shift+letter keys; ↓ from search lands on a row link) | 17/17 |
| `t6-pwa-perf.cjs` | 9/9 |
| `t7-functional.cjs` (list/listitem selectors, "Add X to library" names) | 14/14 |
| `t8-touch.cjs` | 6/6 |
| `t9-round2.cjs` (new: v1.1 changes, round-1 fix checks, hit-area measurement, focus management) | 14/20. The 6 failures are the new findings below (R2-1 to R2-6). |
| `shots.cjs`, 5 viewports × 2 themes | zero console errors (`qa/shots/`) |

Logs: `qa/results/r2-*.log`.

**Test changes and why I accepted them.** I updated t1, t4, t5, t7 and shots only where v1.1 changed the spec, and I checked each change independently:
- **Shift+letter keys.** Moving actions off plain letters is correct: lists now type-ahead without side effects (B-3 fixed). However, Shift+letter is still a *character-key* shortcut under WCAG 2.1.4, so this needed a further fix (see R2-1).
- **List/listitem rows with a separate Add button.** This is a correct fix for nested-interactive: both controls are reachable by Tab and arrows, and axe is clean. The one problem is the toggle's naming (R2-6).
- **↓ from search lands on a row link.** That is the first control of the new pattern, so it's correct.
- **Sign-out confirm.** I checked the copy, Cancel, Esc and that focus returns to Sign out.

Two of my own round-1 test steps were wrong, and I fixed them:
- The skip-link test used `goto(sameURL#hash)`, which doesn't reload the page. The skip link is the first Tab stop on a real load.
- The live-region test depended on playback state left over from an earlier test.

**B-14, measured by hit area.** I probed with `elementFromPoint` from each control's centre outwards, after scrolling it into view:
- Settings Copy: drawn 85×36, hit area **86×44**.
- Settings Change: drawn 80×36, hit area **80×44**.
- Home Refresh: drawn 48×44, hit area 50×44.

None overlaps a neighbour. A phone sweep of Home, Search, Settings and the album liner found no B-14 target under 44 px tall. axe's target-size check passes. The 40 px desktop transport is allowed by v1.1 (pointer-fine) and passes AA. **B-14 is resolved.**

## Round 2 findings

**R2-1 · blocker · Designer + Builder · Single-character key shortcuts can't be turned off (WCAG 2.1.4, Level A).** The shortcuts Shift+S, Shift+R, Shift+O, Shift+N, Shift+Q, Shift+L, Shift+A, `/` and `?` work whenever focus isn't in a text field. Under 2.1.4, an upper-case letter or a symbol counts as a character key, so Shift+letter doesn't exempt these. Nothing turns the shortcuts off or remaps them, and they aren't limited to a focused component.

Speech-input users are most at risk: dictated text can fire them. Repro: on Settings, with nothing focused, a stray Shift+S sent `PUT /me/player/shuffle?state=true` (`t9`).

Fix: a Settings switch, "Keyboard shortcuts", on by default. It turns off the character-key shortcuts. Ctrl/⌘ combinations, Space and arrow keys can stay on. Show the setting in the `?` sheet too. DESIGN §4.2 needs the rule.

I missed this in round 1, when v1 already had the same issue with plain letters.

**R2-2 · minor · Builder · Shift+N opens Now Playing but leaves focus on `<body>`** (WCAG 2.4.3). This happens on phone and tablet. Tapping the bar does move focus to the title. The keyboard path doesn't, because `router.render` only moves focus when `dir` is `fwd` or `back`. The app behind the layer is inert, so the next Tab goes to the skip link before reaching the layer. Fix: focus `.np-title` whenever the layer opens.

**R2-3 · minor · Builder · Removing a genre in Edit mode drops focus to `<body>`** (`views/genres.js`, `paint()` rebuilds the card). A keyboard user who removes one genre has to Tab back in from the top. Undo itself works: the genre comes back at its old position, and the toast reads "Removed Folk". Fix: focus the next row's Remove button (or the previous one if it was the last row), and return focus to the restored row on Undo.

**R2-4 · minor · Builder · The desktop popover stays open when Tab moves past its last device** (B-8, partly resolved). Esc closes the popover and returns focus to the pill. Shift+Tab out and outside clicks also close it, and global shortcuts work while it's open and unfocused.

The problem is that the `<dialog>` comes last in the DOM. Tab from "Whole House" moves focus to the browser chrome, where `relatedTarget` is null, so `sheet.js` doesn't close the popover. When focus comes back to the page it lands on the skip link while the popover is still open. Fix: close on any focusout whose `relatedTarget` isn't inside the popover, including null. Alternatively, insert the popover after the pill in the DOM.

**R2-5 · polish · Builder · The Year-sort section headers render as "2020S".** The text is "2020s" as the spec says, but `text-transform: uppercase` on `.lb-head` turns the "s" into a capital (`qa/shots/desktop-light-r2-albums-year.png`). Fix: skip the transform for decade headers, or use `font-variant: small-caps` on letters only.

**R2-6 · polish · Designer + Builder · The Add toggle announces its state twice.** The button has `aria-pressed="true"` and also the name "Remove X from library", so it reads as "Remove X from library, toggle button, pressed". DESIGN contradicts itself here: §9 (B-1 note, line 437) asks for a changing name plus `aria-pressed`, while the §10 table (line 458) asks for a fixed name. Pick one:
- a fixed name ("X, in library") with `aria-pressed`; or
- a changing name without `aria-pressed`.

## Status of round-1 findings

| ID | Status | Evidence |
|---|---|---|
| B-1 blocker (axe) | **Resolved** | 0 violations in 72 runs. Add buttons are real controls in list items. The scrubber is ≥32 px on desktop and 44 px on touch. No `aria-setsize` on the listbox. The volume control is outside the device listbox. |
| B-2 major (skeletons) | **Resolved** | `.skel` fades from 0 to 1 after 150 ms; measured opacity 1 under the slow fault. |
| B-3 major (`L` in lists) | **Resolved** | "gl" and "Lo" type-ahead change nothing. Shift+L on a selected row toggles, with Undo. |
| B-4 genre errors | Resolved | One page-level error and no toast under 503. |
| B-5 offline controls | Resolved | t2 |
| B-6 back label vs title | Resolved | gap ≥ 4 px on every deep screen at 390 px |
| B-7 toasts over sheets | Resolved | `*-18-picker-after.png`, `*-20-nowplaying.png` |
| B-8 popover focus | **Partly resolved** | See R2-4. |
| B-9 edge swipe, NP swipe-down | Resolved | t8 |
| B-10 long-press menu closes on lift | Resolved | t8 (300 ms scrim guard). A real-device check is still advised. |
| B-11 404 editorial copy | Resolved | `views/playlist.js:101` maps a 404 on the first page to the "can still play it" state. Code check only; the mock has no 404 fault for this. |
| B-12 queue burst | Resolved | Code check |
| B-13 More on Spotify empty pages | Resolved | Code check |
| B-14 targets | **Resolved** | Hit areas measured above |
| B-15 first-sync progress | Resolved | Home listens to `library:progress`. |
| B-16 NP title ring | Resolved | `ipad-light-20-nowplaying.png`: no ring |
| B-17 "1 minutes" | Resolved | Code check |
| B-18 mock in SW / deploy | Resolved | Not in PRECACHE; `pages.yml` strips `app/js/mock`. |
| B-19 PKCE bias | Resolved | Rejection sampling (`b < 248`) |
| B-20 fling frame | Resolved | t3 |
| D-1 blocker (pill contrast) | **Resolved** | Opaque tint #E6EBF5; axe color-contrast passes everywhere. |
| D-2 major (key map) | **Resolved**, but see R2-1 | Plain letters only type-ahead. |
| D-3 redirect URI, D-4 relative paths, D-5 Account, D-6 playlist save | Resolved | The spec matches the build. The Account card shows the avatar, "Signed in to Spotify" and the Premium note. |
| D-7 320 px | Resolved | Icon-only pill in the bar; Now Playing footer stacked; no horizontal scroll (`narrow-light-r2-320-*.png`). At 200 % zoom the header doesn't collide (`zoom-r2-04-now.png`). |
| D-8 toast placement | Resolved | |
| D-9 albums sort | Resolved | Shift+A opens a radio group with focus inside. Name "Sort albums: Year, newest first"; decade headers; A–Z hidden for Year; persists across reload. Only issue is R2-5. |
| D-10 desktop transport 40 px | Resolved | Allowed for pointer-fine. |
| D-11 popover pattern | Resolved | Non-modal; see R2-4. |
| D-12 "this phone" | Resolved | |
| D-13 genre Undo | Resolved | See R2-3 for focus. |
| D-14 Up next bar | Resolved | Spec clarified. |

---

# Round 1 (2026-12-18, `main` @ 321caa9)

**Round-1 verdict: NOT RELEASABLE**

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
