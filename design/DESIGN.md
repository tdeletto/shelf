# Shelf design spec v1.4.1: "Menu with Liner pages"

Files in `/home/user/shelf/design/`:

| File | What it is |
|---|---|
| `DESIGN.md` | This spec. Where it and `reference.html` differ, this spec wins. |
| `tokens.css` | Design tokens. Import it unchanged. It includes the `@font-face` rules. |
| `fonts/` | Inter 400/500/600 and Newsreader 400 and 400 italic, as woff2 in latin and latin-ext subsets, with their OFL licences. Self-host these files. |
| `icons.svg` | Sprite with every icon as a `<symbol id="…">`. The path data is repeated in §11. |
| `icon.svg` | App icon source, maskable-safe. |
| `reference.html` | Static visual reference with key screens, desktop, dark theme and components. Open it next to `tokens.css`. |
| `shots/` | Screenshots of `reference.html` at deviceScaleFactor 1. QA compares the build against these. |

Artwork in the reference is placeholder. The dashed "Spotify logo" box marks where the official logo asset goes.

---

## Changes in v1.4.1

- Popular de-duplication now matches by title after stripping version suffixes only. It no longer uses duration (§2.3).
- Phone back-label cap restated (§7).

## Changes in v1.4 (navigation round)

- **Artist page, for every artist:** sections In your library (only if any), **Popular** (top 5 + "See all popular songs") and **Discography** (→ All releases). Discography replaces "More on Spotify". See §2.3.
- **New screens:**
  - **All releases** (§2.3.1): Albums / Singles & EPs / Compilations / Appears on.
  - **Popular songs** (§2.3.2): ranked by search, because top-tracks and popularity are gone from the API.
  - **Song page** (§2.4.1).
- **Links:** artist and album references on album, song and Now Playing pages are visibly underlined links (§9.20). Every song row's ⋯ menu has **Song details**.
- **Page size:** catalogue lists (Search tabs, Genre, Popular, All releases) now load **30 per page**, three requests of 10 each, so "Show more" appears a third as often.
- Reference frames 07 and 21–24.

## Changes in v1.3 (QA round 3)

- The switch Off track is `--ink-2` (6.93:1 light, 6.78:1 dark); it was `--line-strong`, which failed 1.4.11. Spec in §9.19, ratios in §6.
- Opening Now Playing by any route focuses play/pause.
- The switch's name is "Keyboard shortcuts", with the helper text as its description.

## Changes in v1.2 (QA round 2)

- **Keyboard shortcuts switch (R2-1):** new in Settings, rule in §4.2.
- **Focus targets (R2-2, R2-3):** for Now Playing and genre removal.
- **Popover (R2-4):** closes on focus leaving it.
- **Decade headers (R2-5):** not uppercased.
- **Add toggle (R2-6):** constant accessible name plus `aria-pressed`.

## Changes in v1.1 (after QA)

- **Contrast (D-1):** `--accent-tint` is now opaque, `#E6EBF5` light and `#222D42` dark. It was translucent before, which made the remote output pill 4.38:1 on the ground. The pill now reads 4.86:1 and 5.70:1 on any background. §6 lists every pair against both ground and surface.
- **Keyboard (D-2):** plain letters in lists only do type-to-jump. Single-letter actions moved to Shift + letter. See §4.2.
- **Matching the build:**
  - Redirect URI is the app's own directory URL (D-3).
  - Paths are relative (D-4).
  - Settings › Account shows display name, avatar, "Signed in to Spotify" and the Premium note, with no email or plan (D-5).
  - Playlists can't be saved or added; Shelf doesn't request `playlist-modify-public` (D-6). *Superseded: see §2.5.*
- **Narrow screens and zoom (D-7):** behaviour below 360px and at 200% zoom is specified, with frames 19 and 20 in the reference.
- **Smaller fixes:**
  - Toast placement over sheets and Now Playing (D-8).
  - Albums sort (D-9).
  - Pointer-fine target sizes (D-10).
  - The popover is non-modal (D-11).
  - Picker note covers tablets (D-12).
  - Genre removal has Undo (D-13).
  - Screens without the bar are listed (D-14).
  - Rows with a toggle use a list pattern rather than a listbox, with a reachable button (B-1).
  - Back-label collision (B-6).
  - Page-level errors on the Genre page (B-4).
  - Guard against the long-press click on a new scrim (B-10).
  - Copy for 404 editorial playlists (B-11).
- **New icon:** `sort` in `icons.svg`. Nothing else in `tokens.css`, `icons.svg`, `icon.svg` or `fonts/` changed.

---

## 1. Principles

1. **Your music, nothing pushed.** No feed, no recommendations, no podcasts, no upsell. Every screen opens on something the user chose.
2. **One list at a time.** You always know where you are and how to get back. Drill down, then go back. On desktop the extra space shows the item you highlighted. It never adds a second thing to navigate.
3. **Blue is where you are. Rust is what you hear.** Blue (accent) marks selection, focus and the active device. Rust (playing) marks the current track. Nothing else gets colour.
4. **Typography, not decoration.** Lists use Inter. Detail pages use Newsreader, set like a record sleeve. There are no gradients, glass effects, badges or accent stripes, and cover art is never altered.
5. **Calm when things go wrong.** States are plain sentences with one clear next step. No exclamation marks, no alarm colours, no automatic retries after a quota stop.

### Why one ground

Brief A used a cool grey ground (#EFEFEC) and brief C used cream (#F3EEE4). The whole app shares a single warm ground, **#F1EEE8**, for these reasons:

- If the ground changed on every drill-in, phone navigation would flicker between two backgrounds. On desktop the two panes would look like two separate apps.
- The liner feel comes from Newsreader type and the absence of cards: detail pages sit directly on the ground, while menus sit on white cards. That difference in structure is enough to tell list from sleeve.
- One ground keeps the dark theme coherent (one dark ground) and keeps the tokens small.

---

## 2. Information architecture

```
Setup (first run, or no Client ID saved)
   └─ Connect Spotify → Spotify consent → back to Home

Home (menu)
 ├─ Artists ─────── A–Z list ──→ Artist page
 │                                ├─ In your library: albums → Album page
 │                                ├─ All songs (this artist, in library) → song list
 │                                ├─ Popular (top 5) → See all → Popular songs (search-ranked, 30 per page)
 │                                └─ Discography → All releases (tabs: Albums · Singles & EPs · Compilations · Appears on)
 │   Any album row → Album page;  any song row ⋯ → Song details → Song page
 │   Song page → Album page / Artist page;  Album page → Artist page;  Now Playing → Song / Album / Artist
 ├─ Albums ──────── A–Z list ──→ Album page (liner)
 ├─ Songs ───────── A–Z list (tap plays, queue continues down the list)
 ├─ Playlists ───── list ──────→ Playlist page (liner)
 ├─ Genres ──────── your genre list (editable) ──→ Genre page (whole catalogue)
 ├─ Search ──────── tabs: All · Artists · Albums · Songs · Playlists
 └─ Now Playing ─── full screen (phone) or right pane (desktop) ──→ Up next
Top bar on Home: Settings (gear-style "settings" icon), top right
Everywhere: now-playing bar with output pill → Output picker
```

### 2.1 Home

- The top bar shows the wordmark "Shelf" (Newsreader italic 24) in the centre and a Settings icon button on the right. There is no back button.
- **Card 1 (Library):** Artists, Albums, Songs, Playlists, Genres. Counts come from the cached library. Genres shows how many genres the user keeps.
- **Card 2:** Search, Shuffle my library, then Now Playing. Shuffle my library plays 100 random songs drawn from liked songs and saved albums, each song once and avoiding the same artist twice in a row; the row is hidden while the library is empty. **Shuffle a genre** below it opens the genre sheet with counts and plays 100 random songs of the chosen genre. The Now Playing row's subtitle is "Song · Artist", in rust with the bars icon while something plays. When nothing plays, the subtitle reads "Nothing playing" in ink-2.
- Below the cards, centred, 13px ink-2: "Library updated 2 hours ago · **Refresh**". Refresh is an accent-text link. While refreshing, the line reads "Updating library…", and when done it returns to "Library updated just now".
- Settings sits in the top bar only, so it stays unobtrusive.

### 2.2 A–Z lists: Artists, Albums, Songs

- Items are sorted by name, ignoring a leading "The ", "A " or "An " (so "The Harbourmen" files under H, with its full name shown). Names starting with a digit or symbol go under "#".
- Each letter has a section header (§9.2), followed by one card holding that letter's rows.
- The A–Z fast index is on the right edge (§9.3). Show it only when the list has more than 30 items.
- **Artists:** text rows. The title is the name, the count on the right is "N albums" in the library (or "N songs" if the artist has no saved albums), then a chevron.
- **Albums:** art rows. Title is the album, subtitle is the artist, then a chevron.
  - **Sort (D-9):** a `sort` icon button on the right of the top bar (label "Sort albums: Title") opens a small sheet on phone or a popover on desktop. It is a radio list with a check on the current option:
    - **Title** (A–Z, default);
    - **Artist** (A–Z by artist, then year);
    - **Year, newest first**;
    - **Recently added**.
  - Store the choice locally.
  - Section headers follow the sort: letters for Title and Artist; decades for Year, written "1970s" or "2020s" with a lowercase s and **not uppercased** (the decade header turns off `text-transform`; R2-5); "This month", "Earlier this year", then years for Recently added.
  - The A–Z index only shows for Title and Artist. Type-to-jump always matches the album title.
- **Album covers (carousel):** a covers button beside Sort opens `#/covers`: a full screen on phone, the pane on desktop. It shares the sort order, and the phone remembers which view was used last.
  - The centre cover is flat; side covers turn 66°, overlap and sit further back. **This knowingly departs from Spotify's artwork guideline (don't animate or distort), at the user's request.** Artwork is still never cropped or overlaid with text.
  - Flick, drag, wheel, arrows, Page Up/Down, Home/End, letters, or the slider. Tapping a side cover brings it to the centre; tapping the centre one (or Enter, or Songs) turns it over to show its songs. The dice picks a random album. Phones that can vibrate give a light tick per cover.
  - Below: title (links to the album), artist, year and song count, Play/Pause, Songs, dice, slider. The section letter or decade is above the covers.
  - Reduced motion: no gliding, turning or vibration.
