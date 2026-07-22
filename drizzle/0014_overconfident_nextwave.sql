ALTER TABLE "resale_orders" ADD COLUMN "idempotency_key" text;--> statement-breakpoint
ALTER TABLE "shipping_orders" ADD COLUMN "idempotency_key" text;--> statement-breakpoint
CREATE UNIQUE INDEX "resale_orders_idem_uniq" ON "resale_orders" USING btree ("idempotency_key") WHERE "resale_orders"."idempotency_key" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "shipping_orders_idem_uniq" ON "shipping_orders" USING btree ("idempotency_key") WHERE "shipping_orders"."idempotency_key" is not null;