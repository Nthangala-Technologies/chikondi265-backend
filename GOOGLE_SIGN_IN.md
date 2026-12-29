# Google sign-in setup

> **1.0.2:** Android uses the native Google account picker and sends its one-time server authorization code to the API. Web keeps the ID-token-and-nonce flow. iOS Google sign-in remains disabled.

Android requests only the `openid`, `profile`, and `email` scopes. The app sends
Google's short-lived, single-use server authorization code to the API. The API
exchanges it with Google, then checks the returned ID token's signing keys,
issuer, Web client audience, expiry, and verified-email claim. A new account
receives a five-minute, single-use profile-completion ticket; its hashed value
is stored server-side and consumed in the same transaction that creates the
account. The API never accepts a nonce-free ID token directly.

Web keeps the existing ID-token flow and API nonce check. Email and phone
authentication do not use this Google flow.

## Google Cloud Console setup

Create the clients in one Google Cloud project for this app, for example a
project named **CHIKONDI265**. The Google Cloud project ID can be chosen by
Google or you; it does not need to match the Android package name.

1. Open [Google Cloud Console](https://console.cloud.google.com/) and select
   **New Project** (or choose the existing project that will own this app's
   sign-in configuration).
2. In that project, open **Google Auth Platform → Branding**. Set the app name
   to **CHIKONDI265**, choose the support email, and complete any required
   contact and public app details.
3. Open **Google Auth Platform → Audience**. Choose **External** for users
   signing in with Google accounts outside one Workspace organization. While
   testing, add the specific tester accounts to **Test users**. The sign-in
   flow requests only `openid`, `profile`, and `email`.
4. Open **Google Auth Platform → Clients → Create client** and create:
   - **Android** — name it `CHIKONDI265 Android`; package name:
     `com.nodex.chikondi265`; SHA-1: use the certificate that signs the APK
     users will install. This is the required client for Android APK sign-in.
    - **Web application** — name it `CHIKONDI265 Web`; this client is the native
      app's server client. Its ID is configured on Android, while its secret is
      kept only on the API server for one-time authorization-code exchange. Add
      browser origins and redirect URIs only when the browser callback is
      configured. Do not guess a production callback URI.
5. If using Google Play App Signing, copy the SHA-1 under **Play Console →
   Release → Setup → App integrity → App signing key certificate**. For a
   directly distributed APK, run `keytool -printcert -jarfile
   <signed-release.apk>` and copy the `SHA1` value for that exact APK. A debug
   certificate and a release certificate have different fingerprints. The
   signing certificate is not present in this workspace, so its SHA-1 cannot be
   supplied or safely guessed here.

In this workspace the Android package is exactly `com.nodex.chikondi265`. Do
not create an iOS client yet: iOS Google sign-in is outside this release.

### Values to copy after creating the clients

- Android client ID → `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`
- Web client ID → `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` and API
  `GOOGLE_OAUTH_WEB_CLIENT_ID`
- Web client secret → API `GOOGLE_OAUTH_WEB_CLIENT_SECRET` (secret; never put it
  in the mobile app)
- Both configured client IDs, comma-separated → API `GOOGLE_OAUTH_CLIENT_IDS`

The client IDs are public identifiers, not secrets. The Web client secret is
required only on the API for exchanging native server authorization codes. Do
not put that secret in the mobile app.

Official references: [Google Auth Platform setup](https://support.google.com/cloud/answer/15544987?hl=en),
[create OAuth credentials](https://developers.google.com/workspace/guides/create-credentials),
and [find the Android certificate SHA-1](https://developers.google.com/android/guides/client-auth).

## Environment variables

Set the following client IDs in the mobile build environment:

- `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` — Web application client ID.
- `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` — Android client ID for installed
  Android builds.
- `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` — optional until iOS sign-in is configured.

Set the API environment variable:

- `GOOGLE_OAUTH_CLIENT_IDS` — comma-separated list of every client ID the API
  should accept as an ID-token audience, for example
  `WEB_CLIENT_ID,ANDROID_CLIENT_ID,IOS_CLIENT_ID`. Omit an unconfigured iOS ID.
- `GOOGLE_OAUTH_WEB_CLIENT_ID` — the same Web client ID configured in the
  Android app. The API uses it to exchange server authorization codes and limit
  the exchanged ID token's audience.
- `GOOGLE_OAUTH_WEB_CLIENT_SECRET` — the matching Web client secret, stored
  only in the API host's secret manager.

The API fails closed with HTTP 503 until at least one server audience ID is
configured. The mobile button reports when its build has no matching client ID.

### Replit development environment

- In **Tools → Secrets**, keep the Android and Web IDs in the separate
  `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` and
  `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` variables used by Expo.
- For the Replit API development workflow, set `GOOGLE_OAUTH_CLIENT_IDS` to
  `ANDROID_CLIENT_ID,WEB_CLIENT_ID` and `GOOGLE_OAUTH_WEB_CLIENT_ID` to the Web
  client ID in the **development** environment. Set
  `GOOGLE_OAUTH_WEB_CLIENT_SECRET` in Replit Secrets.
- Do not copy this development setting to Dokploy or deploy production as part
  of local verification. Configure production separately only with owner
  approval.

## Test limits

- Expo Go cannot load the native Google module; email and phone sign-in remain
  available there.
- The Google sign-in config plugin requires an iOS URL scheme even for this
  Android-only release. `app.json` uses an explicit “not configured” placeholder
  so it cannot be mistaken for an iOS OAuth client. Replace it with the real
  iOS reversed client ID before enabling iOS Google sign-in.
- Google Cloud must contain an Android OAuth client with the SHA-1 fingerprint
  of the certificate that signs the APK users install. Debug, direct
  distribution, and Play App Signing certificates can differ. The signed APK
  flow remains **[unverified]** until built and installed with its matching
  Google Cloud client.
- The current Expo app configuration has no iOS bundle identifier. iOS Google
  sign-in is **[unverified]** until the bundle ID and iOS OAuth client are set.

A database migration adds short-lived single-use profile-completion tickets. A
verified matching email links an existing password account while retaining its
password hash, phone number, current sessions, and forced-password-change state.
A new Google user receives no app session until they provide the same required
profile fields as manual signup. Production API configuration and the signed APK
still require owner setup and verification.
