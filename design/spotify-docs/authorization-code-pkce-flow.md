# Authorization Code with PKCE Flow

> How the Authorization Code with PKCE flow works, and the requests your app sends to get a user access token without a Client Secret.

The Authorization Code with PKCE flow lets your app access a user's data without storing a Client Secret. Use it for apps that run in a browser, on mobile or on desktop, where a secret can't be kept safe.

PKCE (Proof Key for Code Exchange) adds a one-time secret, the **code verifier**, to the authorization code flow. Your app sends a hash of the verifier when it asks the user for authorization, and the verifier itself when it exchanges the code for a token. An intercepted authorization code is useless without the verifier.

To compare this flow with the others, see [Authorization](https://developer.spotify.com/personal/documentation/web-api/concepts/authorization.md).

## When to use it

- Your app accesses user data, such as playlists, playback, the user's profile or library.
- Your app can't store a Client Secret securely: single-page apps, mobile apps, desktop apps and CLI tools.

If your app has a server that can keep a secret, you can use [Authorization Code](https://developer.spotify.com/personal/documentation/web-api/concepts/authorization-code-flow.md) instead.

## How the flow works

The following diagram shows how the Authorization Code with PKCE flow works:

![Authorization Code with PKCE Flow](https://developer.spotify.com/images/documentation/web-api/auth-code-pkce-flow.svg)

Before the flow starts, your app creates a random **code verifier** and derives a **code challenge** from it. See [Create the code verifier and code challenge](#create-the-code-verifier-and-code-challenge).

1. **Request user authorization.** Your app sends the user to Spotify's `/authorize` endpoint with the code challenge. The user logs in and approves the requested scopes, and Spotify redirects them back to your redirect URI with an authorization code.
2. **Exchange the code for an access token.** Your app sends the code and the code verifier to the `/api/token` endpoint. Spotify checks the verifier against the challenge and returns an access token and a refresh token.
3. **Use the access token.** Your app calls the Web API with the access token.
4. **Refresh the access token.** When the access token expires, your app uses the refresh token to get a new one.

## Create the code verifier and code challenge

The **code verifier** is a cryptographically random string, 43 to 128 characters long. It can contain letters, digits, underscores, periods, hyphens and tildes. See [RFC 7636](https://datatracker.ietf.org/doc/html/rfc7636#section-4.1).

The **code challenge** is the SHA-256 hash of the verifier, encoded as base64url (base64 with `+` replaced by `-`, `/` replaced by `_`, and no `=` padding).

Create a new verifier for each authorization request. Keep it where your app can read it after the redirect, and never send it to the `/authorize` endpoint.

## 1. Request user authorization

Send the user to the authorization page by opening this URL in their browser. Line breaks are added for readability; the real URL is a single line.

```
https://accounts.spotify.com/authorize
  ?client_id=YOUR_CLIENT_ID
  &response_type=code
  &redirect_uri=http%3A%2F%2F127.0.0.1%3A5173
  &state=RANDOM_STATE
  &scope=user-read-private%20user-read-email
  &code_challenge_method=S256
  &code_challenge=CODE_CHALLENGE
```

| Query parameter | Relevance | Value |
| - | - | - |
| `client_id` | _Required_ | Your app's Client ID. |
| `response_type` | _Required_ | Set to `code`. |
| `redirect_uri` | _Required_ | Where Spotify sends the user after they approve or decline. Must exactly match a redirect URI registered for your app. See [Redirect URIs](https://developer.spotify.com/personal/documentation/web-api/concepts/redirect_uri.md). |
| `state` | _Recommended_ | A random string your app checks when the user comes back, to prevent cross-site request forgery. See [Security best practices](https://developer.spotify.com/personal/documentation/web-api/concepts/authorization.md#security-best-practices). |
| `scope` | _Optional_ | A space-separated list of [scopes](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md). Without scopes, your app can only access public information. |
| `code_challenge_method` | _Required_ | Set to `S256`. |
| `code_challenge` | _Required_ | The code challenge you created before the flow started. |

### Response

If the user approves, Spotify redirects to your redirect URI with these query parameters:

```
http://127.0.0.1:5173?code=AUTHORIZATION_CODE&state=RANDOM_STATE
```

| Query parameter | Value |
| - | - |
| `code` | An authorization code to exchange for an access token. |
| `state` | The `state` value from your request. Check that it matches before you continue. |

If the user declines or the request fails, the redirect contains `error` and `state` instead. See [Authorization errors](https://developer.spotify.com/personal/documentation/web-api/concepts/authorization.md#authorization-errors).

## 2. Exchange the code for an access token

Send a `POST` request to the token endpoint, with the body form-encoded:

```bash
curl -X POST "https://accounts.spotify.com/api/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=authorization_code" \
  -d "code=<authorization code>" \
  -d "redirect_uri=http://127.0.0.1:5173" \
  -d "client_id=<your client ID>" \
  -d "code_verifier=<code verifier>"
```

| Body parameter | Relevance | Value |
| - | - | - |
| `grant_type` | _Required_ | Set to `authorization_code`. |
| `code` | _Required_ | The authorization code from step 1. |
| `redirect_uri` | _Required_ | Used for validation only. Must exactly match the `redirect_uri` from step 1. |
| `client_id` | _Required_ | Your app's Client ID. |
| `code_verifier` | _Required_ | The code verifier you created before the flow started. |

No Client Secret and no `Authorization` header are needed.

### Response

On success, the token endpoint returns `200 OK` with this JSON body:

```json
{
  "access_token": "BQBLuPRYBQ...",
  "token_type": "Bearer",
  "scope": "user-read-private user-read-email",
  "expires_in": 3600,
  "refresh_token": "AQAQfyEFmJ..."
}
```

| Key | Type | Description |
| - | - | - |
| `access_token` | string | The token to send with Web API requests. |
| `token_type` | string | Always `Bearer`. |
| `scope` | string | A space-separated list of the scopes granted for this token. |
| `expires_in` | int | How long the access token is valid, in seconds. |
| `refresh_token` | string | A token to get a new access token when this one expires. |

If the request fails, see the token errors in [Authorization errors](https://developer.spotify.com/personal/documentation/web-api/concepts/authorization.md#authorization-errors).

## 3. Use the access token

Send the access token in the `Authorization` header of each Web API request:

```bash
curl "https://api.spotify.com/v1/me" \
  -H "Authorization: Bearer <access token>"
```

## 4. Refresh the access token

The access token expires after 1 hour. Use the refresh token to get a new one without asking the user to log in again. For PKCE, the refresh request includes your `client_id` and no Client Secret. See [Refresh Tokens](https://developer.spotify.com/personal/documentation/web-api/concepts/refresh-tokens.md) for the request, the response, and what to do when a refresh fails.

## Build it

The [Authorize users from a browser](https://developer.spotify.com/personal/documentation/web-api/tutorials/user-authorization-with-pkce.md) tutorial implements this flow in a browser app, from the first sign-in to refreshing and reauthorizing.

## Related

- [Authorization](https://developer.spotify.com/personal/documentation/web-api/concepts/authorization.md): choosing a flow, token lifetimes and security best practices
- [Access Token](https://developer.spotify.com/personal/documentation/web-api/concepts/access-token.md): how to use and store tokens
- [Refresh Tokens](https://developer.spotify.com/personal/documentation/web-api/concepts/refresh-tokens.md): how to refresh an access token
- [Redirect URIs](https://developer.spotify.com/personal/documentation/web-api/concepts/redirect_uri.md): URI format and validation rules
- [Scopes](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md): the full list of permissions

---

This page is the complete Markdown version of <https://developer.spotify.com/personal/documentation/web-api/concepts/authorization-code-pkce-flow>. Link to that URL when referring people to it.
