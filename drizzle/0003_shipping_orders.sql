CREATE TYPE "public"."shipping_status" AS ENUM('cho_xac_nhan', 'da_xac_nhan', 'dang_giao', 'da_giao', 'tra_hang', 'huy');--> statement-breakpoint
ALTER TYPE "public"."activity_type" ADD VALUE 'len_don';--> statement-breakpoint
CREATE TABLE "shipping_orders" (
	"id" serial PRIMARY KEY NOT NULL,
	"lead_id" integer NOT NULL,
	"project_id" integer NOT NULL,
	"nhanh_order_id" text,
	"carrier" text,
	"status" "shipping_status" DEFAULT 'cho_xac_nhan' NOT NULL,
	"ship_fee" bigint,
	"cod_amount" bigint,
	"customer_name" text NOT NULL,
	"customer_mobile" text NOT NULL,
	"customer_address" text,
	"note" text,
	"is_mock" boolean DEFAULT false NOT NULL,
	"raw_request" jsonb,
	"raw_response" jsonb,
	"created_by" integer,
	"shipped_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shipping_orders" ADD CONSTRAINT "shipping_orders_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipping_orders" ADD CONSTRAINT "shipping_orders_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipping_orders" ADD CONSTRAINT "shipping_orders_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shipping_orders_lead_idx" ON "shipping_orders" USING btree ("lead_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "shipping_orders_nhanh_idx" ON "shipping_orders" USING btree ("nhanh_order_id");--> statement-breakpoint
CREATE INDEX "shipping_orders_project_status_idx" ON "shipping_orders" USING btree ("project_id","status");