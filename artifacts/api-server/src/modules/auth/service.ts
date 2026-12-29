import { createHash, randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, isNull, lte, or } from "drizzle-orm";
import type { RegisterProfileInput } from "@workspace/api-zod";
import {
  authSessionsTable,
  db,
  googleRegistrationChallengesTable,
  profilesTable,
  usersTable,
} from "@workspace/db";
import { ApiError } from "../../middleware/error-handler";
import { assertValidRegistrationPassword } from "./registration-validation";
import { isAtLeast18 } from "../profiles/age-policy";
import { defaultAvatarForGender } from "../profiles/avatars";
import { getOwnProfile } from "../profiles/repository";
import {
  createSessionToken,
  hashPassword,
  hashSessionToken,
  normalizeEmail,
  sessionExpiry,
  verifyPassword,
} from "./security";
import type { VerifiedGoogleIdentity } from "./google-identity";

export type RegisterAccountInput = {
  identifier: string;
  password: string;
  profile: RegisterProfileInput;
};

export type LoginAccountInput = {
  identifier: string;
  password: string;
};

export type GoogleProfileRequiredResponse = {
  needsProfile: true;
  email: string;
  firstName: string;
  lastName: string;
};

function normalizeIdentifier(value: string): { email: string | null; phone: string | null } {
  const identifier = value.trim();
  if (identifier.includes("@")) {
    const email = normalizeEmail(identifier);
    if (
      email.length <= 320 &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return { email, phone: null };
    }
  } else {
    const compactPhone = identifier.replace(/[\s()-]/g, "");
    const phone = compactPhone.startsWith("+265")
      ? compactPhone
      : compactPhone.startsWith("265")
        ? `+${compactPhone}`
        : compactPhone.startsWith("0")
          ? `+265${compactPhone.slice(1)}`
          : "";
    if (/^\+265\d{9}$/.test(phone)) {
      return { email: null, phone };
    }
  }

  throw new ApiError(
    400,
    "BAD_REQUEST",
    "Enter a valid email address or Malawi phone number.",
    { identifier: ["Enter a valid email address or Malawi phone number."] },
  );
}

function normalizeProfile(profile: RegisterProfileInput) {
  const firstName = profile.firstName.trim();
  const lastName = profile.lastName.trim();
  const fieldErrors: Record<string, string[]> = {};
  for (const [field, value] of [
    ["firstName", firstName],
    ["lastName", lastName],
  ] as const) {
    if (!value) fieldErrors[field] = [`${field === "firstName" ? "Name" : "Surname"} is required.`];
    else if (value.length > 50) {
      fieldErrors[field] = [`${field === "firstName" ? "Name" : "Surname"} must be 50 characters or fewer.`];
    } else if (/\d/.test(value)) {
      fieldErrors[field] = [`${field === "firstName" ? "Name" : "Surname"} cannot include numbers.`];
    }
  }
  if (Object.keys(fieldErrors).length > 0) {
    throw new ApiError(
      400,
      "BAD_REQUEST",
      "Enter a valid name and surname.",
      fieldErrors,
    );
  }

  return {
    displayName: `${firstName} ${lastName}`,
    birthDate: profile.birthDate,
    gender: profile.gender ?? null,
    city: profile.city.trim(),
    countryCode: profile.countryCode?.trim() ?? "MW",
    bio: profile.bio?.trim() ?? "",
    interests: (profile.interests ?? []).map((interest) => interest.trim()),
    intention: profile.intention.trim(),
  };
}

function createRegistrationUsername(firstName: string, lastName: string) {
  const slug = (value: string) =>
    value
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
  const name = [slug(firstName), slug(lastName)].filter(Boolean).join("_");
  const stem = (name || "user").slice(0, 23).replace(/_+$/g, "") || "user";
  return `${stem}_${randomUUID().replace(/-/g, "").slice(0, 6)}`;
}

function isEmailUniqueViolation(error: unknown): boolean {
  const visited = new Set<object>();
  let candidate: unknown = error;

  while (candidate && typeof candidate === "object" && !visited.has(candidate)) {
    visited.add(candidate);
    const databaseError = candidate as {
      code?: unknown;
      constraint?: unknown;
      cause?: unknown;
    };
    if (
      databaseError.code === "23505" &&
      databaseError.constraint === "users_email_unique"
    ) {
      return true;
    }
    candidate = databaseError.cause;
  }

  return false;
}

function isUsernameUniqueViolation(error: unknown): boolean {
  const visited = new Set<object>();
  let candidate: unknown = error;

  while (candidate && typeof candidate === "object" && !visited.has(candidate)) {
    visited.add(candidate);
    const databaseError = candidate as {
      code?: unknown;
      constraint?: unknown;
      cause?: unknown;
    };
    if (
      databaseError.code === "23505" &&
      databaseError.constraint === "profiles_username_unique"
    ) {
      return true;
    }
    candidate = databaseError.cause;
  }

  return false;
}

