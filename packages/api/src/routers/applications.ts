import { pgError } from "@space-360/db/errors";
import { applications } from "@space-360/db/schema/index";
import { and, count, eq, inArray } from "drizzle-orm";
import z from "zod";

import { refusal } from "../field-error";
import { protectedProcedure, staffProcedure } from "../index";
import { applyInput } from "../inputs";

// What a person sees of an application, theirs or (for staff) anyone's.
const applicationColumns = {
	id: true,
	status: true,
	note: true,
	createdAt: true,
	decidedAt: true,
} as const;

export const APPLICATION_STATUSES = [
	"pending",
	"waitlisted",
	"accepted",
	"rejected",
] as const;

// What each decision may follow. Waitlisted stays open, so it can still be
// accepted or rejected; accepted and rejected are final.
const DECIDES_FROM = {
	waitlisted: ["pending"],
	accepted: ["pending", "waitlisted"],
	rejected: ["pending", "waitlisted"],
} as const;

export const decideApplicationInput = z.object({
	id: z.uuid(),
	status: z.enum(["accepted", "rejected", "waitlisted"]),
});

// The staff list shows this many to a page.
export const APPLICATIONS_PAGE_SIZE = 20;

// No query string at all arrives as no input: the first page of all.
export const listApplicationsInput = z
	.object({
		status: z.enum(APPLICATION_STATUSES).optional(),
		// A query string sends "2"; RPC sends 2.
		page: z.coerce.number().int().min(1).default(1),
	})
	.prefault({});

export const applicationsRouter = {
	// A person asks for a plan. Staff answer it; the subscription itself
	// starts when the contract is signed at the desk.
	apply: protectedProcedure
		.route({
			method: "POST",
			path: "/applications",
			successStatus: 201,
			summary: "Apply for a plan",
			description:
				"Applies for an active plan, with an optional note of up to 500 characters. 404 when the plan isn't on sale; 409 when the person already has an application waiting (pending or waitlisted).",
			tags: ["Applications"],
		})
		.input(applyInput)
		.handler(async ({ input, context }) => {
			const { db, session } = context;
			const plan = await db.query.plans.findFirst({
				columns: { id: true, name: true },
				where: { id: input.planId, active: true },
			});
			if (!plan) throw refusal("NOT_FOUND", "noSuchPlan");

			try {
				const [application] = await db
					.insert(applications)
					.values({
						userId: session.user.id,
						planId: plan.id,
						note: input.note,
					})
					.returning({
						id: applications.id,
						status: applications.status,
						note: applications.note,
						createdAt: applications.createdAt,
						decidedAt: applications.decidedAt,
					});
				if (!application) throw new Error("insert returned no application");
				return { ...application, plan };
			} catch (error) {
				// applications_one_open_per_user: one waiting at a time, even
				// when two taps land together.
				if (pgError(error)?.constraint === "applications_one_open_per_user") {
					throw refusal("CONFLICT", "applicationOpen");
				}
				throw error;
			}
		}),

	// The caller's own applications, newest first, so the apply page shows
	// where theirs stands.
	mine: protectedProcedure
		.route({
			method: "GET",
			path: "/applications/mine",
			summary: "My applications",
			description: "The signed-in person's applications, newest first.",
			tags: ["Applications"],
		})
		.handler(({ context }) =>
			context.db.query.applications.findMany({
				columns: applicationColumns,
				with: { plan: { columns: { id: true, name: true } } },
				where: { userId: context.session.user.id },
				orderBy: { createdAt: "desc" },
			}),
		),

	// Reception's queue. Waiting ones (pending, waitlisted) oldest first, so
	// whoever asked first is answered first; decided ones newest first.
	list: staffProcedure
		.route({
			method: "GET",
			path: "/applications",
			summary: "Applications to decide (staff)",
			description: `Reception and admin only: 401 without a staff login younger than 8 hours, 403 for anyone else. Filter with ?status=pending|waitlisted|accepted|rejected; ${APPLICATIONS_PAGE_SIZE} to a page (?page=2). Waiting ones come oldest first, decided ones newest first. counts has every status's total, whatever the filter.`,
			tags: ["Applications"],
		})
		.input(listApplicationsInput)
		.handler(async ({ input, context }) => {
			const { db } = context;
			const waiting =
				input.status === "pending" || input.status === "waitlisted";
			const [items, byStatus] = await Promise.all([
				db.query.applications.findMany({
					columns: applicationColumns,
					with: {
						plan: { columns: { id: true, name: true } },
						applicant: { columns: { id: true, name: true, email: true } },
					},
					// Drizzle 1.0 refuses where: undefined; {} is every row.
					where: input.status ? { status: input.status } : {},
					orderBy: { createdAt: waiting ? "asc" : "desc" },
					limit: APPLICATIONS_PAGE_SIZE,
					offset: (input.page - 1) * APPLICATIONS_PAGE_SIZE,
				}),
				// Every status's count in one query: the dashboard's cards, and
				// the total for the pager.
				db
					.select({ status: applications.status, count: count() })
					.from(applications)
					.groupBy(applications.status),
			]);
			const counts = Object.fromEntries(
				APPLICATION_STATUSES.map((status) => [
					status,
					byStatus.find((row) => row.status === status)?.count ?? 0,
				]),
			) as Record<(typeof APPLICATION_STATUSES)[number], number>;
			return {
				items,
				counts,
				total: input.status
					? counts[input.status]
					: Object.values(counts).reduce((sum, n) => sum + n, 0),
				page: input.page,
				pageSize: APPLICATIONS_PAGE_SIZE,
			};
		}),

	// Staff answer an application. The same answer again is 200, so a retry
	// is safe; a different answer to a final one is 409.
	decide: staffProcedure
		.route({
			method: "PATCH",
			path: "/applications/{id}",
			summary: "Accept, waitlist or reject (staff)",
			description:
				"Body: { status: accepted | waitlisted | rejected }. A pending application takes any; a waitlisted one can still be accepted or rejected. Sending the answer it already has is 200. 404 when there's no such application; 409 when it was already answered otherwise. Accepting sells nothing: the subscription starts at contract signing.",
			tags: ["Applications"],
		})
		.input(decideApplicationInput)
		.handler(async ({ input, context }) => {
			const { db, session } = context;
			// One statement, so two staff answering at once can't both win.
			const [decided] = await db
				.update(applications)
				.set({
					status: input.status,
					decidedBy: session.user.id,
					decidedAt: new Date(),
				})
				.where(
					and(
						eq(applications.id, input.id),
						inArray(applications.status, [...DECIDES_FROM[input.status]]),
					),
				)
				.returning({ id: applications.id });

			const application = await db.query.applications.findFirst({
				columns: applicationColumns,
				with: { plan: { columns: { id: true, name: true } } },
				where: { id: input.id },
			});
			if (!application) throw refusal("NOT_FOUND", "noSuchApplication");
			if (decided || application.status === input.status) return application;
			throw refusal("CONFLICT", "alreadyDecided");
		}),
};
