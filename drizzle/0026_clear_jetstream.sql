CREATE TYPE "public"."kenh_chat" AS ENUM('facebook', 'instagram', 'zalo_oa');--> statement-breakpoint
CREATE TYPE "public"."project_role" AS ENUM('project_admin', 'ql', 'sale', 'resale');--> statement-breakpoint
CREATE TABLE "channel_accounts" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"kenh" "kenh_chat" NOT NULL,
	"external_id" text NOT NULL,
	"ten" text NOT NULL,
	"token_cipher" text,
	"connected_by" integer,
	"active" boolean DEFAULT true NOT NULL,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversation_messages" (
	"id" serial PRIMARY KEY NOT NULL,
	"conversation_id" integer NOT NULL,
	"external_id" text,
	"tu_khach" boolean NOT NULL,
	"noi_dung" text,
	"dinh_kem" jsonb,
	"gui_boi" integer,
	"gui_luc" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversation_notes" (
	"id" serial PRIMARY KEY NOT NULL,
	"conversation_id" integer NOT NULL,
	"user_id" integer,
	"noi_dung" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" serial PRIMARY KEY NOT NULL,
	"project_id" integer NOT NULL,
	"channel_account_id" integer NOT NULL,
	"external_id" text NOT NULL,
	"khach_external_id" text,
	"khach_ten" text,
	"lead_id" integer,
	"assigned_to" integer,
	"so_tin_chua_doc" integer DEFAULT 0 NOT NULL,
	"tin_cuoi" text,
	"tin_cuoi_at" timestamp with time zone,
	"dong_luc" timestamp with time zone,
	"nhan" text[],
	"danh_gia" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "nhanh_settings" ADD COLUMN "nhanh_app_id" text;--> statement-breakpoint
ALTER TABLE "nhanh_settings" ADD COLUMN "nhanh_business_id" text;--> statement-breakpoint
ALTER TABLE "nhanh_settings" ADD COLUMN "nhanh_token_cipher" text;--> statement-breakpoint
ALTER TABLE "nhanh_settings" ADD COLUMN "nhanh_depot_id" integer;--> statement-breakpoint
ALTER TABLE "nhanh_settings" ADD COLUMN "webhook_token_cipher" text;--> statement-breakpoint
ALTER TABLE "nhanh_settings" ADD COLUMN "nhanh_dung_chung" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "project_members" ADD COLUMN "role" "project_role" DEFAULT 'sale' NOT NULL;--> statement-breakpoint
ALTER TABLE "channel_accounts" ADD CONSTRAINT "channel_accounts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_accounts" ADD CONSTRAINT "channel_accounts_connected_by_users_id_fk" FOREIGN KEY ("connected_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_messages" ADD CONSTRAINT "conversation_messages_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_messages" ADD CONSTRAINT "conversation_messages_gui_boi_users_id_fk" FOREIGN KEY ("gui_boi") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_notes" ADD CONSTRAINT "conversation_notes_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_notes" ADD CONSTRAINT "conversation_notes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_channel_account_id_channel_accounts_id_fk" FOREIGN KEY ("channel_account_id") REFERENCES "public"."channel_accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_assigned_to_users_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "channel_accounts_kenh_external_uniq" ON "channel_accounts" USING btree ("kenh","external_id");--> statement-breakpoint
CREATE INDEX "channel_accounts_project_idx" ON "channel_accounts" USING btree ("project_id","active");--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_messages_external_uniq" ON "conversation_messages" USING btree ("external_id") WHERE "conversation_messages"."external_id" is not null;--> statement-breakpoint
CREATE INDEX "conversation_messages_conv_idx" ON "conversation_messages" USING btree ("conversation_id","gui_luc");--> statement-breakpoint
CREATE INDEX "conversation_notes_conv_idx" ON "conversation_notes" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "conversations_channel_external_uniq" ON "conversations" USING btree ("channel_account_id","external_id");--> statement-breakpoint
CREATE INDEX "conversations_project_idx" ON "conversations" USING btree ("project_id","tin_cuoi_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "conversations_assigned_idx" ON "conversations" USING btree ("assigned_to","tin_cuoi_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "conversations_lead_idx" ON "conversations" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "project_members_project_role_idx" ON "project_members" USING btree ("project_id","role");