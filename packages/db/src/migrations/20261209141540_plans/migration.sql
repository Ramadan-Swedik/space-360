CREATE TYPE "billing_unit" AS ENUM('day', 'month');--> statement-breakpoint
CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"name" text NOT NULL UNIQUE,
	"billing_unit" "billing_unit" NOT NULL,
	"duration_days" integer NOT NULL,
	"price_lyd" numeric(10,2) NOT NULL,
	"free_meeting_minutes" integer DEFAULT 0 NOT NULL,
	"free_print_pages" integer,
	"print_page_price_lyd" numeric(10,2) NOT NULL,
	"device_limit" integer,
	"internet_mbps" integer NOT NULL,
	"locker_included" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "plans_length_matches_unit" CHECK (("billing_unit" = 'day' AND "duration_days" = 1) OR ("billing_unit" = 'month' AND "duration_days" = 30)),
	CONSTRAINT "plans_prices_not_negative" CHECK ("price_lyd" >= 0 AND "print_page_price_lyd" >= 0),
	CONSTRAINT "plans_allowances_not_negative" CHECK ("free_meeting_minutes" >= 0 AND COALESCE("free_print_pages", 0) >= 0),
	CONSTRAINT "plans_limits_positive" CHECK (COALESCE("device_limit", 1) > 0 AND "internet_mbps" > 0)
);
