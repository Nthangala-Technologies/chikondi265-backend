CREATE TABLE "connection_read_markers" (
	"user_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"last_read_at" timestamp with time zone NOT NULL,
	CONSTRAINT "connection_read_markers_pkey" PRIMARY KEY("user_id","connection_id")
);
--> statement-breakpoint
CREATE TABLE "user_activity_reads" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"likes_last_seen_at" timestamp with time zone,
	"matches_last_seen_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "connection_read_markers" ADD CONSTRAINT "connection_read_markers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "connection_read_markers" ADD CONSTRAINT "connection_read_markers_connection_id_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."connections"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "user_activity_reads" ADD CONSTRAINT "user_activity_reads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "connection_read_markers_connection_id_idx" ON "connection_read_markers" USING btree ("connection_id");
