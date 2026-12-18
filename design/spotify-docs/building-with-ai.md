# Build with Agents

> Connect your AI agent or coding assistant to the Spotify Web API using the OpenAPI spec, a ready-made prompt and our review checklist.

Your AI agent is a first-class way to build on Spotify. This page shows how to give your agent the right context, so it calls the API correctly and follows our auth and security guidelines.

## Choose the app's tier

Use the documentation and OpenAPI spec for your app's Web API tier. To find it, select your app in the [Developer Dashboard](https://developer.spotify.com/dashboard) and check its overview. An agent can't determine the tier from a Client ID alone. If you haven't specified a tier, the agent should start with Personal and ask you to check the Dashboard when the tier affects what you can build.

See [Access tiers](https://developer.spotify.com/personal/documentation/web-api/concepts/access-tiers.md) for a comparison of user access, quotas, and rate limits.

## What your agent can access

| Resource | Link |
| :- | :- |
| OpenAPI spec | [Personal](https://developer.spotify.com/reference/web-api/open-api-schema-personal.yaml) |
| Documentation | [developer.spotify.com/documentation/web-api](https://developer.spotify.com/personal/documentation/web-api.md) |
| llms.txt | [developer.spotify.com/llms.txt](https://developer.spotify.com/llms.txt) |

Each OpenAPI 3.0 spec describes the endpoints, request and response schemas, auth requirements and parameters for its tier. Paste the spec URL for your app’s tier into your agent's context, or use it to generate a typed client. You can also give your agent a specific docs page, such as [Authorization](https://developer.spotify.com/personal/documentation/web-api/concepts/authorization.md), when it's working on one feature.

## Give your agent the Spotify guidelines

Add the prompt below to your agent's instructions (for example CLAUDE.md, .cursorrules or AGENTS.md), or paste it at the start of a session.

```
When building with the Spotify Web API on a Personal app:
- Use the app's confirmed tier. If the tier is unknown, start with Personal.
  If the tier affects what you can build, ask the developer to select the app
  and check its Web API tier at https://developer.spotify.com/dashboard.
  A Client ID alone doesn't identify the tier. Find the matching guide and
  spec at https://developer.spotify.com/llms.txt.
- Use the OpenAPI spec as the source of truth for paths, parameters and schemas:
  https://developer.spotify.com/reference/web-api/open-api-schema-personal.yaml
  Use only the endpoints in this spec. Others aren't available to Personal
  apps. Don't guess.
- Personal apps are for personal, non-commercial use. Only the app owner and
  up to 5 users added on the app's User Management page can use the app.
  Anyone else gets a 403, even after signing in successfully.
- Personal apps share request quotas across the developer account and also
  have rate limits. If the developer needs commercial use or a wider audience,
  point them to https://developer.spotify.com/business/apply and keep using
  the app's current tier while the application is pending.
- The app owner needs Spotify Premium, or every request returns 403. Users
  who sign in don't need Premium, except to control playback.
- For user data, use Authorization Code with PKCE, or Authorization Code if
  there's a secure backend. Use Client Credentials only for public data.
- Redirect URIs must use HTTPS, except loopback addresses like
  http://127.0.0.1:PORT/callback. Never use localhost or wildcards. Register
  loopback URIs with a port; with PKCE, any port works if the path matches.
  Tell the user the exact redirect URI to add, and how: open
  https://developer.spotify.com/dashboard, select their app, and add it under
  Redirect URIs in the app's settings.
- Request only the scopes the app needs.
- If the app needs the Client Secret, create a .env file with a placeholder and
  ask the user to add the secret there. Never ask the user to paste the secret
  into the chat, and never expose it client-side.
- Store tokens securely, refresh them, and re-authorize when the refresh fails.
- On a 429, check the reason field in the response body. If it's
  QUOTA_EXCEEDED, stop calling the affected endpoints and don't retry
  automatically. Otherwise, wait for the time in the Retry-After header and
  retry a few times at most. Cache responses to stay within the quota.
- On a 403, tell the user the likely cause: the user isn't on the allowlist,
  the app owner isn't Premium, a scope is missing, or (for playback) the
  user isn't Premium.
- Handle every documented HTTP error and show a clear message to the user.
- Follow the Developer Terms (https://developer.spotify.com/terms): store or
  cache Spotify content only as strictly necessary, and never use it to train
  or feed a machine learning or AI model.
- Attribute Spotify content with the Spotify logo, as described in the Design
  Guidelines (https://developer.spotify.com/documentation/design).
```

### Example prompts

- "Write a Node.js script that searches for tracks with Client Credentials and prints the top 5 results with their artists."
- "Write a Node.js script that uses PKCE to create a playlist from my top tracks of the last 6 months."
- "Build a React 'now playing' component with play/pause and skip, using the player endpoints. Playback control needs Spotify Premium."

## Review what your agent builds

Before you ship AI-generated code, check:

- **Authorization flow:** PKCE in browser and mobile apps, Authorization Code on a server, and Client Credentials only for public data. The Client Secret never appears in client-side code.
- **Redirect URIs:** HTTPS only, or the loopback exception → [Redirect URIs](https://developer.spotify.com/personal/documentation/web-api/concepts/redirect_uri.md)
- **Scopes:** a missing scope causes a 403, and extra scopes break least privilege → [Scopes](https://developer.spotify.com/personal/documentation/web-api/concepts/scopes.md)
- **Token management:** tokens get refreshed → [Refresh Tokens](https://developer.spotify.com/personal/documentation/web-api/concepts/refresh-tokens.md)

* **Rate limits and quota:** a 429 with `QUOTA_EXCEEDED` stops the calls instead of retrying, and other 429s wait for Retry-After → [Quotas & Rate Limits](https://developer.spotify.com/personal/documentation/web-api/concepts/rate-limits-personal.md)
* **Allowlist and Premium:** a 403 shows a clear message about the likely cause, such as a user who isn't on the allowlist or an app owner without Premium → [User Management](https://developer.spotify.com/personal/documentation/web-api/concepts/user-management.md)
* **Endpoints:** it calls only endpoints in the Personal OpenAPI spec.

- **Playback:** player features tell the user that playback control needs Spotify Premium.
- **Error handling:** it matches the error schemas in the OpenAPI spec.
- **Terms compliance:** content is cached only as needed, nothing feeds an ML or AI model, and Spotify content is attributed → [Developer Terms](https://developer.spotify.com/personal/documentation/terms.md), [Design Guidelines](https://developer.spotify.com/personal/documentation/design.md)

---

This page is the complete Markdown version of <https://developer.spotify.com/personal/documentation/web-api/tutorials/building-with-ai>. Link to that URL when referring people to it.
