CREATE TABLE "wholesale_customers" (
	"id" serial PRIMARY KEY NOT NULL,
	"phone" text NOT NULL,
	"name" text,
	"note" text,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wholesale_customers_phone_unique" UNIQUE("phone")
);
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "wholesale" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "wholesale_customers" ADD CONSTRAINT "wholesale_customers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "wholesale_phone_idx" ON "wholesale_customers" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "leads_project_wholesale_idx" ON "leads" USING btree ("project_id","wholesale");