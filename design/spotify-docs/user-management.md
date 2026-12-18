# User Management

> How to control which Spotify users can use your app by managing its allowlist in the Dashboard.

Apps you create on the Developer Dashboard are limited to a specific set of Spotify users: you, as the app owner, and the people on the app's allowlist. When your app calls the Web API on behalf of anyone else, the request is rejected.

**User Management** is the Dashboard page where you manage that allowlist: you add, view, and remove the users who are allowed to use your app.

Use it to:

- Give teammates, testers, or friends access to your app while you build it
- Revoke access for someone who should no longer use the app

## How it works

- **The app owner is always allowed.** You don't need to add yourself, and you don't count toward the limit.
- **Up to 5 other users** can be added on the User Management page. Nobody is added automatically.

## What happens when your app calls the API

The allowlist is checked every time your app calls the Web API with a user's access token, not when the user authorizes your app:

1. The user authorizes your app through the OAuth authorization flow. This works whether or not they're on the allowlist.
2. Your app calls the Web API with the user's access token.
3. **If the user is the owner or on the allowlist:** the user passes the allowlist check. The usual rules still apply, such as the scopes the user granted, the endpoints your app's tier can use, and Spotify Premium for playback control.
4. **If the user isn't on the allowlist:** the request returns `403 Forbidden` with this message:

```
HTTP/1.1 403 Forbidden

Check settings on https://developer.spotify.com/dashboard, the user may not be registered.
```

**Note:** Authorizing your app successfully doesn't mean the user is allowlisted. Only the result of a real API request can confirm that.

## How to manage users

### Access the User Management tab

The **User Management** tab lists every allowlisted user with their name and email. It also shows how many of your 5 slots you've used, for example **2/5 added**.

1. Log in to the [Developer Dashboard](https://developer.spotify.com/dashboard).
2. Select your app.
3. Open the **User Management** tab, next to **Basic Information**.

### Add a user

1. Open the **User Management** tab.
2. Enter the user's **Full name**, and under **Email** the email address of their Spotify account.
3. Select **Add user**. The user can then use your app.

The email must match the one on the user's Spotify account exactly. If it doesn't, the user gets a `403` even though you added them.

### Remove a user

1. Open the **User Management** tab.
2. Find the user in the list.
3. Select the remove button next to their entry.

Removing a user frees up a slot. Their access tokens aren't revoked, but your app's API requests on their behalf start returning `403`. It can take up to a couple of hours before the change takes effect.

Removing a user from your allowlist and a user removing your app's access are separate actions. Removing a user only stops your app's API calls for them. The user can still see your app on their [account page](https://www.spotify.com/account/apps/), where they remove its access themselves. Removing it there doesn't take them off your allowlist.

---

This page is the complete Markdown version of <https://developer.spotify.com/personal/documentation/web-api/concepts/user-management>. Link to that URL when referring people to it.
