import { sql } from "drizzle-orm";
import {
	check,
	jsonb,
	pgEnum,
	pgTable,
	text,
	timestamp,
	unique,
	uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { bookings } from "./bookings";
import { uuidV7Pk } from "./spaces";

// Who put the person on the list: the organizer's list, or the public
// sign-up page of an open event.
export const attendeeSource = pgEnum("attendee_source", [
	"org_list",
	"public_form",
]);

// An organizer's list waits for the admin's approval.
export const attendeeStatus = pgEnum("attendee_status", [
	"invited",
	"approved",
	"rejected",
]);

// The people at an event booking. Event staff tick them at the door; names
// and phones are blanked 90 days after the event (purged_at), and the rows
// stay for the counts.
export const bookingAttendees = pgTable(
	"booking_attendees",
	{
		id: uuidV7Pk(),
		bookingId: uuid("booking_id")
			.notNull()
			.references(() => bookings.id, { onDelete: "cascade" }),
		fullName: text("full_name"),
		// International format, e.g. +218912345678, so one number can't sign
		// up twice by being typed two ways.
		phone: text("phone"),
		email: text("email"),
		// The other fields of Tanmia's form, once it's known.
		answers: jsonb("answers"),
		source: attendeeSource("source").notNull(),
		// Filled when the person makes an account.
		userId: text("user_id").references(() => user.id, {
			onDelete: "set null",
		}),
		status: attendeeStatus("status").notNull().default("invited"),
		approvedBy: text("approved_by").references(() => user.id, {
			onDelete: "restrict",
		}),
		checkedInAt: timestamp("checked_in_at", { withTimezone: true }),
		checkedInBy: text("checked_in_by").references(() => user.id, {
			onDelete: "restrict",
		}),
		purgedAt: timestamp("purged_at", { withTimezone: true }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(t) => [
		// One sign-up per number per event. Blanked phones are NULL, and NULLs
		// never collide, so purged rows stay.
		unique("booking_attendees_one_per_phone").on(t.bookingId, t.phone),
		check(
			"booking_attendees_named_until_purged",
			sql`${t.purgedAt} IS NOT NULL OR (${t.fullName} IS NOT NULL AND ${t.phone} IS NOT NULL)`,
		),
		check(
			"booking_attendees_phone_international",
			sql`${t.phone} IS NULL OR ${t.phone} ~ '^\\+[1-9][0-9]{7,14}$'`,
		),
	],
);
