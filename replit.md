# CHIKONDI265

A Malawi-first dating app with an Expo mobile client and an Express API.

## Run & Operate

- Start `artifacts/api-server: API Server` and `artifacts/kupeza-wachikondi-mobile: expo` from the Replit workflows.
- The API listens on the workflow-provided `PORT` (8080 in this workspace) and binds to `0.0.0.0`.
- `pnpm --filter @workspace/api-server run dev` — build and run the API server
- `pnpm --filter @workspace/kupeza-wachikondi-mobile run dev` — start the Expo development server
- `pnpm --filter @workspace/api-server run typecheck` — check the API server
- `pnpm --filter @workspace/kupeza-wachikondi-mobile run typecheck` — check the Expo app
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- Required server env: `DATABASE_URL` — PostgreSQL connection string, provided through Replit Secrets
- Optional server env: `SAFETY_MODERATOR_USER_IDS` — comma-separated user UUID allowlist for private chat-attachment review; an empty or invalid list denies moderator access and disables new chat uploads with HTTP 503
- Google sign-in configuration: set API `GOOGLE_OAUTH_CLIENT_IDS` to the comma-separated Google OAuth client IDs accepted as ID-token audiences, plus `GOOGLE_OAUTH_WEB_CLIENT_ID` and secret `GOOGLE_OAUTH_WEB_CLIENT_SECRET` for Android server-code exchange. Set mobile `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`; iOS also needs `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` and an iOS bundle ID client. The client IDs are public identifiers. See `GOOGLE_SIGN_IN.md`.
- Push reminders: set mobile `EXPO_PUBLIC_EAS_PROJECT_ID` to the Expo project UUID and configure that Expo project with platform push credentials. The in-app profile notice works without push credentials; remote push requires an installed native app and user permission.
- Password-reset and general support links use `EXPO_PUBLIC_SUPPORT_WHATSAPP`. Email support remains disabled until the owner supplies an email; missing or invalid WhatsApp settings disable the link and show an unavailable message.
- Admin-assisted resets use the private CLI only: `pnpm --filter @workspace/api-server run reset-password -- --confirm <email-or-phone-or-userId>`. Use `--production` to select `CHIKONDI_PROD_DATABASE_URL`; verify the database target and backup before any production operation.
- Development API requests use the workflow-injected `EXPO_PUBLIC_DEV_API_BASE`. Production APKs use `EXPO_PUBLIC_API_BASE_URL`, currently `https://chikondi265-chikondi265-dfwtab-894778-102-202-46-218.sslip.io`.
- Development API CORS allows only the injected Replit development and Expo preview origins plus any explicit `CORS_ORIGINS`.

The Expo sign-in flow and API health check use the live server. Profile activity remains local and does not sync; do not present local demo activity or simulated checkout as production data or a real payment.

## Dokploy backend package

- The Dokploy source bundle is `generated-artifacts/CHIKONDI265-Dokploy.zip`; its root contains the API Docker build context and `DOKPLOY_DEPLOY.md`.
- In Dokploy, create an **Application** and upload the ZIP (not a Docker Compose project). Use the root `Dockerfile` and container port `8080`.
- Canonical production API base URL: `https://chikondi265-chikondi265-dfwtab-894778-102-202-46-218.sslip.io`. This API URL is not a browser CORS origin; set `CORS_ORIGINS` only to actual browser-client origins.
- Required runtime setting: `DATABASE_URL`, configured as a secret in Dokploy and reachable from the container. No secret is included in the ZIP.
- `GET /api/healthz` checks process liveness. `GET /api/readyz` checks PostgreSQL connectivity with `SELECT 1`; neither confirms that all application tables or signed-in flows work.
- The ZIP is not deployed automatically. Do not run database migrations against production without confirming the target and a recoverable backup.
- Workspace verification: the extracted ZIP passed frozen-lockfile install, API typecheck/build, and 8 API tests. Its production-layout smoke test returned HTTP 200 from `/api/healthz`; `/api/readyz` returned the expected HTTP 503 with an intentionally unreachable local test database. The Replit API workflow returned HTTP 200 from both health and readiness. A Docker image build could not be tested because this workspace has no Docker daemon.

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

_Populate as you build — short repo map plus pointers to the source-of-truth file for DB schema, API contracts, theme files, etc._

## Architecture decisions

_Populate as you build — non-obvious choices a reader couldn't infer from the code (3-5 bullets)._

## Product

_Describe the high-level user-facing capabilities of this app once they exist._

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
