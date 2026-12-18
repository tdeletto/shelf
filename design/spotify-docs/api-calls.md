# API Calls

> How Web API requests and responses work, including HTTP methods, status codes and error handling.

The Spotify Web API is a RESTful API. You make HTTP requests to endpoints under `https://api.spotify.com`. This page covers how requests and responses work, how to handle errors, and the patterns you'll need for a production integration.

### HTTP methods

| Method | Usage |
| - | - |
| GET | Read a resource |
| POST | Create a resource or trigger an action |
| PUT | Replace or update a resource |
| DELETE | Remove a resource |

When a request has a body, use the `Content-Type` specified in the endpoint reference. For example, JSON requests use `application/json`, and [Add Custom Playlist Cover Image](https://developer.spotify.com/personal/documentation/web-api/reference/upload-custom-playlist-cover) uses `image/jpeg`.

### Responses

Many responses contain a JSON body. Some responses have no body, such as `204 No Content` or `304 Not Modified`. Check the status code and `Content-Type` before parsing the response as JSON.

#### Status codes

| Code | Meaning | What to do |
| - | - | - |
| 200 | OK | Request succeeded. Read the response body. |
| 201 | Created | Resource was created successfully. |
| 202 | Accepted | Request accepted but still processing. |
| 204 | No Content | Succeeded, no response body. |
| 304 | Not Modified | Your cached version is still current. See [Conditional requests](#conditional-requests). |
| 400 | Bad Request | Something is wrong with the request — check the [error response](#error-responses) for details. |
| 401 | Unauthorized | Token is missing, expired, or invalid. [Refresh it](https://developer.spotify.com/personal/documentation/web-api/concepts/refresh-tokens.md) and retry. |
| 403 | Forbidden | Valid token, but it lacks the required [scope](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md), or the action isn't allowed. |
| 404 | Not Found | The resource doesn't exist. Verify the ID or URI. |
| 429 | Too Many Requests | You've hit a [rate limit or quota restriction](https://developer.spotify.com/personal/documentation/web-api/concepts/rate-limits-personal.md). See [Retries and backoff](#retries-and-backoff). |
| 500 | Internal Server Error | Something went wrong on our side. Retry with backoff if the request is safe to repeat. |
| 502 | Bad Gateway | Temporary infrastructure issue. Retry with backoff if the request is safe to repeat. |
| 503 | Service Unavailable | Temporarily overloaded. Retry with backoff if the request is safe to repeat. |

#### Response headers

API responses may include the headers below. Check for each header before using it.

| Header | When it may appear | What it tells you |
| - | - | - |
| `Retry-After` | 429 responses | Number of seconds to wait before retrying. |
| `ETag` | GET responses with cacheable data | A version identifier for the resource. Send it back as `If-None-Match` to check for changes. |
| `Cache-Control` | Most GET responses | How long the response can be cached before checking again. |

#### Error responses

The API returns errors in two formats depending on the context.

**Regular error** — returned by most endpoints:

```json
{
  "error": {
    "status": 400,
    "message": "invalid id"
  }
}
```

Some error responses include a `reason` field with a machine-readable code (e.g. `QUOTA_EXCEEDED`).

**Auth error** — returned by the token endpoint, following [RFC 6749](https://tools.ietf.org/html/rfc6749):

```json
{
  "error": "invalid_client",
  "error_description": "Invalid client secret"
}
```

Branch on the structured fields: the HTTP status, `reason` (for example `QUOTA_EXCEEDED`) and the token endpoint's `error` (for example `invalid_grant`). The `message` and `error_description` text can change, so use them for logs, not for decisions.

### Retries and backoff

Some failures are temporary and safe to retry:

- **429 Too Many Requests:** see [Rate Limits](https://developer.spotify.com/personal/documentation/web-api/concepts/rate-limits-personal.md) for how to wait for the `Retry-After` header and cap your retries, and how to tell a quota error from a rate limit.
- **401 Unauthorized:** renew the token and retry once. See [Access Token](https://developer.spotify.com/personal/documentation/web-api/concepts/access-token.md#handling-expired-tokens).
- **5xx errors and network failures:** retry a few times with an increasing delay, but only if running the request twice is harmless. Reading data is safe. Actions like [Skip to Next](https://developer.spotify.com/personal/documentation/web-api/reference/skip-users-playback-to-next-track), [Skip to Previous](https://developer.spotify.com/personal/documentation/web-api/reference/skip-users-playback-to-previous-track) or [Add Items to Playlist](https://developer.spotify.com/personal/documentation/web-api/reference/add-items-to-playlist) can run twice if the first attempt reached Spotify, so don't retry them automatically.

### Conditional requests

For endpoints that return an `ETag` header, you can avoid re-downloading unchanged data by sending the ETag value back on subsequent requests:

```
GET /v1/playlists/{playlist_id}
If-None-Match: "a1b2c3d4"
```

If the resource hasn't changed, the API returns `304 Not Modified` with no body, and you can use your cached version. If it has changed, you get a normal `200` response with the updated data and a new `ETag`. This is useful for playlists and other resources you poll regularly, because it saves bandwidth.

### Pagination

Some endpoints return results one page at a time. Use `limit` to set the maximum number of items per page. On endpoints that support `offset`, use it to skip that many items. Check the endpoint reference for supported parameters and values.

```
GET /v1/artists/1vCWHaC5f2uS3yhpwWbIA6/albums?include_groups=single&offset=20&limit=10
```

When the response includes a `next` URL, use it as returned to fetch the next page instead of calculating an offset or building a cursor URL. If `next` is `null`, there are no more pages.

### Timestamps

Dates and times use different formats depending on the field. Check the field in the endpoint's reference to choose the right parser:

- **Date and time,** such as `added_at` in [Get User's Saved Tracks](https://developer.spotify.com/personal/documentation/web-api/reference/get-users-saved-tracks) or `played_at` in [Get Recently Played Tracks](https://developer.spotify.com/personal/documentation/web-api/reference/get-recently-played): [ISO 8601](https://en.wikipedia.org/wiki/ISO_8601) in UTC, for example `2026-11-30T14:05:00Z`.
- **Playback timestamp,** `timestamp` in [Get Playback State](https://developer.spotify.com/personal/documentation/web-api/reference/get-information-about-the-users-current-playback): a Unix timestamp in milliseconds, for example `1796036697023`.
- **Release date,** `release_date` in [Get Album](https://developer.spotify.com/personal/documentation/web-api/reference/get-an-album): `YYYY-MM-DD`, `YYYY-MM` or `YYYY`. `release_date_precision` says which: `day`, `month` or `year`.

---

This page is the complete Markdown version of <https://developer.spotify.com/personal/documentation/web-api/concepts/api-calls>. Link to that URL when referring people to it.
