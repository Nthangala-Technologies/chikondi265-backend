ALTER TABLE "chat_media" ALTER COLUMN "object_key" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "chat_media" ADD COLUMN "expired_at" timestamp with time zone;
--> statement-breakpoint
CREATE INDEX "chat_media_expiration_idx" ON "chat_media" ("created_at") WHERE "object_key" IS NOT NULL;
