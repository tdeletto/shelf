# Control Playback

> Show what the user is playing and let them pause, resume, skip and go back.

This tutorial reads what the signed-in user is playing and controls it: pause, resume, next, and previous.

The calls are:

- [Get Currently Playing Track](https://developer.spotify.com/personal/documentation/web-api/reference/get-the-users-currently-playing-track)
- [Start/Resume Playback](https://developer.spotify.com/personal/documentation/web-api/reference/start-a-users-playback)
- [Pause Playback](https://developer.spotify.com/personal/documentation/web-api/reference/pause-a-users-playback)
- [Skip To Next](https://developer.spotify.com/personal/documentation/web-api/reference/skip-users-playback-to-next-track)
- [Skip To Previous](https://developer.spotify.com/personal/documentation/web-api/reference/skip-users-playback-to-previous-track)

These commands go to the user's active Spotify device, such as the Spotify app or a speaker. They do not play audio in the browser.

## Before you start

Complete [Authorize users from a browser](https://developer.spotify.com/personal/documentation/web-api/tutorials/user-authorization-with-pkce.md) first, then continue in the same project.

You keep its sign-in and the `useSpotifyAuth()` hook, add the playback scopes, and replace the welcome screen with the playback controls.

You also need:

- Spotify Premium for the user who signs in. The player commands only work for Premium accounts, and the app owner needs Premium for every request.
- Spotify open on a device, with something playing or paused there. The commands need that active device.

## 1. Add the playback scopes

In `src/spotifyAuth.ts`, set `SCOPES` to the two player scopes:

`src/spotifyAuth.ts`

```ts
const SCOPES = "user-read-currently-playing user-modify-playback-state";
```

`user-read-currently-playing` lets the app read what's playing. `user-modify-playback-state` lets it pause, resume and skip.

If you're already signed in from the previous tutorial, sign out and sign in again, so Spotify asks for the new scopes.

## 2. Define the currently playing track

Create `src/playback.ts` for the player requests. Start it with the types:

`src/playback.ts`

```ts
export type NowPlaying = {
  is_playing: boolean;
  item: {
    name: string;
    external_urls: { spotify: string };
    artists?: { name: string }[];
    album?: { images: { url: string }[] };
    show?: { name: string };
    images?: { url: string }[];
  } | null;
};
```

`NowPlaying` covers only the fields the screen renders.

`is_playing` is `true` while audio is going out, and `false` while it is paused.

`item` is the track or episode. It is `null` when the type is an ad or unknown, so the screen checks it before reading the name. A track has `artists` and `album`. An episode has `show` and its own `images` instead, so all four are optional. Images are widest first and can be an empty array.

## 3. Read what's playing

`src/playback.ts`

```ts
export class RateLimitError extends Error {
  retryAfterMs: number;
  quotaExceeded: boolean;

  constructor(retryAfterMs: number, quotaExceeded: boolean) {
    super(
      quotaExceeded
        ? "Playback is temporarily unavailable. Try again later."
        : "Too many requests. Reading playback again shortly.",
    );
    this.retryAfterMs = retryAfterMs;
    this.quotaExceeded = quotaExceeded;
  }
}

export async function fetchCurrentlyPlaying(token: string) {
  const response = await fetch("https://api.spotify.com/v1/me/player/currently-playing?additional_types=episode", {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (response.status === 204) return null;
  if (response.status === 429) {
    // Retry-After is in seconds. Wait at least 1 second if it's missing.
    const seconds = Math.max(Number(response.headers.get("Retry-After")) || 1, 1);
    const body = await response.json().catch(() => ({}));
    throw new RateLimitError(seconds * 1000, body.error?.reason === "QUOTA_EXCEEDED");
  }
  if (!response.ok) throw new Error(`Could not load playback (${response.status})`);

  const body: NowPlaying = await response.json();
  return body;
}
```

`GET /v1/me/player/currently-playing` returns the user's current playback. By default it only returns tracks. `additional_types=episode` adds podcast episodes, which would otherwise come back with `item` set to `null`. A `204` has an empty body, which means there is no track to show, so the function returns `null` instead of parsing JSON. A `200` is the `NowPlaying` body.

The token goes in the `Authorization: Bearer <token>` header, the same way the profile request does. A `403` usually means the token is missing `user-read-currently-playing`. Sign in again so Spotify grants it. Refreshing an older token keeps the scopes from the first consent. It can also mean the signed-in user isn't on the app's allowlist, or the app owner doesn't have Spotify Premium.

A `429` means the app sent too many requests. The function throws a `RateLimitError` with the wait from the `Retry-After` header, so the screen can stop reading until then. When the body's `reason` is `QUOTA_EXCEEDED`, the app has used up its quota. See [Quotas & Rate Limits](https://developer.spotify.com/personal/documentation/web-api/concepts/rate-limits-personal.md).

## 4. Pause, resume, next and previous

`src/playback.ts`

```ts
async function sendPlayerCommand(
  token: string,
  method: "PUT" | "POST",
  path: string,
  action: string,
) {
  const response = await fetch(`https://api.spotify.com/v1/me/player/${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(`Could not ${action} (${response.status})`);
}

export function resumePlayback(token: string) {
  return sendPlayerCommand(token, "PUT", "play", "resume playback");
}

export function pausePlayback(token: string) {
  return sendPlayerCommand(token, "PUT", "pause", "pause playback");
}

export function skipToNext(token: string) {
  return sendPlayerCommand(token, "POST", "next", "skip to the next track");
}

export function skipToPrevious(token: string) {
  return sendPlayerCommand(token, "POST", "previous", "skip to the previous track");
}
```

The four commands share one request shape. Resume and pause are `PUT`. Next and previous are `POST`. Each one returns `204` with an empty body when it succeeds.

`PUT /v1/me/player/play` with no body resumes whatever is already on the active device. A body can start a new album, artist, or playlist, or a list of tracks. This tutorial doesn't send one.

None of the requests send `device_id`. Spotify then uses the user's currently active device. A `404` means there is no active device: open Spotify somewhere and start playback, then try again. A `403` means the account is not Premium, the token is missing `user-modify-playback-state`, or that device does not accept commands. It can also mean the signed-in user isn't on the app's allowlist.

Spotify does not promise the order of these commands. After one of them, the screen reads currently playing again. That read can still show the previous track for a moment.

Previous skips back in the queue. If the current track has already been playing, Spotify can restart it instead, which is the same behavior as the previous button in the Spotify app.

That completes `playback.ts`. The next steps call it from the screen.

## 5. Load playback

Create `src/PlaybackControls.tsx` for the currently playing track and the buttons:

`src/PlaybackControls.tsx`

```tsx
import { useEffect, useState } from "react";
import {
  fetchCurrentlyPlaying,
  pausePlayback,
  RateLimitError,
  resumePlayback,
  skipToNext,
  skipToPrevious,
  type NowPlaying,
} from "./playback";
import { useSpotifyAuth } from "./SpotifyAuthProvider";

// How often to read playback again. Each read is one request.
const POLL_MS = 10_000;

export function PlaybackControls() {
  const { status, error, signIn, signOut, getAccessToken } = useSpotifyAuth();
  const [nowPlaying, setNowPlaying] = useState<NowPlaying | null>(null);
  const [loading, setLoading] = useState(true);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [commandError, setCommandError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (status !== "signed-in") return;

    let ignore = false;
    // After a 429, no automatic reads until this time.
    let pausedUntil = 0;

    async function load() {
      // Skip reads while the tab is hidden, so a background tab doesn't use quota.
      if (document.hidden || Date.now() < pausedUntil) return;
      try {
        const token = await getAccessToken();
        if (!token || ignore) return;
        const result = await fetchCurrentlyPlaying(token);
        if (!ignore) {
          setNowPlaying(result);
          setPlaybackError(null);
        }
      } catch (cause) {
        if (cause instanceof RateLimitError) {
          pausedUntil = Date.now() + cause.retryAfterMs;
          // A used-up quota isn't retried automatically. Refresh still works.
          if (cause.quotaExceeded) clearInterval(timer);
        }
        if (!ignore) {
          setPlaybackError(cause instanceof Error ? cause.message : "Could not load playback");
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    const timer = setInterval(() => void load(), POLL_MS);
    void load();

    return () => {
      ignore = true;
      clearInterval(timer);
    };
  }, [status]);
```

`useSpotifyAuth()` reads the session from the provider. `getAccessToken()` returns a valid access token, refreshing it when it's about to expire.

The effect runs when `status` becomes `signed-in`. It loads the current track, then reads it again every `POLL_MS`, so changes made in the Spotify app show up on their own. It skips a read while the browser tab is hidden, and stops when the user signs out or the component unmounts. `ignore` drops the result if the component unmounts first. React's `StrictMode` runs effects twice in development, and the flag keeps the first result from being applied.

The Web API doesn't push playback changes, so the screen polls. How often is up to you: change `POLL_MS`, or remove the `setInterval` line to read only when the user clicks **Refresh**. Polling more often sends more requests, so read [Quotas & Rate Limits](https://developer.spotify.com/personal/documentation/web-api/concepts/rate-limits-personal.md) to see how to handle them.

After a `429`, `load` skips reads until `Retry-After` has passed. After a quota error it stops polling completely, because the quota can take much longer to reset. **Refresh** and **Retry** still read on demand.

The effect depends on `[status]` only. `getAccessToken` from the provider is a new function every render. Adding it to the dependency array retriggers the effect on every update.

## 6. Run a command

`src/PlaybackControls.tsx`

```tsx
  async function run(command?: (token: string) => Promise<void>) {
    setBusy(true);
    setCommandError(null);

    try {
      const token = await getAccessToken();
      if (!token) return;
      if (command) {
        try {
          await command(token);
        } catch (cause) {
          // Keep command errors apart, so the poll doesn't clear them.
          setCommandError(cause instanceof Error ? cause.message : "Could not control playback");
          return;
        }
      }
      setNowPlaying(await fetchCurrentlyPlaying(token));
      setPlaybackError(null);
    } catch (cause) {
      setPlaybackError(cause instanceof Error ? cause.message : "Could not load playback");
    } finally {
      setBusy(false);
    }
  }
```

`run` is what each button calls. It sends one command, then reads currently playing again so the screen shows the result. Called without a command, it only reads, which is what **Retry** uses. A failed command sets `commandError` instead of `playbackError`, so the poll, which clears only read errors, doesn't hide it. `busy` disables the buttons while that is in flight.

## 7. Render each state

`src/PlaybackControls.tsx`

```tsx
  if (status === "loading") return <p>Loading…</p>;

  if (status === "error") {
    return (
      <div>
        <p>{error}</p>
        <button onClick={() => window.location.assign("/")}>Try again</button>
      </div>
    );
  }

  if (status === "signed-out") {
    return (
      <div>
        <h1>Currently playing</h1>
        <button onClick={signIn}>Sign in with Spotify</button>
      </div>
    );
  }

  const item = nowPlaying?.item;
  const image = item?.album?.images?.[0] ?? item?.images?.[0];
  const byline = item?.artists?.map((artist) => artist.name).join(", ") ?? item?.show?.name;

  return (
    <div>
      <div>
        <h1>Currently playing</h1>
        <button onClick={signOut}>Sign out</button>
      </div>
      {commandError ? <p>{commandError}</p> : null}
      {playbackError ? (
        <p>
          {playbackError}{" "}
          <button onClick={() => void run()} disabled={busy}>
            Retry
          </button>
        </p>
      ) : null}
      {loading ? <p>Loading…</p> : null}
      {!loading && !playbackError && !item ? <p>Nothing is playing.</p> : null}
      {item ? (
        <div>
          {image ? (
            <img src={image.url} alt="" width={64} height={64} />
          ) : null}
          <div>
            <a href={item.external_urls.spotify}>{item.name}</a>
            <p>
              {nowPlaying.is_playing ? "Playing" : "Paused"}
              {byline ? ` · ${byline}` : ""}
            </p>
          </div>
        </div>
      ) : null}
      <div>
        <button onClick={() => void run(skipToPrevious)} disabled={busy}>
          Previous
        </button>
        <button
          onClick={() => void run(nowPlaying?.is_playing ? pausePlayback : resumePlayback)}
          disabled={busy}
        >
          {nowPlaying?.is_playing ? "Pause" : "Resume"}
        </button>
        <button onClick={() => void run(skipToNext)} disabled={busy}>
          Next
        </button>
        <button onClick={() => void run()} disabled={busy}>
          Refresh
        </button>
      </div>
    </div>
  );
}
```

The first three branches are the session: still loading, an authorization error, or signed out.

Once the user is signed in, the screen shows the name of the track or episode, the artist names or the show name, and the image when there is one. The name links to it on Spotify. The line under the name says whether it is playing or paused.

If reading playback fails, the screen shows the error and a **Retry** button instead of "Nothing is playing". If a command fails, for example with `404` when no device is active, its error stays on screen until you click a button again.

The screen reads playback when it loads, every 10 seconds while the tab is visible, and after each command. A change made in the Spotify app can take up to 10 seconds to show. Click **Refresh** to read it right away.

Previous, Pause or Resume, and Next call `run`. **Refresh** calls `run()` without a command, so it only reads playback again. Pause is shown while `is_playing` is `true`. Otherwise the button says Resume, including when nothing is playing.

## 8. Show the playback controls

Replace the contents of `src/App.tsx` from the previous tutorial, so the app shows the playback controls instead of the welcome screen. `src/main.tsx` stays as it is.

`src/App.tsx`

```tsx
import { PlaybackControls } from "./PlaybackControls";

export function App() {
  return <PlaybackControls />;
}
```

`PlaybackControls` renders inside `SpotifyAuthProvider` from `main.tsx`, so `useSpotifyAuth()` can read the session.

Start the app with `npm run dev -- --host 127.0.0.1` and open `http://127.0.0.1:5173`. The page shows **Sign in with Spotify**. After the user signs in, it shows what is currently playing, with Previous, Pause or Resume, Next and Refresh.

---

This page is the complete Markdown version of <https://developer.spotify.com/personal/documentation/web-api/tutorials/control-playback>. Link to that URL when referring people to it.