- **Songs:** text rows. Title is the song, subtitle is "Artist · Album". There is no chevron: tapping a row plays it, with the rest of the list as the queue. The ⋯ menu (long-press, or right-click on desktop) offers: **Song details**, Go to album, Go to artist, Add to queue, Remove from library, Open in Spotify.

### 2.3 Artist page (liner style)

Every artist gets this page, whether in the library or not. It is reached from the Artists list, from links on album, song and Now Playing pages, and from search, genre and Discography rows.

- **Top:** artist image at 120 × 120, unaltered with a 4px radius. If the image is not square, show it at its own aspect ratio with height 120. Below it, the name in Newsreader 36 and a meta line: "6 albums · 48 songs in your library", or "Not in your library".
- **Actions:**
  - Play (solid) and Shuffle (outline). With library songs they use the artist's library songs; otherwise they play the Popular list.
  - A follow toggle icon button on the right, with the constant name "Follow <name>" and `aria-pressed`.
- **Sections, in order:**
  1. **In your library**, only if the artist has saved albums or songs. A card holds the library album rows (subtitle is the year, newest first), then the last row "All songs" (count) → this artist's library songs.
  2. **Popular.** Under the header, a scope note in 13/18 ink-2: "Ranked by Spotify search, which favours the most-played songs." Then a card:
     - 5 **ranked song rows** (§9.21), each with an Add toggle; tapping plays from that song, with the list as the queue;
     - then a final row "See all popular songs" with a chevron → §2.3.2.
     - While loading: 5 skeleton rows. If nothing is found, use the copy in §10 and hide the card.
  3. **Discography.** A card with one row: "All releases", subtitle "Albums, singles, compilations, appearances", chevron → §2.3.1.
- **Footer:** attribution row (§9.12).

**How "Popular" is computed:** the Personal tier has no top-tracks endpoint and no `popularity` field. Search `type=track` with `q=artist:"<name>"`, and keep only tracks whose `artists[]` includes this artist's id. **Removing duplicates (v1.4.1):** collapse tracks whose titles match after normalising, keeping the first in search order, so re-releases collapse. To normalise:
1. Lowercase and trim.
2. Strip **only** version-keyword suffixes in brackets, or after " - ", that contain any of these words: Remaster/Remastered (with or without a year), Live, Mono, Stereo, Demo, Version, Edit, Mix/Remix, Acoustic, Single, Deluxe, Anniversary, Bonus, Re-recorded.

**Never merge:**
- part or take markers ("Part I" / "Part II", "Pt. 2", "Take 2");
- generic titles such as "Intro", "Outro", "Interlude" or "Untitled" when they come from different albums.

Duration is not used. Keep the search order. For the artist page, fetch 3 × 10 and cache it with the library cache. Don't call it "top tracks" anywhere.

#### 2.3.1 All releases (Discography)

- **Top bar:** back "‹ <Artist>", title "Discography".
- **Tabs (§9.18):** **Albums · Singles & EPs · Compilations · Appears on**, mapped to `include_groups` album / single / compilation / appears_on, one group per tab. The row scrolls horizontally on narrow screens, and the active tab scrolls into view. Hide a tab once it is known to be empty.
- **Under the tabs,** 13 ink-2: "9 albums · newest first". Use `total` from the response, and the tab's noun.
- **Rows** are art rows:
  - title is the release name; subtitle is the year, plus " · In your library" when saved; for Appears on, "Year · Album artist";
  - **Add toggle** on the right (in-library in accent-text when saved), with the rest of the row opening the album page;
  - the album currently playing gets the rust playing style.
- **Order and paging:** newest first, which is the API's order. Load 30 at a time (3 × 10), with "Show more" below the card. Never use infinite scroll.
- **Empty tab:** "No singles or EPs" / "Spotify lists none for this artist." (with the matching noun).

#### 2.3.2 Popular songs

- **Top bar:** back "‹ <Artist>", title "Popular".
- **Scope note** at the top (search icon, 14 ink-2): "Ranked by Spotify search, which favours the most-played songs. Tap a song to play from there."
- **List:** ranked rows (§9.21) with an Add toggle, 30 per page, and "Show more" below. Stop offering "Show more" when a page adds no new tracks for this artist, or when offset reaches 1000.
- Tapping plays from that row, with the rest of the list as the queue. The ⋯ menu offers Song details, Go to album, Add to queue and Open in Spotify.

### 2.4 Album page: the liner page

On phone the parts stack in this order:

1. **Cover:** full content width (viewport minus 2 × 16), square, unaltered, 4px radius.
2. **Title:** Newsreader 400, 36/40, tracking −0.012em, 20px below the cover.
3. **Artist line:** Newsreader italic 20/26, 4px below. **Each artist name is its own visible link** (§9.20) to that artist's page, separated by ", " and " & ".
4. **Meta line:** Inter 14 ink-2, tabular numerals, for example "1979 · Northlight Records · 11 songs, 43 min". The label field is deprecated in the API, so leave that part out when it is empty.
5. **Actions, 20px below:** **Play** (solid ink, play icon) and **Shuffle** (outline, shuffle icon). Push the in-library toggle and the ⋯ menu to the right.
6. **Track list, 20px below.** Hairline above and between rows. Each row is 52px with a grid of `28px number | title | duration`.
   - Multi-disc albums get a section header "Disc 1" and so on.
   - When a track's artists differ from the album artist, add the names after the title in ink-2: "Title · Guest Name".
7. **Footer, 32px below:** Inter 13 ink-2 with "Released 14 March 1979", then the copyright lines (© and ℗) from `copyrights`. Then the attribution row: Spotify logo slot and "Open in Spotify ↗".

The ⋯ menu contains: Add to queue, Go to artist, Open in Spotify, Copy link. Tapping a track plays the album from that track, and each track's ⋯ menu (long-press or right-click) offers **Song details**.

### 2.4.1 Song page (liner style, one track)

- **How to get there:**
  - **Song details** in the ⋯ menu of every song row: library Songs, album and playlist tracks, Search, Genre, Popular, Up next;
  - tapping the **title on Now Playing**;
  - a deep link (`#/track/<id>`).
- Tapping a song row still **plays** it; it never opens this page.
- **Data:** `GET /tracks/{id}`.

Parts, stacked on phone:

1. **Cover:** the album art at 200 × 200, left-aligned, unaltered, radius 4. It is smaller than on the album page, which tells the user this is one track rather than the record.
2. **Kicker:** caps label "SONG", 12/16 ink-2.
3. **Title:** Newsreader 36/40 (52/56 on desktop).
4. **Artist line:** Newsreader italic 20/26, with each artist a visible link (§9.20).
5. **Album line:** 14/20 ink-2, "From <Album> · 1979", where the album name is an accent-text underlined link to the album page. For singles: "Single · 2021", with "Single" linking to the release.
6. **Meta:** 14 ink-2, tabular numerals: "Track 3 of 11 · 3:55". Add " · Disc 2" when the album has more than one disc, and " · Explicit" when the track is explicit.
7. **Actions:**
   - **Play** (solid), which plays the album from this track so that Next follows the record;
   - **Add to queue** (outline, queue icon);
   - a **library toggle** on the right ("Add <title> to library", `aria-pressed`, liked songs);
   - the ⋯ menu: Go to album, Go to artist, Open in Spotify, Copy link.
8. **Section "On this record":** a card with an album row (art, title, "Album · year"), then one art row per artist (artist image, name, "Artist"). All have chevrons. These are the large touch targets for the same destinations as the links above.
9. **Footer:** attribution row with "Open in Spotify ↗".

- **Desktop:** the page shows in the liner pane, with the header laid out like the album page: cover 200, text to its right.
- **Back label:** the screen it came from ("Search", "Harbour Lights", "Now Playing").
- **Errors:** an unavailable track shows "This song isn't available" / "Spotify can't play it in your country, or it was removed." It still links to the album and artist when they are known.

The top-bar title is empty at first. When the album title scrolls under the bar, the album name fades in there (opacity, 140ms).

### 2.5 Playlist page

Same as the liner page, with these differences:

