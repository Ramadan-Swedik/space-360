import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { SIGN_IN_TRIES_PER_MINUTE } from "@space-360/auth";
import { freshTestDb, type TestDb } from "@space-360/db/test/helpers";
import { sql } from "drizzle-orm";

import { realAuth } from "./auth-helpers";

// The login through the real Better Auth, the way a browser meets it: the
// cookie it sets, and what it answers to a wrong password or too many tries.

let db: TestDb;
let auth: ReturnType<typeof realAuth>;

beforeAll(async () => {
	db = await freshTestDb();
});
afterAll(async () => {
	await db.$client.end();
});
beforeEach(async () => {
	await db.execute(sql`DELETE FROM "user"`);
	// A new instance each test, from its own address: Better Auth's try
	// counters are kept per address.
	auth = realAuth(db);
});

const salma = {
	name: "Salma Ali",
	email: "salma@example.test",
	password: "a long enough password",
};

test("the login cookie can't be read by scripts, goes over https only and stays on our site", async () => {
	const response = await auth.post("/sign-up/email", salma);
	expect(response.status).toBe(200);
	const cookie = response.headers.get("set-cookie") ?? "";
	expect(cookie).toContain("better-auth.session_token=");
	expect(cookie).toContain("HttpOnly");
	expect(cookie).toContain("Secure");
	expect(cookie).toContain("SameSite=Lax");
	// 30 days.
	expect(cookie).toContain("Max-Age=2592000");
});

test("a wrong password gets 401, with the same answer as an unknown email", async () => {
	await auth.post("/sign-up/email", salma);
	const wrong = await auth.post("/sign-in/email", {
		email: salma.email,
		password: "not the password",
	});
	const unknown = await auth.post("/sign-in/email", {
		email: "nobody@example.test",
		password: "not the password",
	});
	expect(wrong.status).toBe(401);
	expect(unknown.status).toBe(401);
	expect(await wrong.json()).toEqual(await unknown.json());
});

test(`after ${SIGN_IN_TRIES_PER_MINUTE} sign-in tries in a minute, the next from that address gets 429`, async () => {
	const tryOnce = (ip: string) =>
		auth.post(
			"/sign-in/email",
			{ email: salma.email, password: "a guess" },
			{ ip },
		);
	for (let n = 0; n < SIGN_IN_TRIES_PER_MINUTE; n++) {
		expect((await tryOnce("10.9.0.7")).status).toBe(401);
	}
	expect((await tryOnce("10.9.0.7")).status).toBe(429);
	// Another address isn't held up by this one.
	expect((await tryOnce("10.9.0.8")).status).toBe(401);
});

test("everyone who signs up is a subscriber; a sign-up asking for a role is refused", async () => {
	const asking = await auth.post("/sign-up/email", { ...salma, role: "admin" });
	expect(asking.status).toBe(400);
	expect(((await asking.json()) as { code: string }).code).toBe(
		"FIELD_NOT_ALLOWED",
	);

	expect((await auth.post("/sign-up/email", salma)).status).toBe(200);
	const rows = await db.execute<{ role: string }>(
		sql`SELECT role FROM "user" WHERE email = ${salma.email}`,
	);
	expect(rows.rows).toEqual([{ role: "subscriber" }]);
});

test("a subscriber can't make anyone staff through Better Auth's admin endpoints", async () => {
	const signedUp = await auth.post("/sign-up/email", salma);
	const cookie = signedUp.headers.get("set-cookie")?.split(";")[0] ?? "";
	const { id } = ((await signedUp.json()) as { user: { id: string } }).user;
	const response = await auth.post(
		"/admin/set-role",
		{ userId: id, role: "admin" },
		{ cookie },
	);
	expect(response.status).toBe(403);
});

test("the database refuses a role the venue doesn't have", async () => {
	await auth.post("/sign-up/email", salma);
	const promote = async () =>
		db.execute(
			sql`UPDATE "user" SET role = 'owner' WHERE email = ${salma.email}`,
		);
	await expect(promote()).rejects.toThrow();
});

test("staff are made on the server: a new account gets a hashed password", async () => {
	const { setStaff } = await import("@space-360/auth/staff");
	const huda = {
		email: "Desk@Example.test",
		name: "Huda Mansour",
		role: "reception" as const,
		password: "a long enough password",
	};
	expect(await setStaff(auth.auth, db as never, huda)).toBe("created");
	const rows = await db.execute<{ role: string; password: string }>(
		sql`SELECT u.role, a.password FROM "user" u JOIN account a ON a.user_id = u.id WHERE u.email = 'desk@example.test'`,
	);
	expect(rows.rows[0]?.role).toBe("reception");
	expect(rows.rows[0]?.password).not.toContain(huda.password);

	// Signs in with that password.
	const signedIn = await auth.post("/sign-in/email", {
		email: "desk@example.test",
		password: huda.password,
	});
	expect(signedIn.status).toBe(200);

	// Back to a subscriber: no password needed, and the login ends.
	expect(
		await setStaff(auth.auth, db as never, {
			email: "desk@example.test",
			name: "Huda Mansour",
			role: "subscriber",
		}),
	).toBe("updated");
	const after = await db.execute<{ role: string; sessions: number }>(
		sql`SELECT role, (SELECT count(*)::int FROM session) AS sessions FROM "user" WHERE email = 'desk@example.test'`,
	);
	expect(after.rows).toEqual([{ role: "subscriber", sessions: 0 }]);
});

test("someone who signed up first with a staff address doesn't become staff", async () => {
	const { setStaff } = await import("@space-360/auth/staff");
	// Sign-up checks no email: anyone can take desk@… before the venue does.
	const taken = await auth.post("/sign-up/email", {
		name: "Not Huda",
		email: "desk@example.test",
		password: "the taker's password",
	});
	const takersCookie = taken.headers.get("set-cookie")?.split(";")[0] ?? "";
	const takersLogin = () =>
		auth.auth.api.getSession({
			headers: new Headers({ cookie: takersCookie }),
		});
	expect(await takersLogin()).not.toBeNull();

	const desk = {
		email: "desk@example.test",
		name: "Huda Mansour",
		role: "reception" as const,
	};
	// Made staff, it must get a password only the venue knows...
	await expect(setStaff(auth.auth, db as never, desk)).rejects.toThrow(
		"give it a new password",
	);
	expect(
		await setStaff(auth.auth, db as never, {
			...desk,
			password: "the venue's password",
		}),
	).toBe("updated");

	// ...and the taker's login and password stop working.
	expect(await takersLogin()).toBeNull();
	const withTakersPassword = await auth.post("/sign-in/email", {
		email: "desk@example.test",
		password: "the taker's password",
	});
	expect(withTakersPassword.status).toBe(401);
	const withVenuesPassword = await auth.post("/sign-in/email", {
		email: "desk@example.test",
		password: "the venue's password",
	});
	expect(withVenuesPassword.status).toBe(200);
});
