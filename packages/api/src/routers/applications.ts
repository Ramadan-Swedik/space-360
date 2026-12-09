import { pgError } from "@space-360/db/errors";
import { applications } from "@space-360/db/schema/index";

import { refusal } from "../field-error";
import { protectedProcedure } from "../index";
import { applyInput } from "../inputs";

// What a person sees of an application, theirs or (for staff) anyone's.
const applicationColumns = {
	id: true,
	status: true,
	note: true,
	createdAt: true,
	decidedAt: true,
} as const;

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
};
