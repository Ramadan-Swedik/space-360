CREATE TYPE "attendee_source" AS ENUM('org_list', 'public_form');--> statement-breakpoint
CREATE TYPE "attendee_status" AS ENUM('invited', 'approved', 'rejected');--> statement-breakpoint
CREATE TABLE "booking_attendees" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7(),
	"booking_id" uuid NOT NULL,
	"full_name" text,
	"phone" text,
	"email" text,
	"answers" jsonb,
	"source" "attendee_source" NOT NULL,
	"user_id" text,
	"status" "attendee_status" DEFAULT 'invited'::"attendee_status" NOT NULL,
	"approved_by" text,
	"checked_in_at" timestamp with time zone,
	"checked_in_by" text,
	"purged_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_attendees_one_per_phone" UNIQUE("booking_id","phone"),
	CONSTRAINT "booking_attendees_named_until_purged" CHECK ("purged_at" IS NOT NULL OR ("full_name" IS NOT NULL AND "phone" IS NOT NULL)),
	CONSTRAINT "booking_attendees_phone_international" CHECK ("phone" IS NULL OR "phone" ~ '^\+[1-9][0-9]{7,14}$')
);
--> statement-breakpoint
ALTER TABLE "booking_attendees" ADD CONSTRAINT "booking_attendees_booking_id_bookings_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "booking_attendees" ADD CONSTRAINT "booking_attendees_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "booking_attendees" ADD CONSTRAINT "booking_attendees_approved_by_user_id_fkey" FOREIGN KEY ("approved_by") REFERENCES "user"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "booking_attendees" ADD CONSTRAINT "booking_attendees_checked_in_by_user_id_fkey" FOREIGN KEY ("checked_in_by") REFERENCES "user"("id") ON DELETE RESTRICT;