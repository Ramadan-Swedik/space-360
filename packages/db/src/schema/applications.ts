import { sql } from "drizzle-orm";
import {
	check,
	index,
	pgEnum,
	pgTable,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { plans } from "./plans";
import { uuidV7Pk } from "./spaces";

// Waitlisted: the venue has room for no one more on that plan yet (20
// desks). It stays open, and staff can still accept or reject it.
export const applicationStatus = pgEnum("application_status", [
	"pending",
	"accepted",
	"rejected",
	"waitlisted",
]);

// A person asking online for a plan. Staff decide; accepting doesn't sell
// anything: the subscription starts when the contract is signed at the desk.
export const applications = pgTable(
	"applications",
	{
		id: uuidV7Pk(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		planId: uuid("plan_id")
			.notNull()
			.references(() => plans.id, { onDelete: "restrict" }),
		note: text("note"),
		status: applicationStatus("status").notNull().default("pending"),
		decidedBy: text("decided_by").references(() => user.id, {
			onDelete: "restrict",
		}),
		decidedAt: timestamp("decided_at", { withTimezone: true }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow(),
	},
	(t) => [
		// One open application per person; a decided one doesn't count.
		uniqueIndex("applications_one_open_per_user")
			.on(t.userId)
			.where(sql`${t.status} IN ('pending', 'waitlisted')`),
		// The staff list: by status, oldest first.
		index("applications_status_created_idx").on(t.status, t.createdAt),
		// Who decided and when go together, and only once someone has.
		check(
			"applications_decided_together",
			sql`(${t.status} = 'pending') = (${t.decidedBy} IS NULL) AND (${t.decidedBy} IS NULL) = (${t.decidedAt} IS NULL)`,
		),
		check(
			"applications_note_short",
			sql`${t.note} IS NULL OR char_length(${t.note}) <= 500`,
		),
	],
);
