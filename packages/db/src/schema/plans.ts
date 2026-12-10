import { sql } from "drizzle-orm";
import {
	boolean,
	check,
	integer,
	pgEnum,
	pgTable,
	text,
} from "drizzle-orm/pg-core";

import { lyd, uuidV7Pk } from "./spaces";

export const billingUnit = pgEnum("billing_unit", ["day", "month"]);

// What a person can subscribe to. Every number is the admin's to change
// (/admin/plans); nothing is priced in code. A sale copies the price and the
// length into its own row, so a change only affects new sales.
export const plans = pgTable(
	"plans",
	{
		id: uuidV7Pk(),
		name: text("name").notNull().unique(),
		billingUnit: billingUnit("billing_unit").notNull(),
		// A month is 30 days from the signing day.
		durationDays: integer("duration_days").notNull(),
		priceLyd: lyd("price_lyd").notNull(),
		freeMeetingMinutes: integer("free_meeting_minutes").notNull().default(0),
		// null = unlimited.
		freePrintPages: integer("free_print_pages"),
		// Paid only after the free pages run out.
		printPagePriceLyd: lyd("print_page_price_lyd").notNull(),
		// null = unlimited.
		deviceLimit: integer("device_limit"),
		internetMbps: integer("internet_mbps").notNull(),
		lockerIncluded: boolean("locker_included").notNull().default(false),
		// An inactive plan can't be applied for; sold ones keep working.
		active: boolean("active").notNull().default(true),
	},
	(t) => [
		check(
			"plans_length_matches_unit",
			sql`(${t.billingUnit} = 'day' AND ${t.durationDays} = 1) OR (${t.billingUnit} = 'month' AND ${t.durationDays} = 30)`,
		),
		check(
			"plans_prices_not_negative",
			sql`${t.priceLyd} >= 0 AND ${t.printPagePriceLyd} >= 0`,
		),
		check(
			"plans_allowances_not_negative",
			sql`${t.freeMeetingMinutes} >= 0 AND COALESCE(${t.freePrintPages}, 0) >= 0`,
		),
		check(
			"plans_limits_positive",
			sql`COALESCE(${t.deviceLimit}, 1) > 0 AND ${t.internetMbps} > 0`,
		),
	],
);
