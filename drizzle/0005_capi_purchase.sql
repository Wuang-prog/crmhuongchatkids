ALTER TABLE "leads" ADD COLUMN "capi_purchase_sent" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "capi_purchase_event_id" text;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "capi_purchase_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "project_ad_configs" ADD COLUMN "fb_pixel_id" text;--> statement-breakpoint
ALTER TABLE "project_ad_configs" ADD COLUMN "fb_capi_token_cipher" text;--> statement-breakpoint
ALTER TABLE "project_ad_configs" ADD COLUMN "capi_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "project_ad_configs" ADD COLUMN "capi_test_event_code" text;