import { createInsertSchema } from "drizzle-zod";
import { sql } from "drizzle-orm";
import {
  check,
  boolean,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export const usersTable = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    authProvider: text("auth_provider").notNull(),
    authSubject: text("auth_subject").notNull(),
    email: varchar("email", { length: 320 }),
    phone: varchar("phone", { length: 16 }),
    passwordHash: text("password_hash"),
    mustChangePassword: boolean("must_change_password")
      .notNull()
      .default(false),
    tempPasswordExpiresAt: timestamp("temp_password_expires_at", {
      withTimezone: true,
    }),
    status: text("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    unique("users_auth_provider_auth_subject_unique").on(
      table.authProvider,
      table.authSubject,
    ),
    unique("users_email_unique").on(table.email),
    unique("users_phone_unique").on(table.phone),
    check(
      "users_password_auth_fields_check",
      sql`${table.authProvider} <> 'password' OR ((${table.email} IS NOT NULL OR ${table.phone} IS NOT NULL) AND ${table.passwordHash} IS NOT NULL)`,
    ),
    check(
      "users_status_check",
      sql`${table.status} in ('active', 'suspended', 'deleted')`,
    ),
  ],
);

export const insertUserSchema = createInsertSchema(usersTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof usersTable.$inferSelect;
