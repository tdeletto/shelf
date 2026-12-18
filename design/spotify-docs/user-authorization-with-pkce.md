# Authorize users from a browser

> Authorize users from a browser app with the PKCE flow, and keep their session working when the access token expires.

This tutorial walks through the full user authorization lifecycle in a browser app:

**authorize → exchange the code for tokens → use the access token → refresh it when it expires → reauthorize when refreshing fails**

The finished app shows a **Sign in with Spotify** button. After the user signs in, it shows **Welcome back, Name**, and it keeps working after the one-hour access token expires.

New to this flow? Read [Authorization Code with PKCE Flow](https://developer.spotify.com/personal/documentation/web-api/concepts/authorization-code-pkce-flow.md) first for how it works, independent of any tech stack.

## Prerequisites

To work through this guide you'll need:

- Node.js 22.12 or later.
- A Vite + React + TypeScript project.
- A Spotify Premium account.
- A Spotify app in the [Developer Dashboard](https://developer.spotify.com/dashboard), with `http://127.0.0.1:5173` registered as a Redirect URI. As the app owner you can use it right away. Other people need to be added under [User Management](https://developer.spotify.com/personal/documentation/web-api/concepts/user-management.md).
- That app's Client ID, added to `.env` in your project as `VITE_SPOTIFY_CLIENT_ID`. You'll find it in the app's **Settings**.

## 1. Define the configuration

Create `src/spotifyAuth.ts` for the token lifecycle. Start it with the configuration:

`src/spotifyAuth.ts`

```ts
const AUTHORIZE_URL = "https://accounts.spotify.com/authorize";
const TOKEN_URL = "https://accounts.spotify.com/api/token";
const SCOPES = "";
const VERIFIER_KEY = "spotify_pkce_verifier";
const STATE_KEY = "spotify_auth_state";
const TOKENS_KEY = "spotify_tokens";
const EXPIRY_MARGIN_MS = 60_000;

type Tokens = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  sessionId: string;
};

type TokenResponse = {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
};
```

`SCOPES` is empty because `GET /me` needs no scope. Later tutorials add the scopes they need here.

`Tokens` is what the app stores: both tokens, the time the access token expires, and an ID for this sign-in. `TokenResponse` is what Spotify's token endpoint returns. `refresh_token` is optional because a refresh response doesn't always include a new one.

`EXPIRY_MARGIN_MS` makes the app refresh one minute before the access token expires, so requests don't use a token that's about to expire.

## 2. Authorize the user

`src/spotifyAuth.ts`

```ts
export async function authorize(clientId: string, redirectUri: string) {
  const verifier = randomString(64);
  const state = randomString(16);
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    state,
    code_challenge_method: "S256",
    code_challenge: await sha256Base64Url(verifier),
  });
  if (SCOPES) params.set("scope", SCOPES);

  window.location.assign(`${AUTHORIZE_URL}?${params}`);
}
```

This runs when the user clicks **Sign in with Spotify**. It creates a PKCE verifier and a random `state`, keeps both in this tab's `sessionStorage`, and sends `state` and the verifier's hash (`code_challenge`) to Spotify.

It uses two helpers at the bottom of the file:

`src/spotifyAuth.ts`

```ts
function randomString(length: number) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (byte) => chars[byte % chars.length]).join("");
}

async function sha256Base64Url(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
```

## 3. Exchange the code for tokens

`src/spotifyAuth.ts`

```ts
export async function exchangeCode(
  clientId: string,
  code: string,
  state: string | null,
  redirectUri: string,
) {
  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  const expectedState = sessionStorage.getItem(STATE_KEY);
  clearSignIn();
  if (!verifier || !expectedState || state !== expectedState) {
    throw new Error("Sign-in could not be verified. Sign in again from this tab.");
  }

  const response = await postToken({
    client_id: clientId,
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
  });
  if (!response.ok) throw new Error("Could not exchange the authorization code");

  const json: Required<TokenResponse> = await response.json();
  saveTokens(json, json.refresh_token, randomString(16));
}

export function clearSignIn() {
  sessionStorage.removeItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
}
```

Spotify redirects back with `?code=...&state=...`. This function sends the code and the original verifier to the token endpoint. Spotify checks the verifier against the challenge from step 2 and returns an access token and a refresh token.

Spotify sends `state` back unchanged. If it doesn't match the value this tab stored, the callback didn't come from a sign-in this tab started, so the function stops before exchanging the code. The verifier and `state` are removed as soon as they're read, because they only apply to this sign-in.

The token request and storage use two more helpers:

`src/spotifyAuth.ts`

```ts
function saveTokens(response: TokenResponse, refreshToken: string, sessionId: string) {
  const tokens: Tokens = {
    accessToken: response.access_token,
    refreshToken,
    expiresAt: Date.now() + response.expires_in * 1000,
    sessionId,
  };
  localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
  return tokens;
}

function postToken(body: Record<string, string>) {
  return fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
}
```

`saveTokens` turns `expires_in`, which is in seconds, into an exact expiry time. The tokens go in `localStorage` so the user stays signed in after a reload. Any script running on the page can read `localStorage`, so only load scripts you trust. Each sign-in gets a new random `sessionId`, which step 5 uses to tell sessions apart.

## 4. Get a valid access token

`src/spotifyAuth.ts`

```ts
export async function getAccessToken(clientId: string) {
  const tokens = readTokens();
  if (!tokens) return null;
  if (Date.now() < tokens.expiresAt - EXPIRY_MARGIN_MS) return tokens.accessToken;
  return refreshAccessToken(clientId);
}
```

Call this before every API request. It returns `null` if the user hasn't signed in, the stored token if it's still valid, or a freshly refreshed token if it's about to expire.

It reads the stored tokens with:

`src/spotifyAuth.ts`

```ts
function readTokens(): Tokens | null {
  const stored = localStorage.getItem(TOKENS_KEY);
  return stored ? JSON.parse(stored) : null;
}
```

## 5. Refresh the token, or reauthorize

`src/spotifyAuth.ts`

```ts
export class ClientConfigError extends Error {
  constructor() {
    super("Spotify rejected the app's Client ID. Check VITE_SPOTIFY_CLIENT_ID in .env.");
  }
}

export async function refreshAccessToken(clientId: string) {
  const before = readTokens();

  // One refresh at a time, across every tab of this app.
  return navigator.locks.request("spotify-token-refresh", async () => {
    const tokens = readTokens();
    if (!tokens) return null;
    // Another call refreshed while this one waited. Use its token.
    if (tokens.accessToken !== before?.accessToken) return tokens.accessToken;

    const response = await postToken({
      client_id: clientId,
      grant_type: "refresh_token",
      refresh_token: tokens.refreshToken,
    });

    // A sign-out or a new sign-in while this request was pending wins.
    const current = readTokens();
    if (current?.sessionId !== tokens.sessionId) return current?.accessToken ?? null;

    if (!response.ok) {
      const body: { error?: string } = await response.json().catch(() => ({}));
      if (body.error === "invalid_grant") {
        // The refresh token is expired or revoked. Only a new sign-in helps.
        signOut();
        return null;
      }
      if (body.error === "invalid_client") {
        // The app's credentials are wrong. Signing in again or retrying won't help.
        throw new ClientConfigError();
      }
      // 429, 5xx and other errors are temporary. Keep the tokens for the next try.
      throw new Error(`Could not refresh the access token (${response.status})`);
    }

    const json: TokenResponse = await response.json();
    return saveTokens(json, json.refresh_token ?? tokens.refreshToken, tokens.sessionId).accessToken;
  });
}

export function signOut() {
  localStorage.removeItem(TOKENS_KEY);
}
```

The refresh token gets a new access token without asking the user again. If Spotify returns a new refresh token, it replaces the old one. If it doesn't, the app keeps the current one. See [Refresh Tokens](https://developer.spotify.com/personal/documentation/web-api/concepts/refresh-tokens.md) for how refresh works.

A failed refresh is handled by its error. `invalid_grant` means the refresh token has expired or been revoked. For apps that show a refresh token lifetime in the Dashboard, refresh tokens last 180 days. The app then clears the stored tokens and returns `null`, and the UI shows the sign-in button again. That's the reauthorization step of the lifecycle. `invalid_client` means the Client ID is wrong: the tokens stay and the function throws a `ClientConfigError`, because signing in again won't fix it. Any other failure, such as a network error, a `429` or a `5xx`, is temporary: the tokens stay and the function throws, so the next call can try again.

`navigator.locks.request` runs one refresh at a time, across every open tab of the app. A call that had to wait checks whether the access token changed while it waited. If it did, another call already refreshed, so it uses that token instead of sending the old refresh token again.

The response can arrive after the user has signed out or signed in again, for example in another tab. Before saving anything, the function checks that the stored `sessionId` is still the one it started with. If it isn't, it throws the response away, so a late refresh never brings back tokens that were removed.

`signOut` only removes the tokens from this browser. It doesn't sign the user out of Spotify.

That completes `spotifyAuth.ts`.

## 6. Create the auth context

Create `src/SpotifyAuthProvider.tsx` for the session that every screen reads:

`src/SpotifyAuthProvider.tsx`

```tsx
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  ClientConfigError,
  authorize,
  clearSignIn,
  exchangeCode,
  getAccessToken,
  refreshAccessToken,
  signOut,
} from "./spotifyAuth";

export type Profile = {
  display_name: string | null;
};

type Status = "loading" | "signed-out" | "signed-in" | "error";

type SpotifyAuth = {
  status: Status;
  profile: Profile | null;
  error: string | null;
  signIn: () => void;
  signOut: () => void;
  getAccessToken: () => Promise<string | null>;
  refreshAccessToken: () => Promise<string | null>;
};

const SpotifyAuthContext = createContext<SpotifyAuth | null>(null);
const redirectUri = window.location.origin;
```

`SpotifyAuth` is the value every screen can read. `getAccessToken` is the function later tutorials call before their own API requests. They don't need to know the Client ID or where the tokens are stored.

`redirectUri` is the page's own origin, which is `http://127.0.0.1:5173` here.

## 7. Handle the redirect back from Spotify

`src/SpotifyAuthProvider.tsx`

```tsx
let startup: Promise<Profile | null> | undefined;

async function loadProfile(clientId: string): Promise<Profile | null> {
  const token = await getAccessToken(clientId);
  if (!token) return null;

  const response = await fetch("https://api.spotify.com/v1/me", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`Profile request failed (${response.status})`);
  return response.json();
}

async function start(clientId: string) {
  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  const state = params.get("state");
  const error = params.get("error");
  if (code || error) window.history.replaceState({}, "", "/");

  if (error) {
    clearSignIn();
    throw new Error(`Authorization failed: ${error}`);
  }
  if (code) await exchangeCode(clientId, code, state, redirectUri);
  return loadProfile(clientId);
}
```

`start` runs once when the provider mounts:

- If Spotify returned `?error=...`, the user denied access. The stored verifier and `state` are cleared.
- If Spotify returned `?code=...`, check `state` and exchange the code for tokens (step 3).
- Then load the profile. On a first visit there are no tokens, so the result is `null`.

`loadProfile` is the example of using a token: ask `getAccessToken` for a valid one, then send `Authorization: Bearer <token>`.

`replaceState` removes the code from the address bar, so a reload doesn't try to use it again. `startup` lives outside the component so React's `StrictMode` doesn't exchange that one-time code twice.

## 8. Build the component

`src/SpotifyAuthProvider.tsx`

```tsx
export function SpotifyAuthProvider({
  clientId,
  children,
}: {
  clientId: string;
  children: ReactNode;
}) {
  const [status, setStatus] = useState<Status>("loading");
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!clientId) {
      setError("Set VITE_SPOTIFY_CLIENT_ID in .env");
      setStatus("error");
      return;
    }

    startup ??= start(clientId);
    startup
      .then((result) => {
        setProfile(result);
        setStatus(result ? "signed-in" : "signed-out");
      })
      .catch((cause) => {
        setError(cause instanceof Error ? cause.message : "Authorization failed");
        setStatus("error");
      });
  }, [clientId]);

  function handleSignIn() {
    void authorize(clientId, redirectUri);
  }

  function markSignedOut() {
    setProfile(null);
    setStatus("signed-out");
  }

  function handleSignOut() {
    signOut();
    setError(null);
    markSignedOut();
  }

  async function withSession(renew: () => Promise<string | null>) {
    try {
      const token = await renew();
      if (token) setError(null);
      else markSignedOut();
      return token;
    } catch (cause) {
      setError(
        cause instanceof ClientConfigError ? cause.message : "Could not reach Spotify. Try again.",
      );
      throw cause;
    }
  }

  const auth: SpotifyAuth = {
    status,
    profile,
    error,
    signIn: handleSignIn,
    signOut: handleSignOut,
    getAccessToken: () => withSession(() => getAccessToken(clientId)),
    refreshAccessToken: () => withSession(() => refreshAccessToken(clientId)),
  };

  return <SpotifyAuthContext.Provider value={auth}>{children}</SpotifyAuthContext.Provider>;
}
```

The provider owns the session. `signIn` starts step 2. `getAccessToken` and `refreshAccessToken` hide the Client ID, so a later tutorial only calls the hook. Both go through `withSession`, which keeps the screen in step with the stored tokens, including when `getAccessToken` refreshes on its own. If no token comes back, the credentials are no longer usable: the provider clears the profile and the welcome screen goes back to the sign-in button. If the call throws, the failure is temporary: the user stays signed in, `error` says what went wrong, and the error is rethrown so the caller can try again.

## 9. Read the session from a component

`src/SpotifyAuthProvider.tsx`

```tsx
export function useSpotifyAuth() {
  const auth = useContext(SpotifyAuthContext);
  if (!auth) throw new Error("useSpotifyAuth must be used inside SpotifyAuthProvider");
  return auth;
}
```

Any component under the provider can call `useSpotifyAuth()`. The error catches a component that was rendered outside it.

## 10. Build the welcome screen

Replace the contents of `src/App.tsx` with the welcome screen:

`src/App.tsx`

```tsx
import { useState } from "react";
import { useSpotifyAuth } from "./SpotifyAuthProvider";

export function App() {
  const { status, profile, error, signIn, signOut, refreshAccessToken } = useSpotifyAuth();
  const [message, setMessage] = useState<string | null>(null);

  async function handleRefresh() {
    setMessage(null);
    try {
      const token = await refreshAccessToken();
      if (token) setMessage(`Access token refreshed at ${new Date().toLocaleTimeString()}`);
    } catch {
      // The provider keeps the session and sets `error`, which is shown below.
    }
  }

  function handleSignOut() {
    setMessage(null);
    signOut();
  }

  if (status === "loading") return <p>Loading…</p>;

  if (status === "error") {
    return (
      <div>
        <p>{error}</p>
        <button onClick={() => window.location.assign("/")}>Try again</button>
      </div>
    );
  }

  if (!profile) {
    return (
      <div>
        <h1>Welcome</h1>
        <button onClick={signIn}>Sign in with Spotify</button>
      </div>
    );
  }

  return (
    <div>
      <h1>Welcome back, {profile.display_name ?? "Spotify user"}</h1>
      {message ? <p>{message}</p> : null}
      {error ? <p>{error}</p> : null}
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={() => void handleRefresh()}>Refresh access token</button>
        <button onClick={handleSignOut}>Sign out</button>
      </div>
    </div>
  );
}
```

`App` only renders the current status. It doesn't exchange codes or store tokens.

**Refresh access token** runs a refresh immediately, so you can see it without waiting an hour. If the refresh token is no longer valid, the provider returns to the sign-in screen.

## 11. Mount the provider

Replace the contents of `src/main.tsx`, so the provider wraps the app:

`src/main.tsx`

```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { SpotifyAuthProvider } from "./SpotifyAuthProvider";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SpotifyAuthProvider clientId={import.meta.env.VITE_SPOTIFY_CLIENT_ID}>
      <main style={{ position: "fixed", inset: 0, overflowY: "auto", display: "grid", placeItems: "start center", paddingTop: 80, textAlign: "center", fontFamily: "system-ui, sans-serif" }}>
        <App />
      </main>
    </SpotifyAuthProvider>
  </StrictMode>,
);
```

`import.meta.env.VITE_SPOTIFY_CLIENT_ID` reads the Client ID from `.env`. Vite only exposes variables whose names start with `VITE_`.

Start the app with `npm run dev -- --host 127.0.0.1` and open `http://127.0.0.1:5173`. Spotify doesn't accept `localhost` as a Redirect URI, so use `127.0.0.1`.

The lifecycle is complete. Later tutorials keep `spotifyAuth.ts` and `SpotifyAuthProvider.tsx`, wrap their own screen the same way, and call `useSpotifyAuth()`.

---

This page is the complete Markdown version of <https://developer.spotify.com/personal/documentation/web-api/tutorials/user-authorization-with-pkce>. Link to that URL when referring people to it.
