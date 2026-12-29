import { Router } from "express";
import {
  ChangeCurrentPasswordBody,
  MarkCurrentUserUnreadCategorySeenBody,
  MarkCurrentUserUnreadCategorySeenResponse,
  GetCurrentUserUnreadCountsResponse,
  RegisterCurrentUserPushTokenBody,
  RemoveCurrentUserPushTokenBody,
  SaveCurrentUserProfileBody,
  UploadCurrentUserPhotoBody,
} from "@workspace/api-zod";
import { ApiError } from "../../middleware/error-handler";
import { requireUser } from "../../middleware/require-user";
import {
  changeCurrentPassword,
  setCurrentProfileVisibility,
  softDeleteCurrentAccount,
} from "../../modules/accounts/service";
import {
  getCurrentUserProfile,
  saveCurrentUserProfile,
  uploadCurrentUserProfilePhoto,
} from "../../modules/profiles/service";
import { getCurrentUserPaymentHistory } from "../../modules/payments/service";
import { logger } from "../../lib/logger";
import {
  getUserUnreadCounts,
  markUserActivitySeen,
} from "../../modules/unread/service";
import {
  registerPushToken,
  unregisterPushToken,
} from "../../modules/push-notifications/service";

const router = Router();

router.use(requireUser);

router.put("/me/push-token", async (req, res, next) => {
  const parsed = RegisterCurrentUserPushTokenBody.safeParse(req.body);
  if (!parsed.success) {
    next(
      new ApiError(
        400,
        "BAD_REQUEST",
        "Push notification details are invalid.",
        collectFieldErrors(parsed.error.issues),
      ),
    );
    return;
  }

  try {
    await registerPushToken(
      res.locals.userId as string,
      parsed.data.expoPushToken,
      parsed.data.platform,
    );
    res.json({ registered: true });
  } catch (error) {
    next(error);
  }
});

router.delete("/me/push-token", async (req, res, next) => {
  const parsed = RemoveCurrentUserPushTokenBody.safeParse(req.body);
  if (!parsed.success) {
    next(
      new ApiError(
        400,
        "BAD_REQUEST",
        "Push notification details are invalid.",
        collectFieldErrors(parsed.error.issues),
      ),
    );
    return;
  }

  try {
    await unregisterPushToken(
      res.locals.userId as string,
      parsed.data.expoPushToken,
    );
    res.json({ removed: true });
  } catch (error) {
    next(error);
  }
});

router.post(
  "/me/photo",
  async (req, res) => {
    let base64: unknown;
    try {
      base64 = req.body?.base64;
      logger.info(
        {
          hasBase64: typeof base64 === "string",
          base64Length: typeof base64 === "string" ? base64.length : null,
          bodyKeys: Object.keys(req.body ?? {}),
        },
        "photo upload: request received",
      );

      const parsed = UploadCurrentUserPhotoBody.safeParse(req.body);
      if (!parsed.success) {
        throw new ApiError(
          400,
          "BAD_REQUEST",
          "Photo upload details are invalid.",
          collectFieldErrors(parsed.error.issues),
        );
      }
      const data = Buffer.from(parsed.data.base64, "base64");
      if (
        data.byteLength === 0 ||
        data.toString("base64") !== parsed.data.base64
      ) {
        throw new ApiError(400, "BAD_REQUEST", "The image data is invalid.", {
          base64: ["Send a valid Base64-encoded image."],
        });
      }

      const uploaded = await uploadCurrentUserProfilePhoto(
        res.locals.userId as string,
        data,
        parsed.data.mimeType,
      );
      res.status(200).json(uploaded);
    } catch (caughtError) {
      const err: {
        message?: string;
        stack?: string;
        name?: string;
        code?: string | number;
        cause?: unknown;
      } =
        caughtError && typeof caughtError === "object"
          ? (caughtError as {
              message?: string;
              stack?: string;
              name?: string;
              code?: string | number;
              cause?: unknown;
            })
          : new Error(String(caughtError));
      const redactImage = (value?: string) => {
        if (typeof value !== "string") return value;
        const exactImageRedacted =
          typeof base64 === "string" && base64.length > 0
            ? value.split(base64).join("[image data redacted]")
            : value;
        return exactImageRedacted.replace(
          /[A-Za-z0-9+/]{32,}={0,2}/g,
          "[base64 redacted]",
        );
      };
      const cause =
        err.cause && typeof err.cause === "object"
          ? (err.cause as {
              message?: string;
              code?: string | number;
              detail?: string;
              constraint?: string;
              table?: string;
              column?: string;
              severity?: string;
            })
          : null;

      logger.error(
        {
          err: {
            message: redactImage(err?.message),
            name: redactImage(err?.name),
            code:
              typeof err?.code === "string"
                ? redactImage(err.code)
                : err?.code,
            stack: redactImage(err?.stack),
            cause: cause
              ? {
                  message: redactImage(cause.message),
                  code:
                    typeof cause.code === "string"
                      ? redactImage(cause.code)
                      : cause.code,
                  detail: redactImage(cause.detail),
                  constraint: redactImage(cause.constraint),
                  table: redactImage(cause.table),
                  column: redactImage(cause.column),
                  severity: redactImage(cause.severity),
                }
              : null,
          },
        },
        "photo upload: FAILED (with cause)",
      );
      res.status(500).json({
        error: "upload_failed",
        message: err?.message,
      });
    }
  },
);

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