- The line under the title is italic "by Owner name".
- If there is a description, show it in Newsreader italic 16/24 ink-2, at most 3 lines with "More" to expand. Strip any HTML.
- The meta line is "24 songs · 1 hr 32 min".
- Track rows add the artist as a second line (14 ink-2), so rows are 60px.
- **Library toggle (replaces D-6, at the user's request).** Between Shuffle and ⋯, as on albums; also in the ⋯ and long-press menus. It needs `playlist-modify-public`, asked for in a sheet on first use, never up front. Someone else's playlist is removed at once with Undo. Your own asks first ("Delete playlist"), because removing it deletes it from the Spotify account.
- Load tracks 50 per page as the user scrolls. Show skeleton rows at the end while the next page loads.

### 2.6 Genres

**Genre filter (Albums, Songs, Artists, Playlists; lists and covers).** A chip above the list reads "All genres" and opens a sheet: "All genres", the user's own genres with counts, then "More styles" found in the library. When on, the chip shows the genre in accent text with a clear button. A list and its covers share the filter; it lasts until the app is closed.
- Genres belong to artists. They come from a table shipped with the app (`app/data`, built from MusicBrainz and Wikidata by `app/tools/build-genres.py`) and looked up on the device, so nothing about the library is sent anywhere. The sheet says what share of the list is covered.
- A song or album takes its main artist's genres; the others count only when nothing is known about the main one. Broad genres include their styles ("Folk" covers "indie folk").
- A playlist matches when at least a quarter of its songs do. Its songs are read from Spotify the first time playlists are filtered, then kept until the playlist changes. Playlists whose songs Spotify doesn't share are left out, and the sheet says so.

**Covers for Artists, Songs, Playlists and Genres.** Same carousel as Albums (§2.2), opened from the covers button in each list and remembered per list on phone. Artists without a photo show one of their library covers. Tapping a song plays it from there on; the others turn over to show songs. Genres are plain tiles with the name; Shuffle plays that genre from the library, or from Spotify if the library has none.


The Personal tier has no artist genres, so genres cannot group the library. Instead, Genres is a list of genres the user keeps. Each genre browses the whole catalogue with the search filter `genre:"name"`.

**Genres list.** A card of text rows with no counts and a chevron. The top bar has "Edit" on the right as a text button in accent-text.

- **Seed list (20):** Ambient, Blues, Classical, Country, Dance, Electronic, Folk, Funk, Hip hop, Indie, Jazz, Latin, Metal, Pop, Punk, R&B, Reggae, Rock, Singer-songwriter, Soul.
- **Edit mode:** each row gets a remove-circle (ink-2) on the left and a drag handle on the right. The last row is "+ Add genre", which opens a text field with placeholder "Genre name, e.g. shoegaze". "Done" replaces "Edit". Keyboard reorder: with the row focused, Alt+↑ / Alt+↓. Removing a genre happens at once and shows the toast "Removed Folk" with **Undo** (D-13), restoring it to its old position. **Focus (R2-3):** after a removal, focus moves to the next row. If there is no next row, it goes to the previous row, and if the list is now empty, to "+ Add genre". Focus never falls back to the page.
- Store the list locally.
- **Empty list:** "No genres" / "Add a genre to browse it across Spotify." with the button "Add genre".

**Genre page**, for example "Folk":

- **Scope note** at the top: search icon plus 14px ink-2 text "Folk from all of Spotify, not just your library. Add what you like."
- **Section "Artists":** 30 per page (3 requests of 10) in a card. Rows have art, name and the subtitle "Artist", or "In your library" if followed. Each row has an Add toggle, and tapping the row opens the artist page.
- "Show more artists" sits below the card as a text button in accent-text, centred, 44px tall.
- **Section "Songs":** the same, with the subtitle "Artist". Tapping plays the song. Rows have an Add toggle, and "Show more songs" sits below.
- Albums cannot be filtered by genre, so this page has no Albums section.
- **Errors (B-4):** a 403, quota or 5xx response replaces the **whole page body** (below the scope note) with one state block. Never show one per section, never leave empty cards under the headings, and don't also show a toast for the same error.
- **No results:** "Nothing found for Folk" / "Spotify has no artists or songs tagged with this genre. Try a broader name." Do not count this as an error.

### 2.7 Search

- **Field:** the search field sits under the top bar: 44px, on the surface colour, with a search icon on the left and a clear button on the right. It is autofocused, and searching starts 300ms after the user stops typing (debounce).
- **Tabs:** All · Artists · Albums · Songs · Playlists, as text tabs. The active tab is ink with a 2px ink underline; the others are ink-2.
- **All tab:** a section for each type, each showing at most 3 rows, with "Show all" on the right of the section header, which switches to that tab.
- **Type tabs:** **30 results per page**, fetched as 3 requests of 10 (the API's maximum per request) and shown together. A "Show more" text button sits below the card and fetches the next 30. While loading, 3 skeleton rows sit under the existing results. Never use infinite scroll.
- **Artist results** open the artist page (§2.3), which works for any artist.
- **Rows:** art (none for songs), title and subtitle, and on the right an **Add toggle**: add-circle in ink-2 that becomes in-library in accent-text. **Playlist results have no Add toggle (D-6)**: they open the playlist, with a chevron.
  - One tap adds: the result is saved or followed, and the toast "Added to your library" appears with "Undo". Removing shows "Removed from your library" with "Undo".
  - Tapping the row opens the item. Tapping a song row plays it.
- **Before typing:** "Search all of Spotify" / "Find artists, albums, songs and playlists. Add anything to your library in one tap." Recent searches are stored locally (up to 8) as text rows with a clear-all text button.
- **No results:** "Nothing found for “harbour”" / "Check the spelling, or try fewer words."

### 2.8 Now Playing

**Phone: full screen.** It slides up from the bar and is closed by the chevron-down button or a swipe down.

**Focus (R2-2):** opening Now Playing by any route (Shift+N, Enter, or a tap on the bar or the Home row) moves focus to the play/pause button, on phone and desktop. Its region has a visually hidden heading "Now Playing" that screen readers announce first. On close, focus returns to the element that opened it. On desktop, the same happens in the pane.

1. **Top bar:**
   - left: chevron-down button;
   - centre: two lines, caps "PLAYING FROM ALBUM" (or PLAYLIST, ARTIST, LIBRARY, SEARCH) at 11/14 ink-2, then the context name at 14/500;
   - right: queue button (opens Up next).
2. **Art:** full width, square, unaltered. Size it `min(100vw − 32px, 100dvh − 420px)` and centre it horizontally on short screens. At a 320 × 568 viewport this gives about 148px, which is fine.
3. **Title block:**
   - title in Newsreader 26/30 on one line, with an ellipsis if too long;
   - **title is a button** → Song page (§2.4.1), with no visual change except the hover and focus underline;
   - artist in Newsreader italic 18/24, **each name a visible link** (§9.20) to the artist page;
   - "Album name" as an accent-text **underlined** link to the album page, then " · 1979" in ink-2;
   - an in-library toggle at the top right of the block.
4. **Scrubber** (§9.9) with elapsed time on the left and remaining time on the right (13px ink-2, tabular).
5. **Transport:** shuffle 44 · previous 56 · play/pause 72 (solid ink circle) · next 56 · repeat 44.
   - Shuffle and repeat are ink-2 when off. When on they turn accent-text with a 4px dot below.
   - Repeat cycles off → context → track, and the track state uses the repeat-one icon.
6. **Volume:** volume-low icon, slider, volume-high icon. If the active device reports that volume can't be controlled, hide the row.
7. **Footer row**, pinned to the bottom: on the left, the full output pill (§9.8). On the right, the Spotify logo slot followed by "Open in Spotify".
   - **Below 360px wide (D-7),** the footer stacks: the pill on the first line, left-aligned with a full name up to 200px, then the attribution on a second line.
   - **At 200% zoom (D-7),** the top-bar centre column is `min-width: 0` and both lines ellipsize. When the caps line can't fit beside the 44px buttons (centre column narrower than 120px, or root font-size ≥ 150%), hide "PLAYING FROM …" and keep only the context name. Text never overlaps the buttons.

**Desktop:** Now Playing shows in the right pane: art 360, the same text stack, and transport in the bar.

**Up next:** a list headed "Now playing" (1 row), then "Up next". It is a separate screen on phone and replaces the right pane on desktop. Rows can be tapped to jump to that track. Empty state: "Nothing up next" / "Songs you add to the queue show up here."

### 2.9 Output picker ("Play on")

The picker is a **bottom sheet** on phone and tablet, and a **popover** on desktop: 360 wide, anchored 8px above the output pill, right-aligned with it. Open it from any output pill, or press Shift + O.

- **Find more speakers:** a hint row under the list, always shown: "Speaker missing? Choose it in Spotify, then come back here." with a link that opens Spotify. On return the list refreshes and a waiting play starts on the speaker that was chosen.
- **Header:** "Play on" (17/600) with a refresh icon button on the right. While refreshing, the icon rotates once (600ms; none under reduced motion) and the list shows skeleton device rows.
- **Phone and tablet note** at the top. Show it wherever the Web Playback SDK isn't offered (phones and tablets), and only when no Smartphone or Tablet device appears in the list. Copy (D-12): "Phones and tablets play through the Spotify app. Open it once and this device appears here." followed by the inline link "Open Spotify" (deep link `spotify:`). Never show the note on desktop.
- **Device rows**, 64px: 40px circular tile with the device icon, name (16/500), type line (14 ink-2), and a check on the right for the active device.
  - The active row gets an accent tile with a white icon and the name in accent-text. Under it sits a volume row: slider plus a number 0–100.
  - **Type line copy:** Speaker → "Speaker"; "Google Nest speaker" or "Cast device" when the name or type suggests it; group → "Speaker group"; Computer → "Computer · Spotify app"; Smartphone → "Phone · Spotify app"; TV → "TV"; this SDK player → "Plays here, in Shelf".
  - Tapping a row transfers playback. The row shows a 2px accent progress line at its bottom while waiting, and the sheet stays open.
- **"This browser"** appears on desktop only, once the Web Playback SDK is ready. Name: "This browser". On phones it never appears.
- **Footer hint** (13 ink-2, bluetooth icon, hairline above): "Bluetooth? Connect it in your phone or computer settings, then pick that device here."
- **Empty list:** "No devices found" / "Open Spotify on a phone or computer on this network, or wake your speaker, then refresh." with the button "Refresh".
- **Order:** active device first, then this browser, then the rest alphabetically.

### 2.10 Settings

A menu-style screen of cards:

- **Appearance:** a 3-option segmented control, Match system · Light · Dark.
- **Keyboard (R2-1):** a "Keyboard shortcuts" switch (`role="switch"`, `aria-checked`), **default On**. Its accessible name is "Keyboard shortcuts", and the helper text is linked as its description with `aria-describedby`. For its look, see §9.19. Helper text in 14 ink-2: "Single-key shortcuts like Shift+S and /. Turn off if you use speech input or they get in your way." Store it locally. See §4.2.
- **Library:** the row "Last updated" with the value "2 hours ago", then "Refresh library" as an accent text row, then "Clear cached library" (text row, ink).
- **Account (D-5):** Personal-tier `/me` gives no email or plan, and Shelf doesn't request `user-read-email` or `user-read-private`. The card holds:
  1. A row with a 40px circular avatar: the first profile image if present, unaltered with `object-fit: cover` (profile photos are not cover art). Otherwise the first letter of the name in ink-2 on `--tile`. Then `display_name` (17/500), falling back to "Spotify account", and the subtitle "Signed in to Spotify".
  2. A wrapping 14/20 ink-2 note: "Playback control needs Spotify Premium on this account. Browsing works without it."
  3. "Sign out", an ink row with the sign-out icon on the right. It asks first, in a small sheet: "Sign out of Shelf?" / "Your cached library and settings on this device are cleared." / [Sign out] [Cancel].
- **Spotify app:** the Client ID, masked as "•••• 3f9a" with a "Change" button, and the Redirect URI with a Copy button. Below them, "Open developer dashboard ↗" and the line "Up to 5 extra people can use your app. Add them under User Management."
- **About:** "Shelf 1.0", then "Content from Spotify" with the logo slot, then "Open Spotify ↗". Fine print: "Shelf is not made by Spotify. Album art and metadata belong to their owners."

### 2.11 Setup (first run)

- **No top bar.** The wordmark "Shelf" is Newsreader italic 48, with the line "Your music library, and nothing else." in Newsreader italic 20 ink-2.
- **Card:** "Connect your Spotify account" (17/600), then the body "Shelf uses a small Spotify app that you own. It takes about two minutes, once." Then the numbered steps, using Newsreader numerals in ink-2 with a hairline between steps:
  1. Open the **Spotify Developer Dashboard ↗** and choose **Create app**.
  2. Name it anything. Under APIs, tick **Web API** and **Web Playback SDK**.
  3. Add this Redirect URI, exactly: a tile with the URI and a **Copy** button.
     - **The URI is the app's own directory URL (D-3):** `new URL('./', location.href).href`, for example `https://name.github.io/shelf/`, including the trailing slash. Never use `origin + "/callback"`, which breaks when Shelf is served from a sub-path.
     - The URI wraps instead of truncating. Allow breaks after `//` and before each `/`.
     - After Copy, the button reads "Copied" for 2s and a toast says "Redirect URI copied".
     - If the origin is `http://localhost`, show this under the tile in 13 ink-2: "Spotify doesn't accept localhost. Open Shelf at http://127.0.0.1:PORT instead."
     - If the origin is plain `http://` and not a loopback address, show: "Spotify needs an https:// address. Open Shelf over https to connect."
  4. Save, then copy the app's **Client ID** into the box below.
- **Input:** "Client ID", 48px tall, with placeholder "32 letters and numbers". It validates 32 hex characters.
  - When invalid on blur, show 13px ink text with an alert icon: "That doesn't look like a Client ID. It's 32 letters and numbers, shown on your app's page."
  - Do not use red. Mark the field with a 2px ink border.
- **Connect Spotify:** a solid full-width button, disabled until the Client ID is valid.
- **Fine print:** "Sharing with your household? Add their Spotify emails on the app's **User Management** page (up to 5 people). The account that owns the app needs Premium."
- **Below the card,** centred: Spotify logo slot and "Content from Spotify".

---

## 3. Responsive layout

| | Phone 0–599 | Tablet 600–1023 | Desktop ≥1024 | Wide ≥1440 |
|---|---|---|---|---|
| Columns | 1 | 1, centred, max 640 | 2: menu column 380 + liner pane | menu 400, liner max 760 |
| Gutter | 16 | 24 | 16 in menu, 48 in pane | same |
| Now-playing | compact bar 64 + safe area | compact bar, full width | persistent bar 80, three zones | same |
| Now Playing | full-screen sheet | full-screen sheet | right pane | right pane |
| Output picker | bottom sheet | bottom sheet (max 480, centred) | popover above pill | same |
| Liner header | stacked: cover, then text | stacked, cover max 400 | cover 240 left, text right, bottom-aligned | cover 280 |
| Liner title | 36/40 | 44/48 | 52/56 | 52/56 |

### Desktop (≥1024)

`grid-template-columns: var(--menu-col) 1fr; grid-template-rows: 1fr var(--np-h-desktop)`

- **Menu column:** the same one-list-at-a-time drill-down as on phone, with the back button and title in a 52px top bar and a Search icon on the right. A 1px `--line` divider separates it from the pane.
- **Liner pane** always shows **the highlighted item** in the menu, like the classic split-screen iPod:
  - album → album page; artist → artist page; playlist → playlist page;
  - song → its album page, with that song shown in the keyboard selection style but without focus;
  - a category (Home rows, Genres list, Settings) → Now Playing.
- **Pane behaviour:**
  - Moving the highlight with arrows or hover does **not** change the pane, to avoid flicker. Selection does: a click, or 150ms of rest after keyboard arrows.
  - → or Tab moves focus into the pane, and ← or Esc returns to the menu.
  - The pane scrolls on its own. Its content is centred at max `--liner-max` with 48px padding.
- **Persistent bar,** `1fr minmax(360px, 560px) 1fr`:
  - left: art 52, title / "Artist · Album", in-library toggle;
  - centre: transport (40px buttons, play 40 solid) above an inline scrubber with times;
  - right: Up next button, volume (icon + 96px slider), full output pill.
- The Spotify Web Playback SDK registers "This browser" on desktop only.

### Tablet

Phone layout centred at max 640 on the ground. Cards keep their width, and the bar stays full width with its content centred at 640.

### Phone

- Respect safe areas: `padding-bottom: env(safe-area-inset-bottom)` in the bar and sheets, and `env(safe-area-inset-top)` on the top bar in standalone mode.
- The compact bar holds art 44, title / artist, the compact pill (name max 84px) and a play/pause button. Tapping anywhere outside the buttons opens Now Playing.
- A 2px progress line runs along the top edge of the bar: ink on `--line`.

---

## 4. Interaction

### 4.1 Selection, hover, press, playing

| State | Look | When |
|---|---|---|
| Default | ink text on surface | always |
| Hover (pointer: fine) | `--hover` fill, radius 8; hides adjacent hairlines | pointer over a row |
| Press | `--press` fill | pointer down (instant, 80ms) |
| **Selected** | `--accent` fill, white title, `--on-accent-2` subtitle and count, white chevron and icons, radius 8 inset 4px inside the card | keyboard cursor; the item shown in the desktop pane; on touch, the row you just came back from (cleared on next touch or scroll) |
| Playing | title in `--playing`, bars icon in `--playing` before the count or chevron (or replacing the track number in liners) | the current track, and the album, playlist or artist row that is the playing context |
| Selected + playing | selected style; bars icon white | |
| Focus-visible | 2px `--focus` outline, offset 2px (buttons, pills, fields); for rows the selected style **is** the focus indicator | keyboard |
| Disabled | 38% opacity | |

There is exactly one selection bar per list. On touch the bar appears on press and stays during the drill animation, which gives the iPod feel. Bars icon animation: the three bars scale on Y between 0.4 and 1 with 900ms period, staggered. It is static when paused or under reduced motion.

### 4.2 Keyboard map (desktop and any hardware keyboard)

**Rule (D-2):** inside a list, plain letters and digits only do type-to-jump, and never change anything. Every single-key action uses **Shift + letter**, so it works the same whether or not a list has focus. Shortcuts do nothing while a text field has focus, except Esc.

**Turning shortcuts off (R2-1, WCAG 2.1.4):** when Settings › Keyboard shortcuts is Off, every character-key shortcut is inactive: all Shift + letter keys, `/` and `?`. These keep working: arrows, Page/Home/End, Enter, Esc, Backspace, Tab, Ctrl/Cmd + arrows, Shift + arrows, Space on a focused control, and type-to-jump inside a focused list. With shortcuts off, Space only activates the focused control; it no longer toggles playback globally.

| Key | Action |
|---|---|
| ↑ / ↓ | Move selection in the focused list (no wrapping; holding the key repeats) |
| Page Up / Page Down, Home / End | Jump a screen, or to the first or last item |
| Enter / → | Open the selected item (drill in). On a song or track row: play it |
| Backspace / Esc / ← | Back one level (Esc closes a sheet, popover or Now Playing first) |
| Space | Play / pause, when focus is not in a text field. Never type-to-jump |
| Ctrl/Cmd + → / ← | Next / previous track |
| Ctrl/Cmd + ↑ / ↓ | Volume up / down 5 |
| Shift + → / ← | Seek ±10 s |
| / | Open Search and focus the field |
| Letters / digits | Type-to-jump in the focused list: jumps to the first item starting with the typed string; the buffer resets after 700ms. Outside a list they do nothing |
| Shift + O | Open the output picker |
| Shift + N | Open Now Playing |
| Shift + Q | Open Up next |
| Shift + S | Toggle shuffle |
| Shift + R | Cycle repeat |
| Shift + L | Add or remove the selected item from the library. With no list focused, it applies to the current track. The Undo toast always follows |
| Shift + A | Albums sort menu (on Albums) |
| Tab | Move between regions: menu → pane → bar |
| ? (Shift + /) | Shortcut overlay (sheet listing this table) |

**v1.4:** there are no new single-key shortcuts. The ⋯ menu for the selected row, which includes **Song details**, opens with the Menu key or Shift+F10. On the song page and Now Playing, Tab reaches each artist and album link in reading order, and Enter follows it.

Lists without inline controls use `role="listbox"` with roving `aria-activedescendant` (see §7), so arrows work without a Tab stop per row.

### 4.3 Pointer, wheel and touch

- **Scroll wheel and trackpad:** scroll lists normally. The selection does not follow scrolling.
- **Swipe from the left edge** (first 24px, more than 60px horizontally) goes back, with the outgoing list following the finger. Do not attach this on iOS standalone, where the OS gesture already does it.
- **Swipe down** on Now Playing or a sheet dismisses it, when the gesture travels more than 25% of the height or flicks faster than 0.5 px/ms.
- **Pull-to-refresh** on library lists (Artists, Albums, Songs, Playlists, Home) refreshes the cached library. It shows a 2px accent line growing at the top of the list, and no spinner.
- **Long-press** (500ms) or right-click opens the ⋯ menu for a row.

### 4.4 A–Z fast index

- **Hit area:** the visible strip is 28px wide (11px/600 letters on a 16px pitch, accent-text). The hit area extends to 44px wide.
- **Letters:** A–Z then #. Letters with no items are `--ink-3` and still accept input; they jump to the next letter that has items. If the strip is taller than the space available, show every other letter with a "•" between them.
- **Pointer down and drag:** the list jumps to that letter's section header, which is made sticky at the top. A 72px bubble (ink background, Newsreader 40 letter in `--on-ink`, radius 12) follows the finger 52px to the left of the strip. Each time the letter changes, call `navigator.vibrate(4)` where supported. The bubble fades out 300ms after release.
- **Keyboard:** the index is `aria-hidden`; type-ahead covers it.

---

## 5. Motion

All motion is short and directional. Under `prefers-reduced-motion: reduce` every duration becomes 0, which `tokens.css` already sets. Use the tokens and never hard-code durations.

| Movement | Spec |
|---|---|
| Drill in | Incoming list: `translateX(var(--drill-distance)) → 0`, opacity 0 → 1, `--dur-drill` (180ms) `--ease-out`. Outgoing list: opacity 1 → 0 and `translateX(-8px)`, `--dur-quick` (140ms) |
| Back | Mirror of drill-in |
| Desktop pane swap | Crossfade, 140ms |
| Sheet / popover open | Sheet `translateY(100%) → 0`, popover `translateY(8px)` + opacity, `--dur-sheet` (240ms) `--ease-out`; scrim opacity 0 → 1 |
| Sheet / popover close | 180ms `--ease-in` |
| Now Playing (phone) | Slides up from the bar, 240ms |
| Toast | Opacity and `translateY(8px)`, 140ms. Stays 4s, or 6s with an action |
| Selection bar | No animation: it snaps, like the iPod |
| Skeleton | Opacity pulse 0.6 ↔ 1, 1.6s, ease-in-out. Static under reduced motion |

---

## 6. Colour and contrast (WCAG 2.2 AA)

Every text colour is checked against **both** the ground and the surfaces it can sit on. Ratios are listed as *ground / surface* (dark: *ground / surface / surface-2*). Opaque fills (accent, tint, ink, toast) give the same ratio wherever they sit.

### 6.1 Light theme

| Text / element | On ground #F1EEE8 / surface #FFFFFF | Use |
|---|---|---|
| ink #17150F | 15.76 / 18.25 | titles, body |
| ink-2 #5F5950 | 5.98 / 6.93 | meta, subtitles, counts, section headers |
| ink-2 on hover tint (ground / surface) | 5.11 / 6.41 | hovered rows |
| accent-text #1F5FD1 | 5.02 / 5.81 | links, add toggles, Show more |
| playing #A3402B | 5.45 / 6.31 | current track |
| white on accent #1F5FD1 | 5.81 | selection bar title |
| on-accent-2 (white 86%) on accent | 4.75 | selection bar subtitle |
| **accent-text on accent-tint #E6EBF5 (opaque)** | **4.86** | remote output pill, everywhere |
| on-ink #F1EEE8 on ink | 15.76 | solid buttons, banner, A–Z bubble |
| toast-fg on toast #17150F / action #9DBBF5 | 15.76 / 9.44 | toast text / "Undo" |
| ink / ink-2 on tile #F1EEE8 | 15.76 / 5.98 | redirect URI, segmented control |
| *Non-text:* ink-3 #8A847A chevrons, unavailable letters | 3.20 / 3.71 | ≥3 ✓ |
| *Non-text:* focus ring #1F5FD1 | 5.02 / 5.81 | ≥3 ✓ |
| *Non-text:* switch Off: ink-2 #5F5950 track on surface / white thumb on track | 6.93 / 6.93 | ≥3 ✓ |
| *Non-text:* switch On: accent #1F5FD1 track on surface / white thumb on track | 5.81 / 5.81 | ≥3 ✓ |

### 6.2 Dark theme

| Text / element | On ground #12110F / surface #1C1A17 / surface-2 #24221E | Use |
|---|---|---|
| ink #EEEAE2 | 15.73 / 14.47 / 13.23 | |
| ink-2 #A8A196 | 7.37 / 6.78 / 6.20 | |
| ink-2 on hover / press tint | 6.03 / 5.99 | |
| accent-text #7FA6F5 | 7.80 / 7.17 / 6.56 | |
| playing #E2876B | 7.11 / 6.54 / 5.98 | |
| white on accent #2A63CF | 5.55 | |
| on-accent-2 on accent | 4.55 | |
| **accent-text on accent-tint #222D42 (opaque)** | **5.70** | remote output pill |
| on-ink #12110F on ink | 15.73 | solid buttons are light in dark |
| toast-fg on toast #EEEAE2 / action #1F5FD1 | 15.73 / 4.84 | |
| ink / ink-2 on tile #2C2925 | 12.06 / 5.65 | |
| *Non-text:* ink-3 #6F695F | 3.47 / 3.19 / *2.92* | ≥3 on ground and surface. **Don't use ink-3 on surface-2 (sheets);** use ink-2 there |
| *Non-text:* focus #7FA6F5 | 7.80 / 7.17 / 6.56 | |
| *Non-text:* switch Off: ink-2 #A8A196 track on surface / surface #1C1A17 thumb on track | 6.78 / 6.78 | ≥3 ✓ |
| *Non-text:* switch On: accent #2A63CF track on surface / white thumb on track | 3.13 / 5.55 | ≥3 ✓ |

### 6.3 Slider and theme notes

**Sliders:** the unfilled track (`--line-strong`) is decorative. Position is carried by the ink fill and thumb (15:1 against the ground).

**Never** put text in `--ink-3`.

**Theme:** `tokens.css` handles everything. Set `<html data-theme="light|dark">` for a manual choice, and remove the attribute for "Match system". Store the choice locally. Update `<meta name="theme-color">` to `--theme-color` whenever the theme changes. Ship two meta tags with `media="(prefers-color-scheme: …)"`: #F1EEE8 and #12110F.

---

## 7. Accessibility

- **Targets (D-10):**
  - With `(pointer: coarse)`, or any touch layout (phone, tablet), every target is ≥44 × 44. Visuals can be smaller (pill 32, chevron 20) while the hit box is 44.
  - With `(pointer: fine)` on desktop, the bar's transport buttons may be 40 × 40. AA requires only 24, and the rest of the controls stay at 44.
  - Every slider, including the desktop inline scrubber, has a hit area **at least 32px tall** on desktop and 44px on touch. The 4px track is drawn centred inside it.
- **Rows with an inline control (B-1):** Search results, the Genre page, Popular songs and All releases have Add toggles. Don't nest the button inside a `role="option"`. Use `role="list"` with `listitem`s, each holding two real controls: the row body as a link/button ("Harbour Lights, album by Ida Brennan") and the toggle button. **Toggle naming (R2-6):** the button has a constant accessible name, "Add Harbour Lights to library", and its state is carried only by `aria-pressed` (false = not in the library, true = in the library). The visible icon changes (add-circle → in-library), but the name never does.
  - Use a roving tabindex: ↑/↓ moves between row bodies, → or Tab moves to that row's toggle, and ← returns.
  - The visual selection bar is the same.
- **Menu row labels:** the accessible name must start with the visible text, for example "Artists 160" rather than "Artists, 160", so speech input matches.
- **Lists:**
  - Use `role="listbox"` + `aria-label` (for example "Albums") on the scroll container's card group and `role="option"` on rows. Set `aria-selected="true"` on the selected row and use `aria-activedescendant` on the focused listbox.
  - Use `aria-setsize` and `aria-posinset` for virtualised lists.
  - Section headers are `role="presentation"` headings outside the options, and the option's `aria-label` includes the letter only implicitly. Make headers `<h2>` for screen-reader heading navigation.
- **Track lists:** `role="listbox"`. The option label is "3, The Long Way Round, 3 minutes 55, now playing".
- **Live region:** a visually hidden `aria-live="polite"` element announces track changes: "Now playing: The Long Way Round by Ida Brennan". Debounce by 1s and do not announce while the user is seeking. Toasts use `role="status"`, and errors that block the screen use `role="alert"`.
- **Icon buttons** always have an `aria-label`:

  | Control | Label |
  |---|---|
  | Back | "Back to Albums" |
  | Settings | "Settings" |
  | Play/pause | "Play" / "Pause" |
  | Previous / Next | "Previous" / "Next" |
  | Shuffle (toggle, `aria-pressed`) | "Shuffle" |
  | Repeat | "Repeat: off" / "Repeat: all" / "Repeat: one" |
  | Queue | "Up next" |
  | Library toggle (`aria-pressed`, constant name, R2-6) | "Add <name> to library" (state via `aria-pressed`) |
  | Output pill | "Output: Kitchen. Change" |
  | Refresh devices | "Refresh devices" |
  | Close sheet | "Close" |

- **Sliders:** native `<input type="range">` styled to the design, with `aria-valuetext` "1:24 of 3:55" for the scrubber and "Volume 60" for volume.
- **Sheets (phone and tablet)** are modal: `role="dialog"`, `aria-modal="true"`, labelled by their heading. Focus moves to the heading on open, is trapped inside, and returns to the opener on close. Esc closes.
- **The desktop popover (D-11)** is non-modal: `role="dialog"` without `aria-modal`, no scrim, no focus trap.
  - Focus moves to its heading on open.
  - It closes on Esc, on an outside click, **or when focus leaves it** (`focusout` to an element outside). This includes Tab past the last device and Shift+Tab before the heading (R2-4). On Esc it returns focus to the pill; when focus leaves, focus stays where the user moved it.
  - Global shortcuts (Space, Ctrl+arrows) keep working while it is open, unless focus is inside it.
- **Focus:** `:focus-visible` gives a 2px `--focus` outline with 2px offset. Never remove outlines without this replacement.
- **Skip link:** "Skip to now playing", visible on focus, at `--z-skip`.
- **Reduced motion and transparency:** honoured. The interface has no transparency effects anyway.
- **Back button (B-6, restated v1.4.1):** on phone the back label never meets the title. Its accessible name is always the full destination, "Back to Ida Brennan", even when the visible label is cut. The label is capped at `(bar width − title width) / 2 − 8px` and ellipsizes. If it would be shorter than 48px, show the chevron alone with `aria-label` "Back to …". The back label and title never touch.
- **Text** resizes to 200% without loss. Rows grow in height (`min-height`, not `height`), and titles ellipsize to one line but the full name goes in `title` and `aria-label`.

---

## 8. Typography

| Role | Font | Size / LH | Weight | Notes |
|---|---|---|---|---|
| Liner title | Newsreader | 36/40 phone, 44/48 tablet, 52/56 desktop | 400 | tracking −0.012em, wraps up to 3 lines |
| Now Playing title | Newsreader | 26/30 | 400 | 1 line |
| Artist line | Newsreader italic | 20/26 (18/24 in Now Playing) | 400 | |
| Wordmark | Newsreader italic | 24/28 (48/52 on setup) | 400 | |
| Setup step numerals | Newsreader | 20/20 | 400 | ink-2 |
| Top bar title | Inter | 17/22 | 600 | centred |
| Row title | Inter | 17/22 | 500 | |
| Track title, body | Inter | 16/22 | 400 | |
| Subtitle, meta | Inter | 14/20 | 400 | ink-2 |
| Pill, credits, times | Inter | 13/18 | 500 pill, 400 others | |
| Section header | Inter | 12/16 | 600 | UPPERCASE, +0.06em, ink-2 |
| A–Z letters | Inter | 11/16 | 600 | |

Use `font-variant-numeric: tabular-nums` for counts, durations, times and track numbers. Load only the five font files listed in `tokens.css`.

---

## 9. Components

Every measurement uses a token from `tokens.css`. The CSS in `reference.html` (`<style>`) is a working implementation of each component; lift it.

### 9.1 List row (`.row`)

- **Box:** `min-height 60`, padding `0 8 0 12`, gap 12, radius 8, inside a card with 4px padding.
- **Contents:** [art 44, r4] · text (title 17/500, subtitle 14 ink-2; both one line, ellipsis) · [bars 16] · [count 16 ink-2 tabular] · [add toggle 44] · [chevron 20, ink-3].
- **Hairline** between rows: 1px `--line`, from left 12 to right 12, or from left 68 for art rows so it aligns with the text. It is hidden next to hovered or selected rows.
- **States:** see §4.1.

### 9.2 Section header (`.sect`)

- 12/16, 600, uppercase, +0.06em, ink-2, padding `20 16 8`, so the left edge lines up with the row content.
- An optional right action ("Show all") is 14/500 accent-text.
- In A–Z lists it is sticky, with `--ground` behind it.

### 9.3 A–Z index (`.az`)

See §4.4. It sits at the right edge, vertically centred between the top bar and the now-playing bar. When the index is present, the list gets `padding-right: 36px`.

### 9.4 Card (`.card`)

`--surface`, radius 12, `--shadow-card`, padding 4. Cards are spaced 16 apart. Liner pages do **not** use cards for their track lists; the artist page uses cards for its album rows.

### 9.5 Buttons

| Variant | Spec |
|---|---|
| Solid (`.btn.solid`) | 44 high, padding 0 20, pill radius, `--ink` fill, `--on-ink` text 16/500, optional 20px leading icon. Primary action per screen: Play, Connect Spotify, Reconnect |
| Outline | Same, transparent, 1px `--line-strong` inset border, ink text |
| Text | Accent-text 16/500 (14/500 for "Show more"), padding 0 12, 44 high |
| Small (`.sm`) | 36 visual within a 44 hit area, 14/500, used for Copy |
| Icon button | 44 circle, 24 icon, ink (ink-2 for secondary). No visible background, except hover and press tints |
| Library toggle | Icon button. Off: add-circle in ink-2. On: in-library in accent-text, `aria-pressed="true"`. The accessible name stays "Add <name> to library" in both states |
| Play (Now Playing) | 72 circle, ink fill, 32px play or pause icon in on-ink. 40 in the desktop bar |

### 9.6 Phone now-playing bar (`.npbar`)

- **Box:** 64 + safe area, `--surface`, `--shadow-bar`, with a 2px progress line along the top.
- **Contents:** art 44, title 16/500 over artist 14 ink-2, compact output pill, play/pause icon button.
- **Idle:** "Nothing playing" in ink-2, with the pill showing "Choose output". The bar is always present after sign-in, so the output picker is always one tap away.

### 9.7 Desktop bar (`.dbar`)

See §3. Height 80, `--surface`.

### 9.8 Output pill (`.pill`)

- **Visual:** 32 high, pill radius, 1px `--line-strong` border, 16px device icon, then the name in 13/500.
- **Hit area:** 44 high.
- **Sizes:** the full pill truncates the name at 160px; the compact pill at 84px.
- **Icon-only below 360px (D-7):** in the phone compact bar the pill becomes a 32 × 32 circle with just the device icon, in a 44 hit area. It keeps its state fill (remote = `--accent-tint` with an accent-text icon) and its `aria-label` "Output: Kitchen. Change". This keeps the track title readable at 320px.

| State | Look |
|---|---|
| This browser | Outline, ink, browser icon, "This browser" |
| Remote device active | `--accent-tint` fill, no border, accent-text, device-type icon, device name |
| No active device | Outline, ink, speaker icon, "Choose output" |
| Transferring | Name replaced by "Switching…" |

### 9.9 Sliders: scrubber and volume

- **Track:** 4px, radius 2, `--line-strong`. **Fill:** ink. **Thumb:** 14 circle, ink (12 in the desktop bar). The hit area is 44 high.
- While dragging, the thumb grows to 18 and the times update live. The seek is sent on release.
- Volume changes are sent at most every 200ms while dragging, and once more on release.

### 9.10 Device row (`.dev`)

See §2.9. Hairlines start at 60 so they align with the text.

### 9.11 Sheet and popover

- **Sheet:** `--surface-2`, top radius 16, padding `8 16 (16 + safe area)`, a 36 × 4 grabber in `--line-strong`, max height 85dvh, scrolls inside. Scrim `--scrim`; tapping the scrim closes the sheet.
- **Popover:** 360 wide, radius 12, `--shadow-pop`, no scrim. It is non-modal; see §7 for how it closes.
- **Long-press guard (B-10):** ignore clicks on a newly opened scrim for 300ms after the sheet opens, so lifting the finger after a long-press doesn't close the ⋯ sheet straight away.

### 9.12 Attribution row (`.attrib`)

- Hairline above, padding-top 16, gap 16. Contents: Spotify logo, then "Open in Spotify ↗" (13/500 ink, 14px external icon in ink-2, 44 hit height). The link opens `external_urls.spotify` in a new tab.
- **Logo:** use the official Spotify logo asset with icon and wordmark, in the green version, at 24px height (≥70px wide). Never recolour, crop, stretch or add effects. Keep clear space of at least half the icon height.
- **Placement:**
  - liner page footer (album, playlist, artist);
  - Now Playing footer, phone (and desktop pane);
  - the setup screen, below the card, with "Content from Spotify";
  - Settings, About.
- **Additional rules:**
  - Artwork is always shown whole at its own aspect ratio, with radius ≤ 4. Never put text, gradients or controls on artwork.
  - Never use "Spotify" in the app name or imitate Spotify's green UI. Shelf's own colours don't include green.

### 9.13 Toast (`.toast`)

- **Box:** inset 16 (max 420 on desktop, bottom-centred over the pane), min height 48, radius 12, `--toast-bg`/`--toast-fg`, 14/20.
- **Placement (D-8):** 12px above the lowest persistent thing at the bottom of the screen:
  - normally the now-playing bar;
  - on full-screen Now Playing and Up next, the safe area plus 12;
  - while a sheet is open, 12 above the sheet's top edge;
  - with the desktop popover open, the normal position (the popover sits to the right).
  - The toast layer `--z-toast` is above sheets.
- **Suppressed:** "Playing on X" is not shown while the output picker is open, because the check mark already says it.
- **Action:** an optional action in 600 `--toast-action`.
- **Behaviour:** one toast at a time; a new one replaces the old.

### 9.14 Banner (`.banner`)

Full width, 36 high, under the top bar, ink fill, on-ink 13/500, 16px icon. Used for Offline only.

### 9.15 Skeletons

- `--skeleton` blocks: art 44 (r4), line 1 at 12 high, line 2 at 10 high, at varied widths (40–70%, 25–40%).
- Show them in real list structure and cards, with no spinners. Section headers get a 10 × 12 block.
- Show skeletons only when the load takes more than 150ms. Before that, show nothing.

### 9.16 Empty and error states (`.empty`)

- Centred block, max width 290 (320 for errors): 28px icon in ink-2, title 17/600, body 14/20 ink-2, then an optional outline button (a solid button when it is the only way forward).
- No illustrations and no exclamation marks.

### 9.17 Input (`.field`)

48 high, radius 12, 1px `--line-strong`, surface fill, 16px text (prevents iOS zoom), placeholder in ink-2. The focus ring is the standard focus outline. The search variant is 44 high, borderless, with `--shadow-card`.

### 9.19 Switch (`.switch`, v1.3)

- **Size:** a 44 × 26 track (radius 13) and a 20px thumb inset 3px. The hit area is the whole row, ≥44 tall.
- **Off:** track `--ink-2`; thumb white in light, `--surface` in dark.
- **On:** track `--accent`; thumb white, moved right.
- Never use `--line-strong` for the track; it fails 1.4.11 (1.69:1).
- Thumb motion is `--dur-quick`. Focus-visible gives the standard focus ring around the track.
- Contrast is in §6.

### 9.20 Text links (v1.4)

These are artist and album references inside the liner, song and Now Playing pages.

- **Artist names** (serif italic): ink text with a 1px underline in `--line-strong`, offset 3px. On hover or focus the text and underline turn `--accent-text`.
- **Album names** (sans): `--accent-text` with a 1px underline in the same colour, offset 3px.
- **Behaviour:**
  - The underline is always visible: colour alone never marks a link.
  - Each name is a separate link, with a hit area padded to ≥44 tall using vertical padding on the inline element (the line-height stays the same).
  - Accessible name is the visible name; the destination is clear from context.
  - On a selected (blue) row, links aren't used; the whole row is the control.

### 9.21 Ranked song row (v1.4)

- **Layout:** like a text row (§9.1), with a 20px right-aligned rank number (14 ink-2, tabular) before the text, a 12 gap, title 17/500, subtitle "Album · year", and an Add toggle. Hairlines start at 44.
- **Playing state** as usual: rust title.
- **Pattern:** these rows use the list-with-toggle pattern from §7, not a listbox.
- **Row name:** "1, Harbour Lights, from Harbour Lights, 1979".

### 9.18 Tabs

44 high text buttons, 14/500, ink-2. The active tab is ink with a 2px ink underline inset 8. A 1px `--line` runs under the whole row. Use `role="tablist"`/`"tab"` with `aria-selected`.

---

## 10. Copy: states and errors

Tone: plain, calm, second person, no exclamation marks, no blame.

| Situation | Title | Body | Action |
|---|---|---|---|
| Artists empty | No artists yet | Artists you follow on Spotify, or add here, show up in this list. | Search Spotify |
| Albums empty | No saved albums | Albums you save show up here. Find one with Search and tap Add. | Search Spotify |
| Songs empty | No liked songs yet | Songs you like on Spotify, or add here, show up in this list. | Search Spotify |
| Playlists empty | No playlists yet | Playlists you make or follow on Spotify show up here. | Search Spotify |
| Genres list empty | No genres | Add a genre to browse it across Spotify. | Add genre |
| Genre no results | Nothing found for Folk | Spotify has no artists or songs tagged with this genre. Try a broader name. | Edit genres |
| Search start | Search all of Spotify | Find artists, albums, songs and playlists. Add anything to your library in one tap. | |
| Popular: none found | (section hidden on the artist page) · on the Popular list: Nothing to rank yet | Spotify search didn’t return songs credited to this artist. Try All releases. | All releases |
| Discography empty tab | No singles or EPs | Spotify lists none for this artist. | |
| Song unavailable | This song isn’t available | Spotify can’t play it in your country, or it was removed. | Go to album |
| Search none | Nothing found for “x” | Check the spelling, or try fewer words. | |
| Nothing playing | Nothing playing | Pick something from your library. | Browse library |
| Queue empty | Nothing up next | Songs you add to the queue show up here. | |
| No devices | No devices found | Open Spotify on a phone or computer on this network, or wake your speaker, then refresh. | Refresh |
| No active device (play attempted, 404) | Choose where to play | Nothing is playing right now, so Shelf needs a device. | (opens picker) |
| Playback needs Premium (403 on player) | Playback needs Premium | Controlling playback requires Spotify Premium on the account you signed in with. Browsing still works. | |
| 403 (other) | Spotify turned this request away | This usually means one of these: • Your Spotify account isn’t on this app’s User Management list. • The account that owns the app doesn’t have Premium. • Shelf is missing a permission. Reconnecting fixes this. | Reconnect · Open dashboard ↗ |
| 429 temporary | toast: Spotify is busy. Trying again in N seconds. | (retry after Retry-After, at most 3 times; then:) Spotify is still busy. Try again in a minute. | Try again |
| 429 QUOTA_EXCEEDED | Spotify’s request limit is reached | This app has used its share of requests for now. Your saved library still works. Try again later; Shelf won’t retry on its own. | Back to library |
| Offline | banner: Offline. Your saved library is still here. | Playback controls are disabled (38%). Lists come from the cache. | |
| Session expired (refresh failed) | Your Spotify session ended | Reconnect to carry on. Your library and settings are still here. | Reconnect Spotify |
| Editorial playlist items (403 or 404 on Get Playlist Items) | Spotify doesn’t list these songs | This playlist is made by Spotify, which doesn’t share its track list with apps like Shelf. You can still play it. | Play · Open in Spotify ↗ |
| Server error 5xx | Spotify didn’t respond | Something went wrong on Spotify’s side (error 502). Try again in a moment. | Try again |
| 401 once | (silent token refresh; no UI) | | |
| Redirect mismatch at sign-in | Spotify didn’t accept the Redirect URI | Add this address under Redirect URIs in your app’s settings, exactly as shown, then try again. [URI + Copy] | Try again |
| Invalid Client ID at sign-in | Spotify doesn’t recognise this Client ID | Check it on your app’s page in the developer dashboard and paste it again. | Change Client ID |
| Toasts | Added to your library · Removed from your library · Added to queue · Redirect URI copied · Library updated · Playing on Kitchen · Removed Folk | | Undo (add/remove and genre removal) |

Error codes appear only as small ink-2 text under the actions, for example "Error 403". Never use red.

---

## 11. Icons

- **Construction:** 24 × 24 viewBox, `fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`.
- **Filled icons:** those marked **filled** use `fill="currentColor" stroke="none"`.
- **Sizes:** 24 default, 20 in buttons, 16 in the pill and bars indicator, 32 for transport on Now Playing.
- **Source:** all icons are in `icons.svg` as symbols with the same ids (`<svg class="i"><use href="icons.svg#play"/></svg>`), or inline them.

| id | type | SVG content (inside the 24×24 svg) |
|---|---|---|
| `chevron-right` | stroke | `<path d="M9 6l6 6-6 6"/>` |
| `chevron-left` | stroke | `<path d="M15 6l-6 6 6 6"/>` |
| `chevron-down` | stroke | `<path d="M6 9l6 6 6-6"/>` |
| `close` | stroke | `<path d="M6 6l12 12M18 6L6 18"/>` |
| `search` | stroke | `<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>` |
| `settings` | stroke | `<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.5"/><circle cx="8" cy="16" r="2.5"/>` |
| `plus` | stroke | `<path d="M12 5v14M5 12h14"/>` |
| `check` | stroke | `<path d="M5 12.5l4.5 4.5L19 7"/>` |
| `add-circle` | stroke | `<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>` |
| `in-library` | stroke | `<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.8 2.8L16.2 9.5"/>` |
| `more` | stroke | `<circle cx="5.5" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.6" fill="currentColor" stroke="none"/>` |
| `play` | **filled** | `<path d="M8 5.6v12.8a.6.6 0 0 0 .92.5l10.1-6.4a.6.6 0 0 0 0-1L8.92 5.1A.6.6 0 0 0 8 5.6z"/>` |
| `pause` | **filled** | `<rect x="6.5" y="5" width="4" height="14" rx="1"/><rect x="13.5" y="5" width="4" height="14" rx="1"/>` |
| `skip-next` | **filled** | `<path d="M5 6.6v10.8a.6.6 0 0 0 .93.5l8.3-5.4a.6.6 0 0 0 0-1L5.93 6.1A.6.6 0 0 0 5 6.6z"/><rect x="16.5" y="6" width="2.5" height="12" rx="1"/>` |
| `skip-prev` | **filled** | `<path d="M19 6.6v10.8a.6.6 0 0 1-.93.5l-8.3-5.4a.6.6 0 0 1 0-1l8.3-5.4a.6.6 0 0 1 .93.5z"/><rect x="5" y="6" width="2.5" height="12" rx="1"/>` |
| `shuffle` | stroke | `<path d="M3 7h2.5c4.5 0 6.5 10 11 10H20"/><path d="M3 17h2.5c1.6 0 2.9-1.3 4-3"/><path d="M14 10c1-1.7 2.2-3 3.9-3H20"/><path d="M17.5 4.5L20 7l-2.5 2.5M17.5 14.5L20 17l-2.5 2.5"/>` |
| `repeat` | stroke | `<path d="M4 11.5V10a3 3 0 0 1 3-3h12"/><path d="M16.5 4.5L19 7l-2.5 2.5"/><path d="M20 12.5V14a3 3 0 0 1-3 3H5"/><path d="M7.5 19.5L5 17l2.5-2.5"/>` |
| `repeat-one` | stroke | `<path d="M4 11.5V10a3 3 0 0 1 3-3h12"/><path d="M16.5 4.5L19 7l-2.5 2.5"/><path d="M20 12.5V14a3 3 0 0 1-3 3H5"/><path d="M7.5 19.5L5 17l2.5-2.5"/><path d="M11 10.6l1.5-.9v4.6" stroke-width="1.75"/>` |
| `volume-low` | stroke | `<path d="M4 9.5h3l4.5-4v13L7 14.5H4z"/><path d="M15 9.5a3.5 3.5 0 0 1 0 5"/>` |
| `volume-high` | stroke | `<path d="M4 9.5h3l4.5-4v13L7 14.5H4z"/><path d="M15 9.5a3.5 3.5 0 0 1 0 5"/><path d="M17.8 6.8a7.5 7.5 0 0 1 0 10.4"/>` |
| `volume-mute` | stroke | `<path d="M4 9.5h3l4.5-4v13L7 14.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>` |
| `queue` | stroke | `<path d="M4 6h13M4 11h13M4 16h6"/><path d="M14 14v6l5-3z"/>` |
| `speaker` | stroke | `<rect x="6" y="3" width="12" height="18" rx="2.5"/><circle cx="12" cy="14.5" r="3"/><circle cx="12" cy="7.5" r="1" fill="currentColor" stroke="none"/>` |
| `speaker-group` | stroke | `<rect x="2.5" y="6" width="8.5" height="14" rx="2"/><rect x="13" y="3.5" width="8.5" height="16.5" rx="2"/><circle cx="6.75" cy="14.5" r="2"/><circle cx="17.25" cy="13.5" r="2.5"/>` |
| `computer` | stroke | `<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19.5h20"/>` |
| `phone` | stroke | `<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M10.5 18.5h3"/>` |
| `tv` | stroke | `<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>` |
| `browser` | stroke | `<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><circle cx="6.5" cy="6.5" r=".6" fill="currentColor" stroke="none"/><circle cx="9" cy="6.5" r=".6" fill="currentColor" stroke="none"/>` |
| `bluetooth` | stroke | `<path d="M7 7.5l10 9-5 4.5V3l5 4.5-10 9"/>` |
| `refresh` | stroke | `<path d="M4.5 10a8 8 0 0 1 14-3.2L20 8.5"/><path d="M20 4v4.5h-4.5"/><path d="M19.5 14a8 8 0 0 1-14 3.2L4 15.5"/><path d="M4 20v-4.5h4.5"/>` |
| `external` | stroke | `<path d="M14 4h6v6M20 4l-8.5 8.5"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>` |
| `copy` | stroke | `<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>` |
| `playing` | **filled** | `<rect x="4.5" y="10" width="3.5" height="9" rx="1"/><rect x="10.25" y="5" width="3.5" height="14" rx="1"/><rect x="16" y="8" width="3.5" height="11" rx="1"/>` |
| `song` | stroke | `<path d="M9 17.5V5.5l11-2v12"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="17.5" cy="15.5" r="2.5"/>` |
| `artist` | stroke | `<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>` |
| `album` | stroke | `<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>` |
| `genre` | stroke | `<path d="M3.5 4.9v6.3a1.5 1.5 0 0 0 .44 1.06l8 8a1.5 1.5 0 0 0 2.12 0l6.3-6.3a1.5 1.5 0 0 0 0-2.12l-8-8A1.5 1.5 0 0 0 11.3 3.4H5a1.5 1.5 0 0 0-1.5 1.5z"/><circle cx="8.5" cy="8.4" r="1.5"/>` |
| `playlist` | stroke | `<path d="M4 6h11M4 11h11M4 16h6"/><path d="M19.5 16V5"/><circle cx="17" cy="16.5" r="2.5"/>` |
| `drag` | stroke | `<path d="M5 9h14M5 15h14"/>` |
| `remove-circle` | stroke | `<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>` |
| `alert` | stroke | `<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5"/><circle cx="12" cy="16.5" r="1" fill="currentColor" stroke="none"/>` |
| `offline` | stroke | `<path d="M3 3l18 18"/><path d="M9 5.6A6 6 0 0 1 17.6 10a4 4 0 0 1 3 6.3M17 19H7a4.5 4.5 0 0 1-1.6-8.7"/>` |
| `sun` | stroke | `<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>` |
| `moon` | stroke | `<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>` |
| `sign-out` | stroke | `<path d="M9.5 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h3.5"/><path d="M15.5 16.5L20 12l-4.5-4.5M20 12H9"/>` |
| `sort` | stroke | `<path d="M4 6h10M4 12h7M4 18h4"/><path d="M18 5v14M14.5 15.5L18 19l3.5-3.5"/>` |
| `clock` | stroke | `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>` |


---

## 12. App icon and PWA

- **Mark:** `icon.svg` shows three record spines standing on a shelf, with a fourth leaning on its neighbour. The spine you're playing is rust (#C9573D). The spines and shelf are cream #F1EEE8 on ink #17150F, full bleed. It is original: it has no circle-and-waves (Spotify) and no note or apple (Apple).
- **Maskable:** all marks are inside the central safe circle (outermost point at r ≈ 184 of 256). One file works for `purpose: "any maskable"`. Export PNGs at 192, 512 and 180 (apple-touch-icon, no transparency).
- **Favicon:** use the SVG directly (`<link rel="icon" href="icon.svg" type="image/svg+xml">`).
- **Manifest (D-4):** all paths are **relative**, so Shelf works from a sub-path such as `/shelf/` on GitHub Pages.
  ```json
  {
    "name": "Shelf", "short_name": "Shelf",
    "description": "Your music library, and nothing else.",
    "display": "standalone", "start_url": "./", "scope": "./",
    "theme_color": "#F1EEE8", "background_color": "#F1EEE8",
    "icons": [
      { "src": "icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
      { "src": "icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
      { "src": "icons/icon-512-maskable.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
    ]
  }
  ```
- **Theme colour meta tags:** `<meta name="theme-color" content="#F1EEE8" media="(prefers-color-scheme: light)">` and `<meta name="theme-color" content="#12110F" media="(prefers-color-scheme: dark)">`. Update them at runtime for a manual theme.
- **iOS:** `apple-mobile-web-app-status-bar-style: default`. The splash shows the ground colour.

---

## 13. Builder checklist

1. One ground for the whole app. Menus sit on white cards; liner pages sit directly on the ground with no cards.
2. Blue means selection, focus and the active device only. Rust means playing only. Never use green or red.
3. Every screen after sign-in has the now-playing bar with the output pill, including when idle ("Choose output").
   - **Exceptions (D-14):** full-screen Now Playing and Up next on phone, which have their own transport and pill; Setup; Session ended. Sheets cover the bar while open.
4. On phones, never offer "This browser". Show the Spotify-app note only when no phone device is listed.
5. Artwork is never cropped, overlaid or rounded beyond 4px. The Spotify logo slot and "Open in Spotify" appear on liner footers, Now Playing, setup and About.
6. Genres browse the whole catalogue (`genre:"…"` search, artists and songs only, 30 per page as 3 × 10, "Show more"), and the copy says so.
7. Search and catalogue lists (Search tabs, Genre, Popular, All releases) page **30 at a time** (3 requests of 10) with "Show more". There is no infinite scroll against the API. "Popular" is search-ranked: never call it top tracks, and never show popularity numbers.
8. Plain letters in lists only do type-to-jump. Action keys are Shift + letter.
9. On QUOTA_EXCEEDED, show the calm state and never retry automatically. On other 429s, wait for Retry-After and retry at most 3 times.
10. The redirect URI (the app's directory URL) is shown in full (wrapping, never truncated) with Copy.
11. Under reduced motion, all durations are 0. Focus rings are always visible for keyboard users.
