import { Router, type IRouter } from "express";
import { rateLimit } from "express-rate-limit";
import {
  GoogleSignInBody,
  LoginAccountBody,
  RegisterAccountBody,
} from "@workspace/api-zod";
import { ApiError } from "../../middleware/error-handler";
import { requireUser } from "../../middleware/require-user";
import {
  loginAccount,
  registerAccount,
  revokeSession,
  signInWithGoogleIdentity,
} from "../../modules/auth/service";
import { verifyGoogleIdToken } from "../../modules/auth/google-identity";

const router: IRouter = Router();

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler(req, res) {
    res.status(429).json({
      error: {
        code: "RATE_LIMITED",
        message: "Too many sign-in attempts. Try again later.",
        requestId: String(req.id ?? ""),
      },
    });
  },
});

function collectFieldErrors(
  issues: readonly { path: readonly (string | number)[]; message: string }[],
) {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of issues) {
    const field = issue.path.length
      ? issue.path.map(String).join(".")
      : "_form";
    (fieldErrors[field] ??= []).push(issue.message);
  }
  return fieldErrors;
}

function normalizeLegacyAuthBody(body: unknown, registering: boolean): unknown {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body;
  const normalized = { ...(body as Record<string, unknown>) };
  if (
    typeof normalized.identifier !== "string" &&
    typeof normalized.email === "string"
  ) {
    normalized.identifier = normalized.email;
  }
  delete normalized.email;

  if (
    registering &&
    normalized.profile &&
    typeof normalized.profile === "object" &&
    !Array.isArray(normalized.profile)
  ) {
    const profile = {
      ...(normalized.profile as Record<string, unknown>),
    };
    if (
      typeof profile.displayName === "string" &&
      typeof profile.firstName !== "string" &&
      typeof profile.lastName !== "string"
    ) {
      const [firstName = "", ...remaining] = profile.displayName.trim().split(/\s+/);
      profile.firstName = firstName;
      profile.lastName = remaining.join(" ");
    }
    delete profile.displayName;
    normalized.profile = profile;
  }

  return normalized;
}

router.post("/auth/register", authRateLimit, async (req, res, next) => {
  const parsed = RegisterAccountBody.safeParse(
    normalizeLegacyAuthBody(req.body, true),
  );
  if (!parsed.success) {
    next(
      new ApiError(
        400,
        "BAD_REQUEST",
        "Registration details are invalid.",
        collectFieldErrors(parsed.error.issues),
      ),
    );
    return;
  }

  try {
    res.status(201).json(await registerAccount(parsed.data));
  } catch (error) {
    next(error);
  }
});

router.post("/auth/login", authRateLimit, async (req, res, next) => {
  const parsed = LoginAccountBody.safeParse(
    normalizeLegacyAuthBody(req.body, false),
  );
  if (!parsed.success) {
    next(new ApiError(400, "BAD_REQUEST", "Email or password is invalid."));
    return;
  }

  try {
    res.json(await loginAccount(parsed.data));
  } catch (error) {
    next(error);
  }
});

router.post("/auth/google", authRateLimit, async (req, res, next) => {
  const parsed = GoogleSignInBody.safeParse(req.body);
  if (!parsed.success) {
    next(
      new ApiError(
        400,
        "BAD_REQUEST",
        "Google sign-in details are invalid.",
        collectFieldErrors(parsed.error.issues),
      ),
    );
    return;
  }

  try {
    const identity = await verifyGoogleIdToken(
      parsed.data.idToken,
      parsed.data.nonce,
    );
    res.json(await signInWithGoogleIdentity(identity, parsed.data.profile));
  } catch (error) {
    next(error);
  }
});

router.post("/auth/logout", requireUser, async (_req, res, next) => {
  try {
    const tokenHash = res.locals.authSessionTokenHash as string;
    await revokeSession(tokenHash);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

export default router;