router.get("/me", async (_req, res, next) => {
  try {
    res.json({
      ...(await getCurrentUserProfile(res.locals.userId as string)),
      requiresPasswordChange:
        res.locals.requiresPasswordChange === true,
    });
  } catch (error) {
    next(error);
  }
});

router.get("/me/payment-history", async (_req, res, next) => {
  try {
    res.json(
      await getCurrentUserPaymentHistory(res.locals.userId as string),
    );
  } catch (error) {
    next(error);
  }
});

router.get("/me/unread", async (_req, res, next) => {
  try {
    const counts = await getUserUnreadCounts(res.locals.userId as string);
    res.json(GetCurrentUserUnreadCountsResponse.parse(counts));
  } catch (error) {
    next(error);
  }
});

router.post("/me/unread/seen", async (req, res, next) => {
  const parsed = MarkCurrentUserUnreadCategorySeenBody.safeParse(req.body);
  if (!parsed.success) {
    next(new ApiError(400, "BAD_REQUEST", "Unread category is invalid."));
    return;
  }

  try {
    await markUserActivitySeen(
      res.locals.userId as string,
      parsed.data.category,
    );
    res.json(MarkCurrentUserUnreadCategorySeenResponse.parse({ changed: true }));
  } catch (error) {
    next(error);
  }
});

router.put("/me/profile", async (req, res, next) => {
  const parsed = SaveCurrentUserProfileBody.safeParse(req.body);
  if (!parsed.success) {
    next(
      new ApiError(
        400,
        "BAD_REQUEST",
        "Profile data is invalid.",
        collectFieldErrors(parsed.error.issues),
      ),
    );
    return;
  }

  try {
    const profile = await saveCurrentUserProfile(
      res.locals.userId as string,
      parsed.data,
    );
    res.json(profile);
  } catch (error) {
    next(error);
  }
});

router.delete("/me", async (_req, res, next) => {
  try {
    res.json(
      await softDeleteCurrentAccount(res.locals.userId as string),
    );
  } catch (error) {
    next(error);
  }
});

router.post("/me/deactivate", async (_req, res, next) => {
  try {
    res.json(
      await setCurrentProfileVisibility(
        res.locals.userId as string,
        "paused",
      ),
    );
  } catch (error) {
    next(error);
  }
});

router.post("/me/activate", async (_req, res, next) => {
  try {
    res.json(
      await setCurrentProfileVisibility(
        res.locals.userId as string,
        "active",
      ),
    );
  } catch (error) {
    next(error);
  }
});

router.put("/me/password", async (req, res, next) => {
  const parsed = ChangeCurrentPasswordBody.safeParse(req.body);
  if (!parsed.success) {
    next(
      new ApiError(
        400,
        "BAD_REQUEST",
        "Password details are invalid.",
        collectFieldErrors(parsed.error.issues),
      ),
    );
    return;
  }

  try {
    await changeCurrentPassword(
      res.locals.userId as string,
      res.locals.authSessionTokenHash as string,
      parsed.data.currentPassword,
      parsed.data.newPassword,
    );
    res.json({ changed: true });
  } catch (error) {
    next(error);
  }
});

export default router;
