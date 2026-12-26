import type { Request, RequestHandler } from "express";
import { hashSessionToken } from "../modules/auth/security";
import { resolveSession } from "../modules/auth/service";
import { ApiError } from "./error-handler";

type ForcedPasswordSession = {
  userId: string;
  status: string;
  deletedAt: Date | null;
  mustChangePassword?: boolean;
  tempPasswordExpiresAt?: Date | null;
};

export interface PasswordChangeSessionProvider {
  resolveSession(tokenHash: string): Promise<ForcedPasswordSession | null>;
}

function readBearerToken(req: Request): string | null {
  const match = /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(
    req.header("authorization") ?? "",
  );
  return match?.[1] ?? null;
}

function isAllowedDuringForcedChange(method: string, path: string): boolean {
  return (
    (method === "GET" && path === "/v1/me") ||
    (method === "PUT" && path === "/v1/me/password") ||
    (method === "POST" && path === "/v1/auth/logout")
  );
}

export function createRequirePasswordChange(
  sessionProvider: PasswordChangeSessionProvider,
): RequestHandler {
  return async (req, res, next): Promise<void> => {
    try {
      const token = readBearerToken(req);
      if (!token) {
        next();
        return;
      }

      const session = await sessionProvider.resolveSession(
        hashSessionToken(token),
      );
      if (
        !session ||
        session.status !== "active" ||
        session.deletedAt ||
        session.mustChangePassword !== true
      ) {
        next();
        return;
      }

      res.locals.authSession = { ...session, tokenHash: hashSessionToken(token) };
      const path = req.path.replace(/\/+$/, "") || "/";
      if (req.method === "POST" && path === "/v1/auth/logout") {
        next();
        return;
      }

      if (
        session.tempPasswordExpiresAt &&
        session.tempPasswordExpiresAt.getTime() <= Date.now()
      ) {
        next(
          new ApiError(
            403,
            "FORBIDDEN",
            "Temporary password expired — contact support",
          ),
        );
        return;
      }

      if (isAllowedDuringForcedChange(req.method, path)) {
        next();
        return;
      }

      next(
        new ApiError(
          403,
          "FORBIDDEN",
          "Please set a new password before continuing.",
        ),
      );
    } catch (error) {
      next(error);
    }
  };
}

export const requirePasswordChange = createRequirePasswordChange({
  resolveSession,
});
