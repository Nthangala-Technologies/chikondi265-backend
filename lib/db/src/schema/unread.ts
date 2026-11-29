import {
  index,
  pgTable,
  primaryKey,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { connectionsTable } from "./matching";
import { usersTable } from "./users";

export const userActivityReadsTable = pgTable("user_activity_reads", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => usersTable.id, { onDelete: "cascade" }),
  likesLastSeenAt: timestamp("likes_last_seen_at", { withTimezone: true }),
  matchesLastSeenAt: timestamp("matches_last_seen_at", { withTimezone: true }),
});

export const connectionReadMarkersTable = pgTable(
  "connection_read_markers",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => connectionsTable.id, { onDelete: "cascade" }),
    lastReadAt: timestamp("last_read_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: "connection_read_markers_pkey",
      columns: [table.userId, table.connectionId],
    }),
    index("connection_read_markers_connection_id_idx").on(table.connectionId),
  ],
);

export const conversationMembersTable = pgTable(
  "conversation_members",
  {
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => connectionsTable.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    lastReadAt: timestamp("last_read_at", { withTimezone: true }),
  },
  (table) => [
    primaryKey({
      name: "conversation_members_pkey",
      columns: [table.connectionId, table.userId],
    }),
    index("conversation_members_user_id_idx").on(table.userId),
  ],
);
