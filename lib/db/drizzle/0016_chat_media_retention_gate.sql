CREATE TABLE "chat_media_expiration_state" (
  "job_name" text PRIMARY KEY NOT NULL,
  "dry_run_completed_at" timestamp with time zone NOT NULL,
  "candidate_files" integer NOT NULL,
  "candidate_bytes" bigint NOT NULL
);
