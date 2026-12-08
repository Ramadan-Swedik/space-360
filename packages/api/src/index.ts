import { ORPCError, os, ValidationError } from "@orpc/server";

import type { Context } from "./context";

export const o = os.$context<Context>();

// oRPC's input validation errors list each issue as { message, path }; a
// rule's params ({ person: 1 } for "already on the list") are left out, and
// the app needs them to word the message. This puts them back. It's the
// first middleware, so it runs around the input validation too.
const keepIssueParams = o.middleware(async ({ next }) => {
	try {
		return await next();
	} catch (error) {
		if (!(error instanceof ORPCError && error.cause instanceof ValidationError))
			throw error;
		throw new ORPCError(error.code, {
			status: error.status,
			message: error.message,
			cause: error.cause,
			data: {
				issues: error.cause.issues.map((issue) => ({
					message: issue.message,
					path: issue.path?.map((key) =>
						typeof key === "object" ? key.key : key,
					),
					...("params" in issue && issue.params
						? { params: issue.params }
						: {}),
				})),
			},
		});
	}
});

export const publicProcedure = o.use(keepIssueParams);

const requireAuth = o.middleware(async ({ context, next }) => {
	if (!context.session?.user) {
		throw new ORPCError("UNAUTHORIZED");
	}
	return next({
		context: {
			session: context.session,
		},
	});
});

export const protectedProcedure = publicProcedure.use(requireAuth);
