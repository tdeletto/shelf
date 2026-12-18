# Web API Changelog - December 2026

> Personal and Business tier introductions, Search additions, playlist-access corrections, and restored Personal endpoints and fields.

## Overview

This page documents the introduction of the Personal and Business tiers, shared Search additions and playlist-access corrections, and endpoints and response fields reintroduced in Personal in December 2026. See the [Updates to Spotify for Developers](https://developer.spotify.com/blog/2026-12-08-updates-to-spotify-for-developers) announcement for the wider platform changes.

## Changes to access tiers

- \[RENAMED] **Development Mode → Personal tier** - Apps previously in Development Mode are now in the Personal tier. Personal is for hobby projects, learning, and personal, non-commercial use. New apps start on Personal. Check **Web API tier** on your app's overview in the [Developer Dashboard](https://developer.spotify.com/dashboard).
- \[RENAMED] **Extended Quota Access → Business tier** - Apps previously using Extended Quota Access are now in the Business tier. Business is for registered businesses building public integrations for their users.

## Changes shared by Personal and Business tiers

The following changes apply to both the [Personal tier](https://developer.spotify.com/personal/documentation/web-api/reference) and the [Business tier](https://developer.spotify.com/business/documentation/web-api/reference).

### Changes to endpoints

- \[CHANGED] **Get Playlist Items** (`GET /playlists/{playlist_id}/items`) - Corrected the previously announced owner-only read restriction. Accessible user-owned playlists can be read without ownership or collaboration, subject to playlist visibility and authorization.
- \[ADDED] **Search for Item: best\_match** (`GET /search`) - Added the optional `best_match` parameter. Set `best_match=true` to include at most one best match across all requested item types alongside the regular results for each type. The default is `false`.

### Changes to fields

#### Search response

- \[ADDED] **best\_match.items** - The array returned when `best_match=true`. It contains at most one item, whose `type` identifies the content type. The regular per-type result objects are still returned.

#### Playlist

- \[CHANGED] **items** - Corrected the [February 2026 changelog's playlist restriction](https://developer.spotify.com/personal/documentation/web-api/references/changes/february-2026.md#playlist). Contents of accessible user-owned playlists are not limited to playlists the current user owns or collaborates on, subject to playlist visibility and authorization.

## Personal tier-specific changes

The following changes apply to the [Personal API reference](https://developer.spotify.com/personal/documentation/web-api/reference).

### Changes to endpoints

The \[REVERTED] entries below identify endpoints previously marked as removed in the [February 2026 changelog](https://developer.spotify.com/personal/documentation/web-api/references/changes/february-2026.md) that are available again in Personal.

- \[REVERTED] **Get Several Albums** (`GET /albums`) - Get Spotify catalog information for multiple albums identified by their Spotify IDs.
- \[REVERTED] **Get Several Artists** (`GET /artists`) - Get Spotify catalog information for several artists based on their Spotify IDs.
- \[REVERTED] **Get Several Audiobooks** (`GET /audiobooks`) - Get Spotify catalog information for several audiobooks identified by their Spotify IDs.
- \[REVERTED] **Get Several Chapters** (`GET /chapters`) - Get Spotify catalog information for several audiobook chapters identified by their Spotify IDs.
- \[REVERTED] **Get Several Episodes** (`GET /episodes`) - Get Spotify catalog information for several episodes based on their Spotify IDs.
- \[REVERTED] **Get Several Shows** (`GET /shows`) - Get Spotify catalog information for several shows based on their Spotify IDs.
- \[REVERTED] **Get Several Tracks** (`GET /tracks`) - Get Spotify catalog information for multiple tracks based on their Spotify IDs.

### Changes to fields

The \[REVERTED] entries below identify fields previously marked as removed in the [February 2026 changelog](https://developer.spotify.com/personal/documentation/web-api/references/changes/february-2026.md) that are available again in Personal.

#### Album

- \[REVERTED] **album\_group** - Describes the relationship between the artist and the album. Returned on albums from [Get Artist's Albums](https://developer.spotify.com/personal/documentation/web-api/reference/get-an-artists-albums), with values `album`, `single`, `compilation`, or `appears_on`.
- \[REVERTED] **available\_markets** - The markets in which the album is available, identified by ISO 3166-1 alpha-2 country codes.
- \[REVERTED] **label** - The label associated with the album. Returned on full album objects, not simplified albums embedded in other responses.

#### Audiobook

- \[REVERTED] **available\_markets** - The markets in which the audiobook can be played, identified by ISO 3166-1 alpha-2 country codes.
- \[REVERTED] **publisher** - The publisher of the audiobook.

#### Chapter

- \[REVERTED] **available\_markets** - The markets in which the chapter can be played, identified by ISO 3166-1 alpha-2 country codes. Returned on chapter objects from the chapter and audiobook endpoints.

#### Show

- \[REVERTED] **available\_markets** - The markets in which the show can be played, identified by ISO 3166-1 alpha-2 country codes.
- \[REVERTED] **publisher** - The publisher of the show.

#### Track

- \[REVERTED] **available\_markets** - The markets in which the track can be played, identified by ISO 3166-1 alpha-2 country codes.

## Business tier-specific changes

### Changes to access tiers

- \[CHANGED] **Business applications** - The requirement for 250,000 monthly active users has been removed. Applicants need a registered business, Know Your Business (KYB) verification, and approval for their integration. Developers with a pending Extended Quota Access application must [reapply for Business access](https://developer.spotify.com/business/apply).

## See Also

- [Business API reference](https://developer.spotify.com/business/documentation/web-api/reference)
- [Access tiers](https://developer.spotify.com/personal/documentation/web-api/concepts/access-tiers.md)
- [Personal API reference](https://developer.spotify.com/personal/documentation/web-api/reference)
- [July 2026 Changelog](https://developer.spotify.com/personal/documentation/web-api/references/changes/july-2026.md)
- [May 2026 Changelog](https://developer.spotify.com/personal/documentation/web-api/references/changes/may-2026.md)
- [March 2026 Changelog](https://developer.spotify.com/personal/documentation/web-api/references/changes/march-2026.md)
- [February 2026 Changelog](https://developer.spotify.com/personal/documentation/web-api/references/changes/february-2026.md)
- [Web API Documentation](https://developer.spotify.com/personal/documentation/web-api.md)

---

This page is the complete Markdown version of <https://developer.spotify.com/personal/documentation/web-api/references/changes/december-2026>. Link to that URL when referring people to it.
