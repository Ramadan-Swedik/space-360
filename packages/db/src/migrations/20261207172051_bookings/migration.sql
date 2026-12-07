CREATE TYPE "booking_kind" AS ENUM('seat_term', 'seat_day', 'office', 'room', 'event');--> statement-breakpoint
CREATE TYPE "booking_status" AS ENUM('held', 'confirmed', 'checked_in', 'completed', 'no_show', 'cancelled');--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"space_id" uuid NOT NULL,
	"user_id" text,
	"walk_in_name" text,
	"walk_in_phone" text,
	"kind" "booking_kind" NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"period" tstzrange GENERATED ALWAYS AS (tstzrange(starts_at, ends_at, '[)')) STORED NOT NULL,
	"layout_id" uuid,
	"headcount" integer,
	"signup_slug" text UNIQUE,
	"status" "booking_status" DEFAULT 'held'::"booking_status" NOT NULL,
	"price_lyd" numeric(10,2),
	"cancel_reason" text,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookings_ends_after_starts" CHECK ("ends_at" > "starts_at"),
	CONSTRAINT "bookings_one_owner" CHECK (num_nonnulls("user_id", "walk_in_name") = 1),
	CONSTRAINT "bookings_walk_in_phone_needs_name" CHECK ("walk_in_phone" IS NULL OR "walk_in_name" IS NOT NULL),
	CONSTRAINT "bookings_headcount_positive" CHECK ("headcount" IS NULL OR "headcount" > 0),
	CONSTRAINT "bookings_signup_slug_events_only" CHECK ("signup_slug" IS NULL OR "kind" = 'event'),
	CONSTRAINT "bookings_price_not_negative" CHECK ("price_lyd" IS NULL OR "price_lyd" >= 0)
);
--> statement-breakpoint
ALTER TABLE "space_layouts" ADD CONSTRAINT "space_layouts_id_space_id_unique" UNIQUE("id","space_id");--> statement-breakpoint
CREATE INDEX "bookings_user_id_idx" ON "bookings" ("user_id");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_space_id_spaces_id_fkey" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_created_by_user_id_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_layout_of_space_fkey" FOREIGN KEY ("layout_id","space_id") REFERENCES "space_layouts"("id","space_id") ON DELETE RESTRICT;