function isPhoneUniqueViolation(error: unknown): boolean {
  const visited = new Set<object>();
  let candidate: unknown = error;

  while (candidate && typeof candidate === "object" && !visited.has(candidate)) {
    visited.add(candidate);
    const databaseError = candidate as {
      code?: unknown;
      constraint?: unknown;
      cause?: unknown;
    };
    if (
      databaseError.code === "23505" &&
      databaseError.constraint === "users_phone_unique"
    ) {
      return true;
    }
    candidate = databaseError.cause;
  }

  return false;
}

async function saveSession(userId: string) {
  const token = createSessionToken();
  const tokenHash = hashSessionToken(token);
  const expiresAt = sessionExpiry();

  await db.insert(authSessionsTable).values({
    tokenHash,
    userId,
    expiresAt,
  });

  return { token, tokenHash, expiresAt };
}

export async function registerAccount(input: RegisterAccountInput) {
  assertValidRegistrationPassword(input.password);

  const { email, phone } = normalizeIdentifier(input.identifier);
  const passwordHash = await hashPassword(input.password);
  const profile = normalizeProfile(input.profile);

  if (!isAtLeast18(profile.birthDate)) {
    throw new ApiError(
      400,
      "BAD_REQUEST",
      "You must be at least 18 to create an account.",
    );
  }

  try {
    const result = await db.transaction(async (transaction) => {
      const [user] = await transaction
        .insert(usersTable)
        .values({
          authProvider: "password",
          authSubject: randomUUID(),
          email,
          phone,
          passwordHash,
        })
        .returning({
          id: usersTable.id,
          email: usersTable.email,
        });

      const [savedProfile] = await transaction
        .insert(profilesTable)
        .values({
          userId: user.id,
          ...profile,
          username: createRegistrationUsername(
            input.profile.firstName,
            input.profile.lastName,
          ),
        })
        .returning();

      const token = createSessionToken();
      const tokenHash = hashSessionToken(token);
      const expiresAt = sessionExpiry();
      await transaction.insert(authSessionsTable).values({
        tokenHash,
        userId: user.id,
        expiresAt,
      });

      return {
        token,
        expiresAt,
        userId: user.id,
        email: user.email,
        profile: {
          ...savedProfile,
          hasPhoto: false,
          photoId: defaultAvatarForGender(savedProfile.gender),
          photoUrl: null,
        },
        requiresPasswordChange: false,
      };
    });

    return result;
  } catch (error) {
    if (isEmailUniqueViolation(error)) {
      throw new ApiError(
        409,
        "CONFLICT",
        "An account with this email address already exists.",
        { identifier: ["An account with this email address already exists."] },
      );
    }
    if (isPhoneUniqueViolation(error)) {
      throw new ApiError(
        409,
        "CONFLICT",
        "An account with this phone number already exists.",
        { identifier: ["An account with this phone number already exists."] },
      );
    }
    if (isUsernameUniqueViolation(error)) {
      throw new ApiError(
        409,
        "CONFLICT",
        "A profile with this username already exists.",
        { username: ["Choose a different username."] },
      );
    }
    throw error;
  }
}

