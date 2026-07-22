CREATE TABLE "agent_config" (
	"id" serial PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"shadow" boolean DEFAULT true NOT NULL,
	"scale_pct" integer DEFAULT 30 NOT NULL,
	"scale_cooldown_hours" integer DEFAULT 24 NOT NULL,
	"min_clicks" integer DEFAULT 50 NOT NULL,
	"min_leads" integer DEFAULT 3 NOT NULL,
	"daily_spend_cap" bigint,
	"prefixes" text DEFAULT 'HCMAB,KBHC' NOT NULL,
	"run_every_minutes" integer DEFAULT 30 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agent_decisions" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"ad_id" text NOT NULL,
	"ad_name" text,
	"adset_id" text,
	"campaign_name" text,
	"action" text NOT NULL,
	"reason" text NOT NULL,
	"layers" jsonb,
	"metrics" jsonb,
	"llm_suggestion" text,
	"shadow" boolean DEFAULT true NOT NULL,
	"executed" boolean DEFAULT false NOT NULL,
	"executed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agent_decisions" ADD CONSTRAINT "agent_decisions_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agent_decisions_created_idx" ON "agent_decisions" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "agent_decisions_ad_action_idx" ON "agent_decisions" USING btree ("ad_id","action","created_at" DESC NULLS LAST);