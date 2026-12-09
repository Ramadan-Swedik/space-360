import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { OpenAPIHandler } from "@orpc/openapi/fetch";
import type { Session } from "@space-360/auth";
import { freshTestDb, type TestDb } from "@space-360/db/test/helpers";
import { sql } from "drizzle-orm";

import { STAFF_LOGIN_HOURS, staffProcedure } from "../index";
import { realAuth } from "./auth-helpers";

// The staff guard with real logins: a session read by Better Auth from the
// cookie, the way the server builds the context. 401 asks who you are; 403
// asks what you may do.

const desk = new OpenAPIHandler({
	applications: staffProcedure
		.route({ method: "GET", path: "/desk" })
		.handler(() => ({ open: true })),
});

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
	auth = realAuth(db);
});

// Signs up and returns the login cookie, as a browser would keep it.
async function signUp(email = "huda@example.test") {
	const response = await auth.post("/sign-up/email", {
		name: "Huda Mansour",
		email,
		password: "a long enough password",
	});
	return response.headers.get("set-cookie")?.split(";")[0] ?? "";
}

const makeStaff = (role: string, email = "huda@example.test") =>
	db.execute(sql`UPDATE "user" SET role = ${role} WHERE email = ${email}`);

// GET /api/desk with this cookie, through Better Auth like the server.
async function openDesk(cookie?: string) {
	const session = cookie
		? ((await auth.auth.api.getSession({
				headers: new Headers({ cookie }),
			})) as Session | null)
		: null;
	const result = await desk.handle(new Request("http://localhost/api/desk"), {
		prefix: "/api",
		context: { db, session },
	});
	if (!result.matched) throw new Error("GET /api/desk didn't match");
	return {
		status: result.response.status,
		message: ((await result.response.json()) as { message?: string }).message,
	};
}

test("staff get in", async () => {
	const cookie = await signUp();
	await makeStaff("reception");
	expect(await openDesk(cookie)).toEqual({ status: 200, message: undefined });
	await makeStaff("admin");
	expect((await openDesk(cookie)).status).toBe(200);
});

test("no cookie: 401", async () => {
	expect(await openDesk()).toEqual({ status: 401, message: "signInFirst" });
});

test("a forged cookie: 401", async () => {
	const cookie = await signUp();
	await makeStaff("reception");
	// Better Auth signs the session token; change one character and the
	// signature no longer matches.
	const last = cookie.at(-4) === "A" ? "B" : "A";
	const forged = `${cookie.slice(0, -4)}${last}${cookie.slice(-3)}`;
	expect(forged).not.toBe(cookie);
	expect(await openDesk(forged)).toEqual({
		status: 401,
		message: "signInFirst",
	});
	// A made-up token with no signature at all.
	expect(
		(await openDesk("better-auth.session_token=made-up-token")).status,
	).toBe(401);
});

test("an expired login: 401", async () => {
	const cookie = await signUp();
	await makeStaff("reception");
	// Written as Better Auth writes it (a Date), so the clocks agree.
	const aMinuteAgo = new Date(Date.now() - 60_000);
	await db.execute(sql`UPDATE session SET expires_at = ${aMinuteAgo}`);
	expect(await openDesk(cookie)).toEqual({
		status: 401,
		message: "signInFirst",
	});
});

test("signed in but not staff: 403", async () => {
	const cookie = await signUp();
	expect(await openDesk(cookie)).toEqual({ status: 403, message: "staffOnly" });
});

test(`a staff login older than ${STAFF_LOGIN_HOURS} hours: 401, sign in again`, async () => {
	const cookie = await signUp();
	await makeStaff("reception");
	const nineHoursAgo = new Date(Date.now() - 9 * 60 * 60_000);
	await db.execute(sql`UPDATE session SET created_at = ${nineHoursAgo}`);
	expect(await openDesk(cookie)).toEqual({
		status: 401,
		message: "staffSignInAgain",
	});
});

test("a person an admin bans is signed out at once", async () => {
	const cookie = await signUp();
	await makeStaff("reception");
	expect((await openDesk(cookie)).status).toBe(200);

	const adminCookie = await signUp("admin@example.test");
	await makeStaff("admin", "admin@example.test");
	const huda = await db.execute<{ id: string }>(
		sql`SELECT id FROM "user" WHERE email = 'huda@example.test'`,
	);
	const banned = await auth.post(
		"/admin/ban-user",
		{ userId: huda.rows[0]?.id },
		{ cookie: adminCookie },
	);
	expect(banned.status).toBe(200);
	expect((await openDesk(cookie)).status).toBe(401);
});