export async function signInWithGoogleIdentity(
  identity: VerifiedGoogleIdentity,
  profileInput?: RegisterProfileInput,
) {
  const email = normalizeEmail(identity.email);
  const googleAccountFields = {
    id: usersTable.id,
    email: usersTable.email,
    authProvider: usersTable.authProvider,
    authSubject: usersTable.authSubject,
    passwordHash: usersTable.passwordHash,
    status: usersTable.status,
    deletedAt: usersTable.deletedAt,
    mustChangePassword: usersTable.mustChangePassword,
  };

  const [linkedAccount] = await db
    .select(googleAccountFields)
    .from(usersTable)
    .where(
      and(
        eq(usersTable.authProvider, "google"),
        eq(usersTable.authSubject, identity.subject),
      ),
    )
    .limit(1);

  if (linkedAccount) {
    if (linkedAccount.status !== "active" || linkedAccount.deletedAt) {
      throw new ApiError(403, "FORBIDDEN", "This account is not available.");
    }
    const profile = await getOwnProfile(linkedAccount.id);
    const session = await saveSession(linkedAccount.id);
    return {
      token: session.token,
      expiresAt: session.expiresAt,
      userId: linkedAccount.id,
      email: linkedAccount.email,
      profile: profile ?? null,
      requiresPasswordChange: linkedAccount.mustChangePassword,
    };
  }

  const [emailAccount] = await db
    .select(googleAccountFields)
    .from(usersTable)
    .where(eq(usersTable.email, email))
    .limit(1);

  if (emailAccount) {
    if (emailAccount.status !== "active" || emailAccount.deletedAt) {
      throw new ApiError(403, "FORBIDDEN", "This account is not available.");
    }
    if (emailAccount.authProvider !== "password" || !emailAccount.passwordHash) {
      throw new ApiError(
        409,
        "CONFLICT",
        "This verified email is already linked to another sign-in method.",
      );
    }

    const [account] = await db
      .update(usersTable)
      .set({
        authProvider: "google",
        authSubject: identity.subject,
      })
      .where(
        and(
          eq(usersTable.id, emailAccount.id),
          eq(usersTable.authProvider, "password"),
        ),
      )
      .returning(googleAccountFields);

    if (!account) {
      throw new ApiError(
        409,
        "CONFLICT",
        "This account changed while Google sign-in was finishing. Please try again.",
      );
    }

    const profile = await getOwnProfile(account.id);
    const session = await saveSession(account.id);
    return {
      token: session.token,
      expiresAt: session.expiresAt,
      userId: account.id,
      email: account.email,
      profile: profile ?? null,
      requiresPasswordChange: account.mustChangePassword,
    };
  }

  if (!profileInput) {
    return {
      needsProfile: true,
      email,
      firstName: identity.givenName ?? "",
      lastName: identity.familyName ?? "",
    } satisfies GoogleProfileRequiredResponse;
  }

  const profile = normalizeProfile(profileInput);
  if (!isAtLeast18(profile.birthDate)) {
    throw new ApiError(
      400,
      "BAD_REQUEST",
      "You must be at least 18 to create an account.",
    );
  }

  try {
    return await db.transaction(async (transaction) => {
      const [user] = await transaction
        .insert(usersTable)
        .values({
          authProvider: "google",
          authSubject: identity.subject,
          email,
          phone: null,
          passwordHash: null,
        })
        .returning({
          id: usersTable.id,
          email: usersTable.email,
        });

      const [savedProfile] = await transaction
        .insert(profilesTable)
        .values({
          userId: user.id,
          ...profile,
          username: createRegistrationUsername(
            profileInput.firstName,
            profileInput.lastName,
          ),
        })
        .returning();

      const token = createSessionToken();
      const tokenHash = hashSessionToken(token);
      const expiresAt = sessionExpiry();
      await transaction.insert(authSessionsTable).values({
        tokenHash,
        userId: user.id,
        expiresAt,
      });

      return {
        token,
        expiresAt,
        userId: user.id,
        email: user.email,
        profile: {
          ...savedProfile,
          hasPhoto: false,
          photoId: defaultAvatarForGender(savedProfile.gender),
          photoUrl: null,
        },
        requiresPasswordChange: false,
      };
    });
  } catch (error) {
    if (isEmailUniqueViolation(error)) {
      throw new ApiError(
        409,
        "CONFLICT",
        "This email was used to create another account. Sign in again to link it.",
      );
    }
    if (isUsernameUniqueViolation(error)) {
      throw new ApiError(
        409,
        "CONFLICT",
        "A profile with this username already exists.",
        { username: ["Choose a different username."] },
      );
    }
    throw error;
  }
}

function hashGoogleRegistrationToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createGoogleRegistrationChallenge(
  identity: VerifiedGoogleIdentity,
): Promise<string> {
  const now = new Date();
  const registrationToken = randomBytes(32).toString("base64url");
  await db
    .delete(googleRegistrationChallengesTable)
    .where(lte(googleRegistrationChallengesTable.expiresAt, now));
  await db.insert(googleRegistrationChallengesTable).values({
    tokenHash: hashGoogleRegistrationToken(registrationToken),
    googleSubject: identity.subject,
    email: identity.email,
    firstName: identity.givenName,
    lastName: identity.familyName,
    expiresAt: new Date(now.getTime() + 5 * 60 * 1000),
  });
  return registrationToken;
}

