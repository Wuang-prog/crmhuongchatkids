ALTER TABLE "shipping_orders" ADD COLUMN "cod_paid" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "shipping_orders" ADD COLUMN "cod_paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shipping_orders" ADD COLUMN "cod_paid_by" integer;--> statement-breakpoint
ALTER TABLE "shipping_orders" ADD CONSTRAINT "shipping_orders_cod_paid_by_users_id_fk" FOREIGN KEY ("cod_paid_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;