CREATE TABLE "cron_heartbeat" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"ran_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ok" boolean DEFAULT true NOT NULL,
	"note" text,
	CONSTRAINT "cron_heartbeat_name_unique" UNIQUE("name")
);
