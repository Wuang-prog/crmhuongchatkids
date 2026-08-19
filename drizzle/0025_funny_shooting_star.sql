CREATE TYPE "public"."viec_cham_trang_thai" AS ENUM('cho', 'xong', 'bo_qua');--> statement-breakpoint
CREATE TABLE "care_tasks" (
	"id" serial PRIMARY KEY NOT NULL,
	"lead_id" integer NOT NULL,
	"project_id" integer NOT NULL,
	"moc" integer NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"status" "viec_cham_trang_thai" DEFAULT 'cho' NOT NULL,
	"done_at" timestamp with time zone,
	"done_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "resale_orders" ADD COLUMN "products" jsonb;--> statement-breakpoint
ALTER TABLE "care_tasks" ADD CONSTRAINT "care_tasks_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_tasks" ADD CONSTRAINT "care_tasks_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "care_tasks" ADD CONSTRAINT "care_tasks_done_by_users_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "care_tasks_lead_moc_uniq" ON "care_tasks" USING btree ("lead_id","moc");--> statement-breakpoint
CREATE INDEX "care_tasks_cho_idx" ON "care_tasks" USING btree ("status","due_at");