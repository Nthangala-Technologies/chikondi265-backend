import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { usersTable } from "./users";

export const pushTokensTable = pgTable("push_tokens", {
  tokenHash: text("token_hash").primaryKey(),
  expoPushToken: text("expo_push_token").notNull().unique(),
  userId: uuid("user_id")
    .notNull()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(),
  genderReminderSentAt: timestamp("gender_reminder_sent_at", {
    withTimezone: true,
  }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
}, (table) => [
  index("push_tokens_user_id_idx").on(table.userId),
  check(
    "push_tokens_platform_check",
    sql`${table.platform} in ('ios', 'android')`,
  ),
]);
