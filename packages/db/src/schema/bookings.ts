import { sql } from "drizzle-orm";
import {
	check,
	customType,
	foreignKey,
	index,
	integer,
	pgEnum,
	pgTable,
	text,
	timestamp,
	uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { lyd, spaceLayouts, spaces, uuidV7Pk } from "./spaces";

// Drizzle has no range type, so the period reads back in PostgreSQL's text
// form, e.g. ["2026-12-08 09:00:00+02","2026-12-08 11:00:00+02").
const tstzrange = customType<{ data: string }>({
	dataType: () => "tstzrange",
});

export const bookingKind = pgEnum("booking_kind", [
	"seat_term",
	"seat_day",
	"office",
	"room",
	"event",
]);

// held → confirmed (paid) → checked_in → completed; or no_show / cancelled.
export const bookingStatus = pgEnum("booking_status", [
	"held",
	"confirmed",
	"checked_in",
	"completed",
	"no_show",
	"cancelled",
]);

export const bookings = pgTable(
	"bookings",
	{
		id: uuidV7Pk(),
		spaceId: uuid("space_id")
			.notNull()
			.references(() => spaces.id, { onDelete: "restrict" }),
		// One owner: an account, or a daily customer without one whose name and
		// phone reception types. Organizations join this rule with their table.
		userId: text("user_id").references(() => user.id, {
			onDelete: "restrict",
		}),
		walkInName: text("walk_in_name"),
		walkInPhone: text("walk_in_phone"),
		kind: bookingKind("kind").notNull(),
		startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
		endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
		// Made by the database. '[)' keeps the end out, so 10:00-12:00 and
		// 12:00-14:00 don't overlap.
		period: tstzrange("period")
			.notNull()
			.generatedAlwaysAs(sql`tstzrange(starts_at, ends_at, '[)')`),
		layoutId: uuid("layout_id"),
		// The server keeps it within the layout's capacity and the org's cap.
		headcount: integer("headcount"),
		// Open events only: the public sign-up page /e/:slug.
		signupSlug: text("signup_slug").unique(),
		status: bookingStatus("status").notNull().default("held"),
		// Copied from the space or plan at booking time, so later price changes
		// don't touch it. Null while the client hasn't set a price.
		priceLyd: lyd("price_lyd"),
		cancelReason: text("cancel_reason"),
		createdBy: text("created_by")
			.notNull()
			.references(() => user.id, { onDelete: "restrict" }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(t) => [
		index("bookings_user_id_idx").on(t.userId),
		// The chosen layout has to be one of the booked space's layouts.
		foreignKey({
			name: "bookings_layout_of_space_fkey",
			columns: [t.layoutId, t.spaceId],
			foreignColumns: [spaceLayouts.id, spaceLayouts.spaceId],
		}).onDelete("restrict"),
		check("bookings_ends_after_starts", sql`${t.endsAt} > ${t.startsAt}`),
		check(
			"bookings_one_owner",
			sql`num_nonnulls(${t.userId}, ${t.walkInName}) = 1`,
		),
		check(
			"bookings_walk_in_phone_needs_name",
			sql`${t.walkInPhone} IS NULL OR ${t.walkInName} IS NOT NULL`,
		),
		check(
			"bookings_headcount_positive",
			sql`${t.headcount} IS NULL OR ${t.headcount} > 0`,
		),
		check(
			"bookings_signup_slug_events_only",
			sql`${t.signupSlug} IS NULL OR ${t.kind} = 'event'`,
		),
		check(
			"bookings_price_not_negative",
			sql`${t.priceLyd} IS NULL OR ${t.priceLyd} >= 0`,
		),
	],
);
