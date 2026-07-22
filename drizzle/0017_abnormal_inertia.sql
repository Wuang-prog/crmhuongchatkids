ALTER TABLE "agent_config" ADD COLUMN "roas_target" real DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_config" ADD COLUMN "roas_floor" real DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_config" ADD COLUMN "cpl_target" bigint DEFAULT 300000 NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_config" ADD COLUMN "min_age_hours" integer DEFAULT 24 NOT NULL;