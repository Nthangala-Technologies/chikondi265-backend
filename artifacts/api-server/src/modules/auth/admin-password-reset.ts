import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import {
  generateTemporaryPassword,
  hashPassword,
  normalizeEmail,
} from "./security";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeResetPhone(value: string): string | null {
  const compact = value.replace(/[\s()-]/g, "");
  const phone = compact.startsWith("+265")
    ? compact
    : compact.startsWith("265")
      ? `+${compact}`
      : compact.startsWith("0")
        ? `+265${compact.slice(1)}`
        : "";
  return /^\+265\d{9}$/.test(phone) ? phone : null;
}

function resetIdentifierCondition(identifier: string) {
  const value = identifier.trim();
  if (uuidPattern.test(value)) return eq(usersTable.id, value);
  if (value.includes("@")) {
    const email = normalizeEmail(value);
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 320) {
      return eq(usersTable.email, email);
    }
  } else {
    const phone = normalizeResetPhone(value);
    if (phone) return eq(usersTable.phone, phone);
  }
  throw new Error("Enter a valid user ID, email address, or Malawi phone number.");
}

export async function resetPasswordByIdentifier(identifier: string) {
  const [account] = await db
    .select({
      id: usersTable.id,
      email: usersTable.email,
      phone: usersTable.phone,
      authProvider: usersTable.authProvider,
      passwordHash: usersTable.passwordHash,
    })
    .from(usersTable)
    .where(resetIdentifierCondition(identifier))
    .limit(1);

  if (!account) {
    throw new Error("No account matched the supplied identifier.");
  }
  if (!account.passwordHash) {
    throw new Error("This account does not use password sign-in.");
  }

  const temporaryPassword = generateTemporaryPassword();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const passwordHash = await hashPassword(temporaryPassword);

  const [updated] = await db
    .update(usersTable)
    .set({
      passwordHash,
      mustChangePassword: true,
      tempPasswordExpiresAt: expiresAt,
    })
    .where(eq(usersTable.id, account.id))
    .returning({ id: usersTable.id });

  if (!updated) {
    throw new Error("The account changed before the reset could be completed.");
  }

  return {
    userId: account.id,
    email: account.email,
    phone: account.phone,
    temporaryPassword,
    expiresAt,
  };
}
