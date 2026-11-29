CREATE TABLE "conversation_members" (
	"connection_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"last_read_at" timestamp with time zone,
	CONSTRAINT "conversation_members_pkey" PRIMARY KEY("connection_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "last_seen_likes_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "profiles" ADD COLUMN "last_seen_matches_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "conversation_members" ADD CONSTRAINT "conversation_members_connection_id_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_members" ADD CONSTRAINT "conversation_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "conversation_members_user_id_idx" ON "conversation_members" USING btree ("user_id");
--> statement-breakpoint
DO $migration$
BEGIN
  IF to_regclass('user_activity_reads') IS NOT NULL THEN
    UPDATE "profiles" AS profile
    SET
      "last_seen_likes_at" = COALESCE(profile."last_seen_likes_at", activity."likes_last_seen_at"),
      "last_seen_matches_at" = COALESCE(profile."last_seen_matches_at", activity."matches_last_seen_at")
    FROM "user_activity_reads" AS activity
    WHERE profile."user_id" = activity."user_id";
  END IF;

  IF to_regclass('connection_read_markers') IS NOT NULL THEN
    INSERT INTO "conversation_members" ("connection_id", "user_id", "last_read_at")
    SELECT "connection_id", "user_id", "last_read_at"
    FROM "connection_read_markers"
    ON CONFLICT ("connection_id", "user_id")
    DO UPDATE SET "last_read_at" = GREATEST(
      "conversation_members"."last_read_at",
      EXCLUDED."last_read_at"
    );
  END IF;
END;
$migration$;