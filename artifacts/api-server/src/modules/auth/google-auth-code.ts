import { ApiError } from "../../middleware/error-handler";

type GoogleTokenResponse = {
  id_token?: unknown;
};

type ExchangeOptions = {
  clientId?: string;
  clientSecret?: string;
  fetcher?: typeof fetch;
};

export async function exchangeGoogleServerAuthCode(
  serverAuthCode: string,
  options: ExchangeOptions = {},
): Promise<string> {
  const clientId =
    options.clientId ?? process.env.GOOGLE_OAUTH_WEB_CLIENT_ID?.trim();
  const clientSecret =
    options.clientSecret ?? process.env.GOOGLE_OAUTH_WEB_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new ApiError(
      503,
      "SERVICE_UNAVAILABLE",
      "Google sign-in is not configured on this server.",
    );
  }

  const body = new URLSearchParams({
    code: serverAuthCode,
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: "authorization_code",
    redirect_uri: "",
  });

  let response: Response;
  try {
    response = await (options.fetcher ?? fetch)(
      "https://oauth2.googleapis.com/token",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
        signal: AbortSignal.timeout(10_000),
      },
    );
  } catch {
    throw new ApiError(
      503,
      "SERVICE_UNAVAILABLE",
      "Google sign-in is temporarily unavailable. Please try again.",
    );
  }

  if (!response.ok) {
    let googleError: unknown;
    try {
      googleError = (await response.clone().json()) as { error?: unknown };
    } catch {
      googleError = undefined;
    }
    const isExpiredCode =
      response.status === 400 &&
      typeof googleError === "object" &&
      googleError !== null &&
      "error" in googleError &&
      googleError.error === "invalid_grant";
    throw new ApiError(
      isExpiredCode ? 401 : 503,
      isExpiredCode ? "UNAUTHENTICATED" : "SERVICE_UNAVAILABLE",
      isExpiredCode
        ? "Google sign-in expired. Please choose your account again."
        : "Google sign-in is temporarily unavailable. Please try again.",
    );
  }

  let tokenResponse: GoogleTokenResponse;
  try {
    tokenResponse = (await response.json()) as GoogleTokenResponse;
  } catch {
    throw new ApiError(
      503,
      "SERVICE_UNAVAILABLE",
      "Google sign-in returned an invalid response. Please try again.",
    );
  }

  if (typeof tokenResponse.id_token !== "string" || !tokenResponse.id_token) {
    throw new ApiError(
      503,
      "SERVICE_UNAVAILABLE",
      "Google sign-in did not return a verified identity token.",
    );
  }

  return tokenResponse.id_token;
}
