ALTER TABLE "chat_media" ALTER COLUMN "moderation_status" SET DEFAULT 'approved';
--> statement-breakpoint
UPDATE "chat_media"
SET "moderation_status" = 'approved'
WHERE "moderation_status" = 'pending';
