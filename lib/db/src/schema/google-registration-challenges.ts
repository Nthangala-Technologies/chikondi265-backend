import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const googleRegistrationChallengesTable = pgTable(
  "google_registration_challenges",
  {
    tokenHash: text("token_hash").primaryKey(),
    googleSubject: text("google_subject").notNull(),
    email: text("email").notNull(),
    firstName: text("first_name"),
    lastName: text("last_name"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("google_registration_challenges_expires_at_idx").on(table.expiresAt),
  ],
);
