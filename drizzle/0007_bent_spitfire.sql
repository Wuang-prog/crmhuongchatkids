ALTER TYPE "public"."activity_type" ADD VALUE 'tai_mua';--> statement-breakpoint
ALTER TYPE "public"."user_role" ADD VALUE 'resale';--> statement-breakpoint
CREATE TABLE "resale_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"lead_id" integer NOT NULL,
	"project_id" integer NOT NULL,
	"resale_user_id" integer NOT NULL,
	"value" bigint NOT NULL,
	"note" text,
	"closed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"capi_sent" boolean DEFAULT false NOT NULL,
	"capi_event_id" text,
	"capi_at" timestamp with time zone,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "resale_assigned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "resale_orders" ADD CONSTRAINT "resale_orders_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resale_orders" ADD CONSTRAINT "resale_orders_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resale_orders" ADD CONSTRAINT "resale_orders_resale_user_id_users_id_fk" FOREIGN KEY ("resale_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resale_orders" ADD CONSTRAINT "resale_orders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "resale_orders_lead_idx" ON "resale_orders" USING btree ("lead_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "resale_orders_resale_user_idx" ON "resale_orders" USING btree ("resale_user_id","closed_at");--> statement-breakpoint
CREATE INDEX "resale_orders_project_closed_idx" ON "resale_orders" USING btree ("project_id","closed_at");