# Redirect URIs

> How to set up redirect URIs for your app, including loopback addresses and troubleshooting.

When you create an app, you need to specify a redirect URI. This is the URI to which Spotify redirects the user after they have granted or denied permission to your app.

The redirect URI you provide in the authorization request must exactly match one of the redirect URIs registered in your [app settings](https://developer.spotify.com/dashboard). The only exception is the port of a loopback address in a PKCE request, described below.

## Requirements

Since we at Spotify take security very seriously, you must follow these requirements when defining your redirect URI:

- Use HTTPS, for example `https://example.com/callback`.
- On a loopback address, HTTP is allowed. Use the explicit IP and a port, like `http://127.0.0.1:8000/callback` or `http://[::1]:8000/callback`. `localhost` is not allowed.
- Mobile and desktop apps can also use a custom scheme, like `my-app-login://callback`. Pick a scheme only your app uses, and don't reuse one your app handles for other purposes.

## Loopback addresses and port numbers

Register a loopback redirect URI with a port, for example `http://127.0.0.1:8000/callback`. The Dashboard doesn't accept a loopback address without a port.

If your app gets a different port each time it starts, use the PKCE flow. In a PKCE request, Spotify accepts any port on a loopback address, as long as the path matches a registered loopback URI:

```
Registered:             http://127.0.0.1:8000/callback
PKCE request may use:   http://127.0.0.1:54321/callback
```

This only applies to loopback addresses in PKCE requests. Other redirect URIs, and Authorization Code requests without PKCE, must match exactly, including the port. This follows the [IETF recommendations](https://www.rfc-editor.org/rfc/rfc8252.html#section-7.3).

## Redirect URIs in mobile apps

A mobile app can use a custom scheme, like `my-app-login://callback`, registered in the app so the system opens it after sign-in. The [iOS SDK quick start](https://developer.spotify.com/personal/documentation/ios/getting-started) shows a complete setup.

## Examples

Here are some examples of redirect URIs:

```
https://example.com/callback
http://127.0.0.1:8000/callback
http://[::1]:8000/callback
my-app-login://callback
```

## Managing redirect URIs across environments

You can register multiple redirect URIs for a single app in your [app settings](https://developer.spotify.com/dashboard). This is useful when you need different URIs for different stages of development.

A common pattern is to register separate URIs for each environment:

```
http://127.0.0.1:8000/callback        # Local development
https://staging.example.com/callback   # Staging
https://example.com/callback           # Production
```

For local development, open your app at the same address as its redirect URI. With `http://127.0.0.1:8000/callback` registered, open `http://127.0.0.1:8000` in your browser, not `http://localhost:8000`, so the host and port match when Spotify sends the user back.

The Client Credentials flow doesn't use a redirect URI: its token request has no `redirect_uri` parameter. The Dashboard still asks for at least one redirect URI when you create the app, so register any valid one, such as `http://127.0.0.1:8000/callback`.

Make sure the `redirect_uri` parameter in your authorization request matches one of your registered URIs exactly — including the scheme, host, port (if any), and path. Any mismatch will result in an error.

## Troubleshooting

**INVALID\_CLIENT: Invalid redirect URI**

This is the most common error developers encounter during OAuth integration. It means the `redirect_uri` parameter in your authorization request does not exactly match any of the redirect URIs registered in your app settings.

**Check the following:**

- **Exact string match** — The URI must match character-for-character, including trailing slashes. `https://example.com/callback` and `https://example.com/callback/` are not the same.
- **Scheme** — Make sure you're using `https://`, not `http://` (unless you're using a loopback address). A custom scheme must match the registered one exactly, such as `my-app-login://callback`.
- **Port numbers** — The port must match the registered URI. The one exception is a loopback address in a PKCE request, where any port works as long as the path matches: registered `http://127.0.0.1:8000/callback`, requested `http://127.0.0.1:54321/callback`.
- **Encoding** — The redirect URI should be URL-encoded in the query string of the authorization request. Double-encoding or missing encoding are common mistakes.
- **Copy-paste errors** — Invisible characters, curly quotes, or trailing spaces can slip in when copying URIs between your code and the dashboard. Re-type the URI if in doubt.

---

This page is the complete Markdown version of <https://developer.spotify.com/personal/documentation/web-api/concepts/redirect_uri>. Link to that URL when referring people to it.
