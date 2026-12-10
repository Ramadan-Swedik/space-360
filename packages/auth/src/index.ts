import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import type { Database } from "@space-360/db";
import * as schema from "@space-360/db/schema/auth";
import { betterAuth } from "better-auth";
import {
	APIError,
	createAuthMiddleware,
	getSessionFromCtx,
} from "better-auth/api";
import { createAccessControl } from "better-auth/plugins/access";
import { admin } from "better-auth/plugins/admin";
import { adminAc, defaultStatements } from "better-auth/plugins/admin/access";

import { isStaffLoginTooOld } from "./roles";

export type AuthConfig = {
	BETTER_AUTH_URL: string;
	BETTER_AUTH_SECRET: string;
	CORS_ORIGIN: string;
};

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

// How long a login lasts: 30 days, renewed once a day while it's used, so
// a subscriber who comes in every week stays signed in. Staff pages ask for
// a fresher login on top of this (STAFF_LOGIN_HOURS in ./roles).
export const SESSION_DAYS = 30;

// Sign-in tries per IP per minute, so a password can't be guessed by
// trying many.
export const SIGN_IN_TRIES_PER_MINUTE = 10;

// What each role may do through Better Auth's own admin endpoints
// (/api/auth/admin/*): only an admin lists people, sets roles or bans.
// No one impersonates: it would hand out a fresh login, around the staff
// login's age limit, and the venue has no need for it.
// What staff may do in the app is checked by the API (staffProcedure).
const ac = createAccessControl(defaultStatements);
const roles = {
	subscriber: ac.newRole({ user: [], session: [] }),
	reception: ac.newRole({ user: [], session: [] }),
	admin: ac.newRole({
		user: adminAc.statements.user.filter(
			(action) => !action.startsWith("impersonate"),
		),
		session: adminAc.statements.session,
	}),
};

// The staff login's age limit on Better Auth's admin endpoints too, so an
// admin laptop left signed in for days can't set roles or passwords.
const freshStaffLoginForAdmin = createAuthMiddleware(async (ctx) => {
	if (!ctx.path.startsWith("/admin/")) return;
	const signedIn = await getSessionFromCtx(ctx);
	if (signedIn && isStaffLoginTooOld(signedIn.session.createdAt)) {
		throw new APIError("UNAUTHORIZED", { message: "Sign in again" });
	}
});

export function createAuth(
	env: AuthConfig,
	database: Database,
	desktopOrigins: readonly string[] = [],
) {
	return betterAuth({
		database: drizzleAdapter(database, {
			provider: "pg",
			schema,
		}),
		trustedOrigins: [env.CORS_ORIGIN, ...desktopOrigins],
		emailAndPassword: { enabled: true },
		secret: env.BETTER_AUTH_SECRET,
		baseURL: env.BETTER_AUTH_URL,
		session: {
			expiresIn: SESSION_DAYS * DAY,
			updateAge: DAY,
		},
		// Better Auth limits only in production by default; on everywhere,
		// so tests prove it. Its memory store is enough for one server.
		rateLimit: {
			enabled: true,
			window: MINUTE,
			max: 100,
			customRules: {
				"/sign-in/email": { window: MINUTE, max: SIGN_IN_TRIES_PER_MINUTE },
			},
		},
		advanced: {
			// The cookie carries the session id: scripts can't read it
			// (HttpOnly), it goes over https only (Secure; browsers allow
			// http://localhost), and another site can't send it with a post
			// to us (Lax). The web app and the API are one site: localhost
			// in development, one domain in production.
			defaultCookieAttributes: {
				sameSite: "lax",
				secure: true,
				httpOnly: true,
			},
		},
		hooks: { before: freshStaffLoginForAdmin },
		plugins: [
			// A role on every account. Sign-up can't set it: everyone starts
			// as a subscriber.
			admin({ ac, roles, defaultRole: "subscriber", adminRoles: ["admin"] }),
		],
	});
}

export type Auth = ReturnType<typeof createAuth>;
export type Session = Auth["$Infer"]["Session"];
export {
	isRole,
	isStaffLoginTooOld,
	ROLES,
	type Role,
	STAFF_LOGIN_HOURS,
	STAFF_ROLES,
} from "./roles";
