// Who someone is at the venue (docs/design.md). Everyone who signs up is a
// subscriber; only an admin makes staff. Kept free of Better Auth, so the
// API and the web app can import it.
export const ROLES = ["subscriber", "reception", "admin"] as const;
export type Role = (typeof ROLES)[number];

// The people behind the desk.
export const STAFF_ROLES = ["reception", "admin"] as const satisfies Role[];

// A staff login is good for this long, then asks to sign in again, so a
// desk laptop left signed in doesn't stay open for a month. Checked on the
// API's staff routes (staffProcedure) and on Better Auth's admin endpoints.
export const STAFF_LOGIN_HOURS = 8;

export const isStaffLoginTooOld = (
	signedInAt: Date | string,
	now = new Date(),
) =>
	now.getTime() - new Date(signedInAt).getTime() >
	STAFF_LOGIN_HOURS * 60 * 60 * 1000;

export const isRole = (value: unknown): value is Role =>
	ROLES.includes(value as Role);
