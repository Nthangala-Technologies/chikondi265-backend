import { createRemoteJWKSet, jwtVerify } from "jose";
import { ApiError } from "../../middleware/error-handler";

const googleIssuers = ["https://accounts.google.com", "accounts.google.com"];
const googleJwks = createRemoteJWKSet(
  new URL("https://www.googleapis.com/oauth2/v3/certs"),
);

export type VerifiedGoogleIdentity = {
  subject: string;
  email: string;
  givenName: string | null;
  familyName: string | null;
};

type VerificationOptions = {
  audiences?: string[];
  keySet?: Parameters<typeof jwtVerify>[1];
};

function configuredGoogleAudiences(): string[] {
  return (process.env.GOOGLE_OAUTH_CLIENT_IDS ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

export async function verifyGoogleIdToken(
  idToken: string,
  expectedNonce: string | null,
  options: VerificationOptions = {},
): Promise<VerifiedGoogleIdentity> {
  const audiences = options.audiences ?? configuredGoogleAudiences();
  if (audiences.length === 0) {
    throw new ApiError(
      503,
      "SERVICE_UNAVAILABLE",
      "Google sign-in is not configured on this server.",
    );
  }

  let payload;
  try {
    ({ payload } = await jwtVerify(idToken, options.keySet ?? googleJwks, {
      issuer: googleIssuers,
      audience: audiences,
      algorithms: ["RS256"],
      requiredClaims: ["exp", "iat", "sub"],
    }));
  } catch {
    throw new ApiError(
      401,
      "UNAUTHENTICATED",
      "Google could not verify this sign-in. Please try again.",
    );
  }

  const email =
    typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
  const subject = typeof payload.sub === "string" ? payload.sub.trim() : "";
  const authorizedParty =
    typeof payload.azp === "string" ? payload.azp : undefined;
  if (
    !subject ||
    !email ||
    email.length > 320 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    payload.email_verified !== true ||
    (expectedNonce !== null && payload.nonce !== expectedNonce) ||
    (authorizedParty !== undefined && !audiences.includes(authorizedParty))
  ) {
    throw new ApiError(
      401,
      "UNAUTHENTICATED",
      "Google must return a verified email for this sign-in.",
    );
  }

  return {
    subject,
    email,
    givenName:
      typeof payload.given_name === "string"
        ? payload.given_name.trim().slice(0, 50)
        : null,
    familyName:
      typeof payload.family_name === "string"
        ? payload.family_name.trim().slice(0, 50)
        : null,
  };
}
