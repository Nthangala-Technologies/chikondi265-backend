const rawPort =
  process.env.PORT ??
  (process.env.NODE_ENV === "development" ? "3000" : "8080");
const port = Number(rawPort);

if (!Number.isInteger(port) || port < 1 || port > 65_535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

const configuredOrigins = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const replitDevelopmentOrigins =
  process.env.NODE_ENV === "development"
    ? [process.env.REPLIT_DEV_DOMAIN, process.env.REPLIT_EXPO_DEV_DOMAIN]
        .filter((domain): domain is string => Boolean(domain))
        .map((domain) => `https://${domain.replace(/^https?:\/\//, "")}`)
    : [];

const corsOrigins = [
  ...new Set([...configuredOrigins, ...replitDevelopmentOrigins]),
].map((origin) => {
    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error("CORS_ORIGINS must contain valid HTTP(S) origins.");
    }

    if (
      !["http:", "https:"].includes(parsed.protocol) ||
      parsed.origin !== origin
    ) {
      throw new Error("CORS_ORIGINS must contain valid HTTP(S) origins.");
    }

    return parsed.origin;
  });

const semanticVersionPattern = /^\d+\.\d+\.\d+$/;

function configuredVersion(name: string, fallback: string): string {
  const value = process.env[name]?.trim() || fallback;
  if (!semanticVersionPattern.test(value)) {
    throw new Error(`${name} must use the numeric major.minor.patch format.`);
  }
  return value;
}

const latestAppVersion = configuredVersion("APP_LATEST_VERSION", "1.0.0");
const minimumSupportedAppVersion = configuredVersion(
  "APP_MIN_SUPPORTED_VERSION",
  "1.0.0",
);
const versionParts = (version: string) => version.split(".").map(Number);
const [latestMajor, latestMinor, latestPatch] = versionParts(latestAppVersion);
const [minimumMajor, minimumMinor, minimumPatch] = versionParts(
  minimumSupportedAppVersion,
);
const minimumExceedsLatest =
  minimumMajor > latestMajor ||
  (minimumMajor === latestMajor && minimumMinor > latestMinor) ||
  (minimumMajor === latestMajor &&
    minimumMinor === latestMinor &&
    minimumPatch > latestPatch);
if (minimumExceedsLatest) {
  throw new Error("APP_MIN_SUPPORTED_VERSION cannot exceed APP_LATEST_VERSION.");
}
const appDownloadUrl = process.env.APP_DOWNLOAD_URL?.trim() ?? "";
const forceAppUpdate = process.env.APP_FORCE_UPDATE?.trim().toLowerCase();

if (forceAppUpdate && forceAppUpdate !== "true" && forceAppUpdate !== "false") {
  throw new Error("APP_FORCE_UPDATE must be true or false.");
}

if (appDownloadUrl) {
  let parsedDownloadUrl: URL;
  try {
    parsedDownloadUrl = new URL(appDownloadUrl);
  } catch {
    throw new Error("APP_DOWNLOAD_URL must be a valid HTTPS URL.");
  }
  if (parsedDownloadUrl.protocol !== "https:") {
    throw new Error("APP_DOWNLOAD_URL must be a valid HTTPS URL.");
  }
}

if (
  (forceAppUpdate === "true" || minimumSupportedAppVersion !== "1.0.0") &&
  !appDownloadUrl
) {
  throw new Error(
    "APP_DOWNLOAD_URL is required when forcing an update or raising the minimum version.",
  );
}

export const appVersionConfig = Object.freeze({
  latestVersion: latestAppVersion,
  minSupportedVersion: minimumSupportedAppVersion,
  downloadUrl: appDownloadUrl,
  forceUpdate: forceAppUpdate === "true",
});

export const runtimeConfig = Object.freeze({
  port,
  corsOrigins: Object.freeze(corsOrigins),
});

const replitPreviewOriginPattern =
  /^https:\/\/[a-z0-9-]+\.expo\.riker\.replit\.dev$/i;

export function isAllowedCorsOrigin(origin: string): boolean {
  return (
    runtimeConfig.corsOrigins.includes(origin) ||
    replitPreviewOriginPattern.test(origin)
  );
}
