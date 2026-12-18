# Scopes

> Which permissions your app can request from users, and what each scope unlocks.

Scopes provide Spotify users using third-party apps the confidence that only the information they choose to share will be shared, and nothing more.

## Prerequisites

Scopes are needed when implementing some of the authorization grant types. Make sure you have read the [Authorization](https://developer.spotify.com/personal/documentation/web-api/concepts/authorization.md) guide to understand the basics.

## List of Scopes

Scopes come in three groups. Most apps only need Web API scopes.

- [Web API scopes](#web-api-scopes): any app that calls the Web API can request these.
  - Images
    - [ugc-image-upload](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#ugc-image-upload)
  - Spotify Connect
    - [user-read-playback-state](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#user-read-playback-state)
    - [user-modify-playback-state](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#user-modify-playback-state)
    - [user-read-currently-playing](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#user-read-currently-playing)
  - Playlists
    - [playlist-read-private](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#playlist-read-private)
    - [playlist-read-collaborative](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#playlist-read-collaborative)
    - [playlist-modify-private](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#playlist-modify-private)
    - [playlist-modify-public](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#playlist-modify-public)
  - Follow
    - [user-follow-modify](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#user-follow-modify)
    - [user-follow-read](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#user-follow-read)
  - Listening History
    - [user-read-playback-position](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#user-read-playback-position)
    - [user-top-read](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#user-top-read)
    - [user-read-recently-played](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#user-read-recently-played)
  - Library
    - [user-library-modify](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#user-library-modify)
    - [user-library-read](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#user-library-read)
  - Users
    - [user-read-email](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#user-read-email)
    - [user-read-private](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#user-read-private)
- [SDK scopes](#sdk-scopes): for apps that use the iOS, Android or Web Playback SDK.
  - [app-remote-control](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#app-remote-control)
  - [streaming](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#streaming)
- [Open Access partner scopes](#open-access-partner-scopes): only for Spotify Open Access partners.
  - [user-soa-link](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#user-soa-link)
  - [user-soa-unlink](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#user-soa-unlink)
  - [soa-manage-entitlements](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#soa-manage-entitlements)
  - [soa-manage-partner](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#soa-manage-partner)
  - [soa-create-partner](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md#soa-create-partner)

## Web API scopes

Any app that calls the Web API can request these scopes.

### `ugc-image-upload`

| | |
| - | - |
| **Description** | Write access to user-provided images. |
| **Visible to users** | Upload images to Spotify on your behalf. |

**Endpoints that require the `ugc-image-upload` scope**

- [Add Custom Playlist Cover Image](https://developer.spotify.com/personal/documentation/web-api/reference/upload-custom-playlist-cover)

### `user-read-playback-state`

| | |
| - | - |
| **Description** | Read access to a user’s player state. |
| **Visible to users** | Read your currently playing content and Spotify Connect devices information. |

**Endpoints that require the `user-read-playback-state` scope**

- [Get Available Devices](https://developer.spotify.com/personal/documentation/web-api/reference/get-a-users-available-devices)
- [Get Playback State](https://developer.spotify.com/personal/documentation/web-api/reference/get-information-about-the-users-current-playback)
- [Get Currently Playing Track](https://developer.spotify.com/personal/documentation/web-api/reference/get-the-users-currently-playing-track)
- [Get the User's Queue](https://developer.spotify.com/personal/documentation/web-api/reference/get-queue)

### `user-modify-playback-state`

| | |
| - | - |
| **Description** | Write access to a user’s playback state |
| **Visible to users** | Control playback on your Spotify clients and Spotify Connect devices. |

**Endpoints that require the `user-modify-playback-state` scope**

- [Add Item to Playback Queue](https://developer.spotify.com/personal/documentation/web-api/reference/add-to-queue)
- [Pause Playback](https://developer.spotify.com/personal/documentation/web-api/reference/pause-a-users-playback)
- [Seek To Position](https://developer.spotify.com/personal/documentation/web-api/reference/seek-to-position-in-currently-playing-track)
- [Set Repeat Mode](https://developer.spotify.com/personal/documentation/web-api/reference/set-repeat-mode-on-users-playback)
- [Set Playback Volume](https://developer.spotify.com/personal/documentation/web-api/reference/set-volume-for-users-playback)
- [Skip To Next](https://developer.spotify.com/personal/documentation/web-api/reference/skip-users-playback-to-next-track)
- [Skip To Previous](https://developer.spotify.com/personal/documentation/web-api/reference/skip-users-playback-to-previous-track)
- [Start/Resume Playback](https://developer.spotify.com/personal/documentation/web-api/reference/start-a-users-playback)
- [Toggle Playback Shuffle](https://developer.spotify.com/personal/documentation/web-api/reference/toggle-shuffle-for-users-playback)
- [Transfer Playback](https://developer.spotify.com/personal/documentation/web-api/reference/transfer-a-users-playback)

### `user-read-currently-playing`

| | |
| - | - |
| **Description** | Read access to a user’s currently playing content. |
| **Visible to users** | Read your currently playing content. |

**Endpoints that require the `user-read-currently-playing` scope**

- [Get Currently Playing Track](https://developer.spotify.com/personal/documentation/web-api/reference/get-the-users-currently-playing-track)

### `playlist-read-private`

| | |
| - | - |
| **Description** | Read access to user's private playlists. |
| **Visible to users** | Access your private playlists. |

**Endpoints that require the `playlist-read-private` scope**

- [Get Current User's Playlists](https://developer.spotify.com/personal/documentation/web-api/reference/get-a-list-of-current-users-playlists)
- [Get Playlist Items](https://developer.spotify.com/personal/documentation/web-api/reference/get-playlists-items)
- [Check User's Saved Items](https://developer.spotify.com/personal/documentation/web-api/reference/check-library-contains) (playlists)

### `playlist-read-collaborative`

| | |
| - | - |
| **Description** | Include collaborative playlists when requesting a user's playlists. |
| **Visible to users** | Access your collaborative playlists. |

No Web API endpoint requires this scope.

### `playlist-modify-private`

| | |
| - | - |
| **Description** | Write access to a user's private playlists. |
| **Visible to users** | Manage your private playlists. |

**Endpoints that require the `playlist-modify-private` scope**

- [Add Items to Playlist](https://developer.spotify.com/personal/documentation/web-api/reference/add-items-to-playlist)
- [Change Playlist Details](https://developer.spotify.com/personal/documentation/web-api/reference/change-playlist-details)
- [Create Playlist](https://developer.spotify.com/personal/documentation/web-api/reference/create-playlist)
- [Remove Playlist Items](https://developer.spotify.com/personal/documentation/web-api/reference/remove-items-playlist)
- [Update Playlist Items](https://developer.spotify.com/personal/documentation/web-api/reference/reorder-or-replace-playlists-items)
- [Add Custom Playlist Cover Image](https://developer.spotify.com/personal/documentation/web-api/reference/upload-custom-playlist-cover)

### `playlist-modify-public`

| | |
| - | - |
| **Description** | Write access to a user's public playlists. |
| **Visible to users** | Manage your public playlists. |

**Endpoints that require the `playlist-modify-public` scope**

- [Add Items to Playlist](https://developer.spotify.com/personal/documentation/web-api/reference/add-items-to-playlist)
- [Change Playlist Details](https://developer.spotify.com/personal/documentation/web-api/reference/change-playlist-details)
- [Create Playlist](https://developer.spotify.com/personal/documentation/web-api/reference/create-playlist)
- [Remove Playlist Items](https://developer.spotify.com/personal/documentation/web-api/reference/remove-items-playlist)
- [Update Playlist Items](https://developer.spotify.com/personal/documentation/web-api/reference/reorder-or-replace-playlists-items)
- [Add Custom Playlist Cover Image](https://developer.spotify.com/personal/documentation/web-api/reference/upload-custom-playlist-cover)
- [Save Items to Library](https://developer.spotify.com/personal/documentation/web-api/reference/save-library-items) (playlists)
- [Remove Items from Library](https://developer.spotify.com/personal/documentation/web-api/reference/remove-library-items) (playlists)

### `user-follow-modify`

| | |
| - | - |
| **Description** | Write/delete access to the list of artists and other users that the user follows. |
| **Visible to users** | Manage who you are following. |

**Endpoints that require the `user-follow-modify` scope**

- [Save Items to Library](https://developer.spotify.com/personal/documentation/web-api/reference/save-library-items) (artists and users)
- [Remove Items from Library](https://developer.spotify.com/personal/documentation/web-api/reference/remove-library-items) (artists and users)

### `user-follow-read`

| | |
| - | - |
| **Description** | Read access to the list of artists and other users that the user follows. |
| **Visible to users** | Access your followers and who you are following. |

**Endpoints that require the `user-follow-read` scope**

- [Get Followed Artists](https://developer.spotify.com/personal/documentation/web-api/reference/get-followed)
- [Check User's Saved Items](https://developer.spotify.com/personal/documentation/web-api/reference/check-library-contains) (artists and users)

### `user-read-playback-position`

| | |
| - | - |
| **Description** | Read access to a user’s playback position in content. |
| **Visible to users** | Read your position in content you have played. |

**Endpoints that require the `user-read-playback-position` scope**

None.

**Fields this scope adds**

- `resume_point` in episode objects: the user's most recent position in the episode, and whether they've finished it.

### `user-top-read`

| | |
| - | - |
| **Description** | Read access to a user's top artists and tracks. |
| **Visible to users** | Read your top artists and content. |

**Endpoints that require the `user-top-read` scope**

- [Get User's Top Items](https://developer.spotify.com/personal/documentation/web-api/reference/get-users-top-artists-and-tracks)

### `user-read-recently-played`

| | |
| - | - |
| **Description** | Read access to a user’s recently played tracks. |
| **Visible to users** | Access your recently played items. |

**Endpoints that require the `user-read-recently-played` scope**

- [Get Recently Played Tracks](https://developer.spotify.com/personal/documentation/web-api/reference/get-recently-played)

### `user-library-modify`

| | |
| - | - |
| **Description** | Write/delete access to a user's "Your Music" library. |
| **Visible to users** | Manage your saved content. |

**Endpoints that require the `user-library-modify` scope**

- [Save Items to Library](https://developer.spotify.com/personal/documentation/web-api/reference/save-library-items) (tracks, albums, episodes, shows and audiobooks)
- [Remove Items from Library](https://developer.spotify.com/personal/documentation/web-api/reference/remove-library-items) (tracks, albums, episodes, shows and audiobooks)

### `user-library-read`

| | |
| - | - |
| **Description** | Read access to a user's library. |
| **Visible to users** | Access your saved content. |

**Endpoints that require the `user-library-read` scope**

- [Get User's Saved Albums](https://developer.spotify.com/personal/documentation/web-api/reference/get-users-saved-albums)
- [Get User's Saved Audiobooks](https://developer.spotify.com/personal/documentation/web-api/reference/get-users-saved-audiobooks)
- [Get User's Saved Episodes](https://developer.spotify.com/personal/documentation/web-api/reference/get-users-saved-episodes)
- [Get User's Saved Shows](https://developer.spotify.com/personal/documentation/web-api/reference/get-users-saved-shows)
- [Get User's Saved Tracks](https://developer.spotify.com/personal/documentation/web-api/reference/get-users-saved-tracks)
- [Check User's Saved Items](https://developer.spotify.com/personal/documentation/web-api/reference/check-library-contains) (tracks, albums, episodes, shows and audiobooks)

### `user-read-email`

Personal apps never receive this data: their profiles don't include email, country, subscription or explicit-content settings.

### `user-read-private`

Personal apps never receive this data: their profiles don't include email, country, subscription or explicit-content settings.

## SDK scopes

These scopes are for apps that use the [iOS SDK](https://developer.spotify.com/personal/documentation/ios), [Android SDK](https://developer.spotify.com/personal/documentation/android) or [Web Playback SDK](https://developer.spotify.com/personal/documentation/web-playback-sdk). No Web API endpoint requires them.

### `app-remote-control`

| | |
| - | - |
| **Description** | Remote control playback of Spotify. This scope is currently available to the Spotify iOS and Android SDKs. |
| **Visible to users** | Communicate with the Spotify app on your device. |

**Endpoints that require the `app-remote-control` scope**

- [iOS SDK](https://developer.spotify.com/personal/documentation/ios)
- [Android SDK](https://developer.spotify.com/personal/documentation/android)

### `streaming`

| | |
| - | - |
| **Description** | Control playback of a Spotify track. This scope is currently available to the Web Playback SDK. The user must have a Spotify Premium account. |
| **Visible to users** | Play content and control playback on your other devices. |

**Endpoints that require the `streaming` scope**

- [Web Playback SDK](https://developer.spotify.com/personal/documentation/web-playback-sdk)

## Open Access partner scopes

These scopes are only for Spotify Open Access partners. They're used with the [Open Access API](https://developer.spotify.com/business/documentation/open-access), not the Web API.

### `user-soa-link`

| | |
| - | - |
| **Description** | Link a partner user account to a Spotify user account |

**Endpoints that require the `user-soa-link` scope**

- [Register new user](https://developer.spotify.com/business/documentation/open-access/reference/register-user)

### `user-soa-unlink`

| | |
| - | - |
| **Description** | Unlink a partner user account from a Spotify account |

**Endpoints that require the `user-soa-unlink` scope**

- [Unlink user](https://developer.spotify.com/business/documentation/open-access/reference/unlink-user)

### `soa-manage-entitlements`

| | |
| - | - |
| **Description** | Modify entitlements for linked users |

**Endpoints that require the `soa-manage-entitlements` scope**

- [Add user entitlements](https://developer.spotify.com/business/documentation/open-access/reference/add-entitlements)
- [Get user entitlements](https://developer.spotify.com/business/documentation/open-access/reference/get-entitlements)
- [Removes user entitlements](https://developer.spotify.com/business/documentation/open-access/reference/delete-entitlements)
- [Replace user entitlements](https://developer.spotify.com/business/documentation/open-access/reference/replace-entitlements)

### `soa-manage-partner`

| | |
| - | - |
| **Description** | Update partner information |

**Endpoints that require the `soa-manage-partner` scope**

- [Set partner logo](https://developer.spotify.com/business/documentation/open-access/reference/upload-logo)

### `soa-create-partner`

| | |
| - | - |
| **Description** | Create new partners, platform partners only |

**Endpoints that require the `soa-create-partner` scope**

- [Create new partner](https://developer.spotify.com/business/documentation/open-access/reference/create-partner)

---

This page is the complete Markdown version of <https://developer.spotify.com/personal/documentation/web-api/concepts/scopes>. Link to that URL when referring people to it.
