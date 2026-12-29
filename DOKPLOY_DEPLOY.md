# CHIKONDI265 API: Dokploy Upload

This archive is an API-only source bundle for Dokploy. It does not deploy itself or change the existing service.

## Upload and service settings

1. In Dokploy, create an **Application** and choose the ZIP upload provider. Do not create a Docker Compose project for this archive.
2. Upload `CHIKONDI265-Dokploy.zip`. Its root contains `Dockerfile`; use the root as the build context and `Dockerfile` as the Dockerfile path.
3. Expose container port `8080`. The server binds to `0.0.0.0` and uses `PORT` (default `8080`).
4. Map the application domain to `chikondi265-chikondi265-dfwtab-894778-102-202-46-218.sslip.io` and enable HTTPS in Dokploy. This package does not change the live Dokploy service.

## Required environment

Set these values in Dokploy's environment settings. Keep connection strings and credentials out of the ZIP and source control.

| Variable | Required | Value |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string reachable from the API container |
| `NODE_ENV` | Recommended | `production` |
| `PORT` | Recommended | `8080` |
| `LOG_LEVEL` | Optional | `info` |
| `CORS_ORIGINS` | Optional | Comma-separated browser frontend origins only |
| `CHAT_MEDIA_DIR` | Required for chat media in production | Absolute path to a private, persistent mounted volume, e.g. `/var/lib/chikondi265/chat-media`. Give the container's `node` user write access. Use a single API replica unless all replicas mount the same storage. |
| `CHAT_MEDIA_QUOTA_BYTES` | Optional | Per-account storage cap, default `52428800` (50 MiB). Pending, rejected, and retained detached files count. |
| `SAFETY_MODERATOR_USER_IDS` | Required to enable chat uploads and review | Comma-separated valid user UUIDs allowed to review pending chat media. If unset, empty, or invalid, uploads return HTTP 503 before multipart data is read or stored. Keep this server-side; never prefix it with `EXPO_PUBLIC_`. |
| `GOOGLE_OAUTH_CLIENT_IDS` | Required for Google sign-in | Comma-separated Google OAuth client IDs accepted as ID-token audiences. |
| `GOOGLE_OAUTH_WEB_CLIENT_ID` | Required for Android Google sign-in | The Web OAuth client ID used by the Android app for server authorization-code exchange. |
| `GOOGLE_OAUTH_WEB_CLIENT_SECRET` | Required for Android Google sign-in | The matching Web OAuth client secret. Store only as a Dokploy secret. |
| `APP_LATEST_VERSION` | Required for the coordinated mobile release | Set to the new APK version, currently planned as `1.0.2`. |
| `APP_MIN_SUPPORTED_VERSION` | Required for the forced update | Set to `1.0.2` when the new APK is hosted and ready for download. |
| `APP_FORCE_UPDATE` | Required for the forced update | Set to `true` only after the new APK download URL is live. |
| `APP_DOWNLOAD_URL` | Required for the forced update | Public HTTPS URL that downloads the new APK. The version gate requires this when forcing updates or raising the minimum version. |

The canonical public API base URL is `https://chikondi265-chikondi265-dfwtab-894778-102-202-46-218.sslip.io`. It is the API host, not a browser frontend origin; do not add it to `CORS_ORIGINS` unless a browser app is actually served from that same origin. Native mobile clients do not require CORS. The mobile APK build profile and production API fallback must use this exact base URL.

## Health checks

- `GET https://chikondi265-chikondi265-dfwtab-894778-102-202-46-218.sslip.io/api/healthz` — process liveness; expected HTTP 200 with `{"status":"ok"}`.
- `GET https://chikondi265-chikondi265-dfwtab-894778-102-202-46-218.sslip.io/api/readyz` — database connectivity via `SELECT 1`; expected HTTP 200 with `{"status":"ready"}` only when `DATABASE_URL` is reachable.

Readiness does not validate application tables, authentication, matching, payments, or other signed-in flows. The Dockerfile health check uses `/api/readyz`, so an unreachable database will keep the container unhealthy.

## Database safety

The container does not run migrations automatically. Before testing authenticated or data-backed routes, confirm that `DATABASE_URL` points to the intended test database and that its application schema is present. Do not run migrations against production without verifying the target, confirming a recoverable backup, and obtaining explicit approval.

Apply migrations `0008`–`0010` before running the matching API release. The manual password-reset release also requires additive migration `0017_small_jamie_braddock.sql`; Android Google sign-in requires additive migration `0019_wise_saracen.sql` before its API code runs. Migration `0019` stores hashed, short-lived registration tickets only. Chat media stays private on the mounted `CHAT_MEDIA_DIR`; it is not exposed as a static directory. The authenticated chat download route only serves approved media, while pending files are available only through the moderator route. If no valid moderator UUID is configured, uploads fail with a clear HTTP 503 response and no media is stored. Once a moderator is configured, older APKs that omit `acceptedMediaTerms` receive HTTP 400; there is no consent bypass.

The version gate runs after sign-in and can require version `1.0.2` when `APP_MIN_SUPPORTED_VERSION` is set. The staged Android version code is `3`; confirm it exceeds the code in the distributed APK before building, so Android can install it as an update. The gate fails open if the version endpoint cannot be reached, so it cannot block an offline client. Host the APK at `APP_DOWNLOAD_URL` before enabling `APP_FORCE_UPDATE=true`; otherwise the required-update screen has no usable download link.

## Verification and limits

The API TypeScript check, production bundle build, focused API tests, and Argon2 runtime import were verified in the workspace. A Docker image build could not be run there because the Docker daemon is unavailable. Regenerate `CHIKONDI265-Dokploy.zip` from the current source before release; the ZIP must then be uploaded and built by Dokploy before the container image itself is verified.
