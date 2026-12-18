# Refresh Tokens

> How to use a refresh token to get a new access token without asking the user to log in again, and what to do when a refresh fails.

Access tokens expire after **1 hour**. A refresh token lets your app get a new access token without sending the user through authorization again, so your app keeps working in the background. The refresh token itself can expire or be revoked, and then the user has to authorize your app again.

### Which tokens can be refreshed

Only user tokens come with a refresh token. When a user authorizes your app through the [Authorization Code](https://developer.spotify.com/personal/documentation/web-api/concepts/authorization-code-flow.md) or [Authorization Code with PKCE](https://developer.spotify.com/personal/documentation/web-api/concepts/authorization-code-pkce-flow.md) flow, the token response includes a `refresh_token` next to the `access_token`. Store both.

App tokens from the [Client Credentials](https://developer.spotify.com/personal/documentation/web-api/concepts/client-credentials-flow.md) flow have no refresh token. When an app token expires, request a new one the same way you got the first one.

Treat the refresh token like a password. Anyone who has it can get access tokens for that user until it expires or is revoked. With Authorization Code, keep it on your server.

### When to refresh

The token response includes `expires_in`, the number of seconds until the access token expires. Save the time the token expires and refresh shortly before it, so your requests don't fail because of an expired access token.

If a request still returns `401 Unauthorized`, refresh the token and retry the request once. If the retry also returns `401`, stop retrying and ask the user to authorize your app again.

See [Access Token](https://developer.spotify.com/personal/documentation/web-api/concepts/access-token.md) for how to handle expired tokens.

### Refresh the token

Send a `POST` request to the token endpoint, `https://accounts.spotify.com/api/token`, with the body form-encoded (`Content-Type: application/x-www-form-urlencoded`). The body always contains:

- `grant_type`: `refresh_token`
- `refresh_token`: the refresh token you stored

How your app identifies itself depends on the flow you used to get the refresh token.

**Authorization Code.** Send the Client ID and Client Secret in the `Authorization` header, the same way as when you exchanged the authorization code. The value is the word `Basic`, a space, and the Base64 encoding of `client_id:client_secret`. The request fails without the secret.

```bash
curl -X POST "https://accounts.spotify.com/api/token" \
  -H "Authorization: Basic <base64 of client_id:client_secret>" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=refresh_token" \
  -d "refresh_token=<your refresh token>"
```

**Authorization Code with PKCE.** Don't send a Client Secret. Add `client_id` to the body instead.

```bash
curl -X POST "https://accounts.spotify.com/api/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=refresh_token" \
  -d "refresh_token=<your refresh token>" \
  -d "client_id=<your client ID>"
```

The new access token gets the same scopes the user approved. You can add an optional `scope` parameter to ask for fewer scopes, but you can't add scopes the user hasn't approved. For more scopes, send the user through authorization again.

For a complete example in code, see step 5 in [Authorize users from a server](https://developer.spotify.com/personal/documentation/web-api/tutorials/user-authorization.md) and [Authorize users from a browser](https://developer.spotify.com/personal/documentation/web-api/tutorials/user-authorization-with-pkce.md).

### The response

A successful refresh returns the same fields as the original token response:

```json
{
  "access_token": "BQBLuPRYBQ...",
  "token_type": "Bearer",
  "expires_in": 3600,
  "scope": "playlist-read-private",
  "refresh_token": "AQAQfyEFmJ..."
}
```

The `refresh_token` field is not always included. If it is, store the new refresh token and use it next time, because the old one stops working. If it isn't, keep using the refresh token you have:

```js
const refreshToken = json.refresh_token ?? storedRefreshToken;
```

### Refresh token lifetime

Refresh tokens for apps registered in the Developer Dashboard last 6 months (180 days), counted from when the user authorizes your app. Refreshing the access token doesn't extend that lifetime. When it runs out, the user must authorize your app again, which starts a new 6-month lifetime. Build reauthorization into your app, and don't assume a refresh token stays valid forever. The `expires_in` value in the token response is the access token's lifetime, not the refresh token's.

You can see your app's refresh token lifetime in the [Dashboard](https://developer.spotify.com/dashboard), under **Refresh token lifetime** in your app's details.

A refresh token also stops working when the user removes your app's access from their Spotify account.

### When a refresh fails

If the refresh token has expired, has been revoked or has already been replaced by a new one, the token endpoint returns an `invalid_grant` error. Retrying the same request won't help. Delete the stored tokens and send the user through authorization again.

A network error, a timeout, a `429` or a `5xx` from the token endpoint is different: the refresh token may still be valid. Keep the stored tokens and try again later.

`invalid_client` means the token endpoint rejected your app, not the user: the Client ID or Client Secret is wrong. Keep the stored tokens, don't send the user through authorization again, and report it as a problem with your app's configuration. Check the credentials in the [Dashboard](https://developer.spotify.com/dashboard).

Both tutorials handle these cases in step 5: [Authorize users from a server](https://developer.spotify.com/personal/documentation/web-api/tutorials/user-authorization.md#5-refresh-the-token-or-reauthorize) and [Authorize users from a browser](https://developer.spotify.com/personal/documentation/web-api/tutorials/user-authorization-with-pkce.md#5-refresh-the-token-or-reauthorize).

### Related

- [Authorize users from a server](https://developer.spotify.com/personal/documentation/web-api/tutorials/user-authorization.md): step 5 shows a refresh in code.
- [Authorize users from a browser](https://developer.spotify.com/personal/documentation/web-api/tutorials/user-authorization-with-pkce.md): step 5 shows a refresh in code.
- [Access Token](https://developer.spotify.com/personal/documentation/web-api/concepts/access-token.md)
- [Authorization](https://developer.spotify.com/personal/documentation/web-api/concepts/authorization.md)

---

This page is the complete Markdown version of <https://developer.spotify.com/personal/documentation/web-api/concepts/refresh-tokens>. Link to that URL when referring people to it.