export async function completeGoogleRegistration(
  registrationToken: string,
  profileInput: RegisterProfileInput,
) {
  const profile = normalizeProfile(profileInput);
  if (!isAtLeast18(profile.birthDate)) {
    throw new ApiError(
      400,
      "BAD_REQUEST",
      "You must be at least 18 to create an account.",
    );
  }

  const tokenHash = hashGoogleRegistrationToken(registrationToken);
  const now = new Date();
  try {
    return await db.transaction(async (transaction) => {
      const [challenge] = await transaction
        .select()
        .from(googleRegistrationChallengesTable)
        .where(
          and(
            eq(googleRegistrationChallengesTable.tokenHash, tokenHash),
            gt(googleRegistrationChallengesTable.expiresAt, now),
          ),
        )
        .for("update")
        .limit(1);
      if (!challenge) {
        throw new ApiError(
          401,
          "UNAUTHENTICATED",
          "Google sign-in expired. Please choose your account again.",
        );
      }

      const [existingAccount] = await transaction
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(
          or(
            eq(usersTable.email, challenge.email),
            and(
              eq(usersTable.authProvider, "google"),
              eq(usersTable.authSubject, challenge.googleSubject),
            ),
          ),
        )
        .limit(1);
      if (existingAccount) {
        throw new ApiError(
          409,
          "CONFLICT",
          "This Google sign-in changed while your profile was being completed. Please start again.",
        );
      }

      const [user] = await transaction
        .insert(usersTable)
        .values({
          authProvider: "google",
          authSubject: challenge.googleSubject,
          email: challenge.email,
          phone: null,
          passwordHash: null,
        })
        .returning({ id: usersTable.id, email: usersTable.email });
      const [savedProfile] = await transaction
        .insert(profilesTable)
        .values({
          userId: user.id,
          ...profile,
          username: createRegistrationUsername(
            profileInput.firstName,
            profileInput.lastName,
          ),
        })
        .returning();

      const token = createSessionToken();
      const sessionTokenHash = hashSessionToken(token);
      const expiresAt = sessionExpiry();
      await transaction.insert(authSessionsTable).values({
        tokenHash: sessionTokenHash,
        userId: user.id,
        expiresAt,
      });
      await transaction
        .delete(googleRegistrationChallengesTable)
        .where(eq(googleRegistrationChallengesTable.tokenHash, tokenHash));

      return {
        token,
        expiresAt,
        userId: user.id,
        email: user.email,
        profile: {
          ...savedProfile,
          hasPhoto: false,
          photoId: defaultAvatarForGender(savedProfile.gender),
          photoUrl: null,
        },
        requiresPasswordChange: false,
      };
    });
  } catch (error) {
    if (isEmailUniqueViolation(error)) {
      throw new ApiError(
        409,
        "CONFLICT",
        "This email is already used by an account. Sign in again to link it.",
      );
    }
    if (isUsernameUniqueViolation(error)) {
      throw new ApiError(
        409,
        "CONFLICT",
        "A profile with this username already exists.",
        { username: ["Choose a different username."] },
      );
    }
    throw error;
  }
}

export async function loginAccount(input: LoginAccountInput) {
  const identifier = normalizeIdentifier(input.identifier);
  const query = db
    .select({
      id: usersTable.id,
      email: usersTable.email,
      passwordHash: usersTable.passwordHash,
      mustChangePassword: usersTable.mustChangePassword,
      tempPasswordExpiresAt: usersTable.tempPasswordExpiresAt,
      status: usersTable.status,
      deletedAt: usersTable.deletedAt,
    })
    .from(usersTable);
  const accounts = identifier.email
    ? await query.where(eq(usersTable.email, identifier.email)).limit(1)
    : await query.where(eq(usersTable.phone, identifier.phone!)).limit(1);
  const [account] = accounts;

  const passwordMatches = await verifyPassword(
    input.password,
    account?.passwordHash ?? null,
  );

  if (!account || !account.passwordHash || !passwordMatches) {
    throw new ApiError(
      401,
      "UNAUTHENTICATED",
      "Email or phone number and password do not match.",
    );
  }

  if (account.status !== "active" || account.deletedAt) {
    throw new ApiError(403, "FORBIDDEN", "This account is not available.");
  }

  if (
    account.mustChangePassword &&
    account.tempPasswordExpiresAt &&
    account.tempPasswordExpiresAt.getTime() <= Date.now()
  ) {
    throw new ApiError(
      401,
      "UNAUTHENTICATED",
      "Temporary password expired — contact support",
    );
  }

  const profile = await getOwnProfile(account.id);
  const session = await saveSession(account.id);

  return {
    token: session.token,
    expiresAt: session.expiresAt,
    userId: account.id,
    email: account.email,
    profile: profile ?? null,
    requiresPasswordChange: account.mustChangePassword,
  };
}

export async function resolveSession(tokenHash: string) {
  const [session] = await db
    .select({
      userId: usersTable.id,
      status: usersTable.status,
      deletedAt: usersTable.deletedAt,
      mustChangePassword: usersTable.mustChangePassword,
      tempPasswordExpiresAt: usersTable.tempPasswordExpiresAt,
    })
    .from(authSessionsTable)
    .innerJoin(usersTable, eq(authSessionsTable.userId, usersTable.id))
    .where(
      and(
        eq(authSessionsTable.tokenHash, tokenHash),
        gt(authSessionsTable.expiresAt, new Date()),
        isNull(authSessionsTable.revokedAt),
      ),
    )
    .limit(1);

  return session ?? null;
}

export async function revokeSession(tokenHash: string): Promise<void> {
  await db
    .update(authSessionsTable)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(authSessionsTable.tokenHash, tokenHash),
        isNull(authSessionsTable.revokedAt),
      ),
    );
}
