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
	// A new instance each test: the try counter starts at zero.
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
		expect((await tryOnce("10.0.0.7")).status).toBe(401);
	}
	expect((await tryOnce("10.0.0.7")).status).toBe(429);
	// Another address isn't held up by this one.
	expect((await tryOnce("10.0.0.8")).status).toBe(401);
});
