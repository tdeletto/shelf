# Quotas & Rate Limits

> How quotas and rate limits restrict your app's requests, and how to handle each error.

## Quota system

Personal apps are subject to a quota system that limits the total number of requests made across all apps belonging to a single developer account.

### How the quota system works

Endpoints are grouped into quota buckets. Requests to endpoints in the same bucket count toward a shared limit. The specific bucket groupings and their limits are not published and are subject to change.

Endpoints that fetch several catalog items by ID count one unit of quota per item instead, so a request that names several items will have a larger quota impact.

## Rate Limits

The Web API enforces rate limits to maintain reliability. If your app sends too many requests in a short period, the API returns `429 Too Many Requests`.

### How rate limits work

Rate limits are based on how many requests are sent within a short period of time. A sudden burst of requests can be rate limited even when your app's overall traffic is low.

A `429` response without a `reason` field means you hit a rate limit. See [Distinguishing quota errors from rate limit errors](#distinguishing-quota-errors-from-rate-limit-errors).

## Distinguishing quota errors from rate limit errors

Both quota restrictions and rate limits return HTTP `429 Too Many Requests`. To determine which one you hit, check the `reason` field in the response body.

**Quota exceeded** — the response body includes `"reason": "QUOTA_EXCEEDED"`. The response also includes a `Retry-After` header.

```json
{
    "error": {
        "status": 429,
        "message": "Too many requests",
        "reason": "QUOTA_EXCEEDED"
    }
}
```

**Rate limited** — the response body does not include a `reason` field. The response includes a `Retry-After` header.

```json
{
    "error": {
        "status": 429,
        "message": "Too many requests"
    }
}
```

## Handling the limit errors

When your app gets a 429 response, the right next step depends on which limit you hit.

### Handling a rate limit

When you receive a rate limit error, read the `Retry-After` header and wait the specified number of seconds before retrying the request. Limit the number of retries to a small number, such as three to five attempts. If the request still fails, stop retrying and treat it as a failed request.

To avoid rate limits, spread requests out over time instead of sending them in bursts.

### Handling a quota error

When you receive a quota error, stop sending requests to the affected endpoints and don’t retry automatically. Wait until the time specified in the `Retry-After` header has passed, which can be much longer than for a rate limit. While requests are blocked, show the user a clear message, such as “This feature is temporarily unavailable,” rather than failing silently.

To avoid hitting the quota again, reduce your app’s total request volume. Cache responses instead of requesting the same data repeatedly, and request only the data your app uses.

**Example**
The helper below checks the reason field to decide what to do. It waits and retries for rate limits, and stops for quota errors. When it stops, it throws a `SpotifyApiError` with the HTTP status, the `reason` and the `Retry-After` value, so the caller can decide what to show.

```js
class SpotifyApiError extends Error {
  constructor(message, { status, reason = null, retryAfter = null }) {
    super(message);
    this.name = "SpotifyApiError";
    this.status = status; // HTTP status, for example 429
    this.reason = reason; // for example "QUOTA_EXCEEDED", or null
    this.retryAfter = retryAfter; // seconds from Retry-After, or null
  }
}

// Retry-After in seconds, or null when it's missing or not a valid number.
function readRetryAfter(response) {
  const seconds = Number(response.headers.get("Retry-After") || NaN);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}

async function callSpotifyApi(url, options, maxRetries = 3) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, options);
    if (response.status !== 429) return response; // Every other status goes to the caller.

    const retryAfter = readRetryAfter(response);
    const body = await response.json().catch(() => ({}));
    const reason = body.error?.reason ?? null;

    if (reason === "QUOTA_EXCEEDED") {
      // Quota: retrying won't help. Stop and let the caller decide.
      throw new SpotifyApiError("Quota exceeded", { status: 429, reason, retryAfter });
    }
    if (attempt >= maxRetries) {
      throw new SpotifyApiError("Rate limited: retries exhausted", { status: 429, retryAfter });
    }

    // Rate limit: wait for Retry-After, or 1 second if it's missing.
    const delay = retryAfter ?? 1;
    await new Promise((resolve) => setTimeout(resolve, delay * 1000));
  }
}
```

The helper returns every response that isn't a 429, including errors like `401`, `403` or `404`, so the caller still has to check them:

```js
async function loadPlaylists(token) {
  try {
    const response = await callSpotifyApi("https://api.spotify.com/v1/me/playlists", {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      // Not a 429: the helper returned the response unchanged.
      const body = await response.json().catch(() => ({}));
      throw new SpotifyApiError(body.error?.message ?? "Request failed", {
        status: response.status,
        reason: body.error?.reason ?? null,
      });
    }
    return await response.json();
  } catch (error) {
    if (error instanceof SpotifyApiError && error.reason === "QUOTA_EXCEEDED") {
      showMessage("This feature is temporarily unavailable. Please try again later.");
      return null;
    }
    throw error; // Rate limit exhausted, 401, 404 and so on.
  }
}
```

`showMessage` stands for however your app shows a message to the user.

---

This page is the complete Markdown version of <https://developer.spotify.com/personal/documentation/web-api/concepts/rate-limits-personal>. Link to that URL when referring people to it.
