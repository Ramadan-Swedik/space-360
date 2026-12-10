import { ORPCError, os, ValidationError } from "@orpc/server";

import {
	isStaffLoginTooOld,
	STAFF_LOGIN_HOURS,
	STAFF_ROLES,
} from "@space-360/auth/roles";

import type { Context } from "./context";
import { refusal } from "./field-error";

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

// 401 asks who you are: no session, an expired one or a forged cookie all
// reach here as no session (Better Auth checks the cookie's signature and
// the session's expiry).
const requireAuth = o.middleware(async ({ context, next }) => {
	if (!context.session?.user) {
		throw refusal("UNAUTHORIZED", "signInFirst");
	}
	return next({
		context: {
			session: context.session,
		},
	});
});

export const protectedProcedure = publicProcedure.use(requireAuth);

// The staff login's age limit (packages/auth/src/roles.ts).
export { STAFF_LOGIN_HOURS };

// 403 asks what you may do: signed in, but not staff. The role comes from
// the database with the session, never from anything the browser sends.
export const staffProcedure = protectedProcedure.use(
	async ({ context, next }) => {
		const { user, session } = context.session;
		if (!(STAFF_ROLES as readonly string[]).includes(user.role ?? "")) {
			throw refusal("FORBIDDEN", "staffOnly");
		}
		if (isStaffLoginTooOld(session.createdAt)) {
			throw refusal("UNAUTHORIZED", "staffSignInAgain");
		}
		return next();
	},
);
