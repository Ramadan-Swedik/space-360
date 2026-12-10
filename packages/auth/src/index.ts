import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import type { Database } from "@space-360/db";
import * as schema from "@space-360/db/schema/auth";
import { betterAuth } from "better-auth";
import { createAccessControl } from "better-auth/plugins/access";
import { admin } from "better-auth/plugins/admin";
import { adminAc, defaultStatements } from "better-auth/plugins/admin/access";

export type AuthConfig = {
	BETTER_AUTH_URL: string;
	BETTER_AUTH_SECRET: string;
	CORS_ORIGIN: string;
};

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

// How long a login lasts: 30 days, renewed once a day while it's used, so
// a subscriber who comes in every week stays signed in. Staff pages ask for
// a fresher login on top of this (STAFF_LOGIN_HOURS in @space-360/api).
export const SESSION_DAYS = 30;

// Sign-in tries per IP per minute, so a password can't be guessed by
// trying many.
export const SIGN_IN_TRIES_PER_MINUTE = 10;

// What each role may do through Better Auth's own admin endpoints
// (/api/auth/admin/*): only an admin lists people, sets roles or bans.
// What staff may do in the app is checked by the API (staffProcedure).
const ac = createAccessControl(defaultStatements);
const roles = {
	subscriber: ac.newRole({ user: [], session: [] }),
	reception: ac.newRole({ user: [], session: [] }),
	admin: adminAc,
};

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
		plugins: [
			// A role on every account. Sign-up can't set it: everyone starts
			// as a subscriber.
			admin({ ac, roles, defaultRole: "subscriber", adminRoles: ["admin"] }),
		],
	});
}

export type Auth = ReturnType<typeof createAuth>;
export type Session = Auth["$Infer"]["Session"];
export { isRole, ROLES, type Role, STAFF_ROLES } from "./roles";
