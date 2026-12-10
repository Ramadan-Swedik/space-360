// Who someone is at the venue (docs/design.md). Everyone who signs up is a
// subscriber; only an admin makes staff. Kept free of Better Auth, so the
// API and the web app can import it.
export const ROLES = ["subscriber", "reception", "admin"] as const;
export type Role = (typeof ROLES)[number];

// The people behind the desk.
export const STAFF_ROLES = ["reception", "admin"] as const satisfies Role[];

export const isRole = (value: unknown): value is Role =>
	ROLES.includes(value as Role);
