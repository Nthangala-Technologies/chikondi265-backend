import { createHash } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import {
  db,
  profilesTable,
  pushTokensTable,
} from "@workspace/db";
import { logger } from "../../lib/logger";

type PushPlatform = "ios" | "android";

function hashPushToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function isGenderSet(gender: string | null | undefined): boolean {
  return gender === "male" || gender === "female";
}

export async function sendExpoGenderReminder(
  expoPushToken: string,
  fetcher: typeof fetch = fetch,
): Promise<"accepted" | "device-not-registered"> {
  const response = await fetcher("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Accept-Encoding": "gzip, deflate",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      to: expoPushToken,
      title: "Complete your profile",
      body: "Choose Male or Female in Edit Profile so your profile can appear to others.",
      data: { type: "gender-required" },
      channelId: "default",
      sound: null,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`Expo push service returned HTTP ${response.status}.`);
  }

  const payload = (await response.json()) as {
    data?:
      | { status?: string; details?: { error?: string } }
      | Array<{ status?: string; details?: { error?: string } }>;
  };
  const ticket = Array.isArray(payload.data)
    ? payload.data[0]
    : payload.data;
  if (ticket?.status === "ok") return "accepted";
  if (ticket?.details?.error === "DeviceNotRegistered") {
    return "device-not-registered";
  }
  throw new Error("Expo push service did not accept the gender reminder.");
}

async function sendGenderReminder(
  userId: string,
  tokenHash: string,
) {
  const [profile] = await db
    .select({ gender: profilesTable.gender })
    .from(profilesTable)
    .where(eq(profilesTable.userId, userId))
    .limit(1);
  if (!profile || isGenderSet(profile.gender)) return;

  const sentAt = new Date();
  const [claimed] = await db
    .update(pushTokensTable)
    .set({ genderReminderSentAt: sentAt, updatedAt: sentAt })
    .where(
      and(
        eq(pushTokensTable.tokenHash, tokenHash),
        eq(pushTokensTable.userId, userId),
        isNull(pushTokensTable.genderReminderSentAt),
      ),
    )
    .returning({ token: pushTokensTable.expoPushToken });
  if (!claimed) return;

  try {
    const result = await sendExpoGenderReminder(claimed.token);
    if (result === "device-not-registered") {
      await db
        .delete(pushTokensTable)
        .where(eq(pushTokensTable.tokenHash, tokenHash));
    }
  } catch (error) {
    await db
      .update(pushTokensTable)
      .set({ genderReminderSentAt: null, updatedAt: new Date() })
      .where(eq(pushTokensTable.tokenHash, tokenHash));
    logger.warn(
      {
        userId,
        errorName: error instanceof Error ? error.name : "UnknownError",
      },
      "Could not send the missing-gender push reminder",
    );
  }
}

export async function registerPushToken(
  userId: string,
  expoPushToken: string,
  platform: PushPlatform,
) {
  const tokenHash = hashPushToken(expoPushToken);
  const [existing] = await db
    .select({
      userId: pushTokensTable.userId,
      genderReminderSentAt: pushTokensTable.genderReminderSentAt,
    })
    .from(pushTokensTable)
    .where(eq(pushTokensTable.tokenHash, tokenHash))
    .limit(1);

  await db
    .insert(pushTokensTable)
    .values({
      tokenHash,
      expoPushToken,
      userId,
      platform,
      genderReminderSentAt:
        existing?.userId === userId ? existing.genderReminderSentAt : null,
    })
    .onConflictDoUpdate({
      target: pushTokensTable.tokenHash,
      set: {
        expoPushToken,
        userId,
        platform,
        genderReminderSentAt:
          existing?.userId === userId ? existing.genderReminderSentAt : null,
        updatedAt: new Date(),
      },
    });

  await sendGenderReminder(userId, tokenHash);
}

export async function unregisterPushToken(
  userId: string,
  expoPushToken: string,
) {
  await db
    .delete(pushTokensTable)
    .where(
      and(
        eq(pushTokensTable.tokenHash, hashPushToken(expoPushToken)),
        eq(pushTokensTable.userId, userId),
      ),
    );
}

export async function notifyMissingGender(
  userId: string,
  resetPriorReminder = false,
) {
  try {
    if (resetPriorReminder) {
      await db
        .update(pushTokensTable)
        .set({ genderReminderSentAt: null, updatedAt: new Date() })
        .where(eq(pushTokensTable.userId, userId));
    }

    const tokens = await db
      .select({
        tokenHash: pushTokensTable.tokenHash,
        expoPushToken: pushTokensTable.expoPushToken,
      })
      .from(pushTokensTable)
      .where(
        and(
          eq(pushTokensTable.userId, userId),
          isNull(pushTokensTable.genderReminderSentAt),
        ),
      );
    await Promise.all(
      tokens.map((token) =>
        sendGenderReminder(userId, token.tokenHash),
      ),
    );
  } catch (error) {
    logger.warn(
      {
        userId,
        errorName: error instanceof Error ? error.name : "UnknownError",
      },
      "Could not queue missing-gender push reminders",
    );
  }
}
