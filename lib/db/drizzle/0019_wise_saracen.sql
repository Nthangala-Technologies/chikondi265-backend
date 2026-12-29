CREATE TABLE "google_registration_challenges" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"google_subject" text NOT NULL,
	"email" text NOT NULL,
	"first_name" text,
	"last_name" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "google_registration_challenges_expires_at_idx" ON "google_registration_challenges" USING btree ("expires_at");