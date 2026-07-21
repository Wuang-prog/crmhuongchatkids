CREATE TABLE "nhanh_settings" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"source_facebook" text DEFAULT 'Facebook Ads' NOT NULL,
	"source_default" text DEFAULT 'Website' NOT NULL,
	"source_imported" text DEFAULT 'Khác' NOT NULL,
	"updated_by" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "nhanh_settings_project_id_unique" UNIQUE("project_id")
);
--> statement-breakpoint
ALTER TABLE "nhanh_settings" ADD CONSTRAINT "nhanh_settings_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nhanh_settings" ADD CONSTRAINT "nhanh_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;