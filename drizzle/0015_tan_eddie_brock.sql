CREATE TABLE "nhanh_locations" (
	"city_id" integer NOT NULL,
	"district_id" integer NOT NULL,
	"ward_id" integer NOT NULL,
	"location" text NOT NULL,
	CONSTRAINT "nhanh_locations_city_id_district_id_ward_id_pk" PRIMARY KEY("city_id","district_id","ward_id")
);
--> statement-breakpoint
CREATE TABLE "nhanh_products" (
	"id" serial PRIMARY KEY NOT NULL,
	"nhanh_id" integer NOT NULL,
	"code" text,
	"name" text NOT NULL,
	"weight" integer,
	"price" bigint,
	"remain" integer,
	"active" boolean DEFAULT true NOT NULL,
	"raw" jsonb,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "nhanh_product_id" integer;--> statement-breakpoint
ALTER TABLE "nhanh_settings" ADD COLUMN "service_id" integer;--> statement-breakpoint
ALTER TABLE "nhanh_settings" ADD COLUMN "api_version" text DEFAULT 'v2' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "nhanh_products_nhanh_id_uniq" ON "nhanh_products" USING btree ("nhanh_id");--> statement-breakpoint
CREATE INDEX "nhanh_products_code_idx" ON "nhanh_products" USING btree ("code");