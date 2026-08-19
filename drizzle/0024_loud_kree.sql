CREATE TABLE "page_views" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"slug" text DEFAULT '' NOT NULL,
	"visitor_id" text NOT NULL,
	"campaign_id" text,
	"adset_id" text,
	"ad_id" text,
	"utm_source" text,
	"utm_campaign" text,
	"utm_content" text,
	"view_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "page_views" ADD CONSTRAINT "page_views_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "page_views_project_created_idx" ON "page_views" USING btree ("project_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "page_views_project_campaign_idx" ON "page_views" USING btree ("project_id","campaign_id");--> statement-breakpoint
CREATE UNIQUE INDEX "page_views_daily_uniq" ON "page_views" USING btree ("project_id","visitor_id","slug","view_date");