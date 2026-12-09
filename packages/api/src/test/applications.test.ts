import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { applications, plans, user } from "@space-360/db/schema/index";
import { seed } from "@space-360/db/seed";
import { freshTestDb, type TestDb } from "@space-360/db/test/helpers";
import { eq } from "drizzle-orm";

import { callApi, sessionOf } from "./helpers";

let db: TestDb;
const planIds: Record<string, string> = {};

const salma = sessionOf("salma");
const omar = sessionOf("omar");

const apply = (body: unknown, session = salma) =>
	callApi(db, "POST", "/api/applications", { body, session });

beforeAll(async () => {
	db = await freshTestDb();
	await seed(db);
	await db.insert(user).values([
		{ id: "salma", name: "Salma Ali", email: "salma@example.test" },
		{ id: "omar", name: "Omar Saleh", email: "omar@example.test" },
	]);
	for (const plan of await db.select().from(plans)) {
		planIds[plan.name] = plan.id;
	}
});

afterEach(async () => {
	await db.delete(applications);
	await db.update(plans).set({ active: true });
});

afterAll(async () => {
	await db.$client.end();
});

test("POST /api/applications: 201, pending, the note trimmed", async () => {
	const { status, body } = await apply({
		planId: planIds.Advanced,
		note: "  A desk by the window, please  ",
	});
	expect(status).toBe(201);
	expect(body).toMatchObject({
		status: "pending",
		note: "A desk by the window, please",
		decidedAt: null,
		plan: { id: planIds.Advanced, name: "Advanced" },
	});
});

test("a blank note is no note", async () => {
	const { body } = await apply({ planId: planIds.Pro, note: "   " });
	expect(body.note).toBeNull();
});

test("no login: 401", async () => {
	const { status, body } = await apply({ planId: planIds.Pro }, null as never);
	expect(status).toBe(401);
	expect(body.message).toBe("signInFirst");
});

test("a note over 500 characters: 400 on the note", async () => {
	const { status, body } = await apply({
		planId: planIds.Pro,
		note: "x".repeat(501),
	});
	expect(status).toBe(400);
	expect(body.data.issues).toEqual([
		expect.objectContaining({ path: ["note"], message: "noteTooLong" }),
	]);
});

test("a plan that isn't on sale, or doesn't exist: 404", async () => {
	await db.update(plans).set({ active: false }).where(eq(plans.name, "Pro"));
	const off = await apply({ planId: planIds.Pro });
	expect(off.status).toBe(404);
	expect(off.body.message).toBe("noSuchPlan");

	const none = await apply({ planId: "0195f0e2-0000-7000-8000-000000000000" });
	expect(none.status).toBe(404);
});

test("one waiting application per person: the second is 409, others still apply", async () => {
	expect((await apply({ planId: planIds.Pro })).status).toBe(201);
	const again = await apply({ planId: planIds.Ultimate });
	expect(again.status).toBe(409);
	expect(again.body.message).toBe("applicationOpen");

	expect((await apply({ planId: planIds.Pro }, omar)).status).toBe(201);
});

test("two taps at once: one 201, one 409", async () => {
	const answers = await Promise.all([
		apply({ planId: planIds.Pro }),
		apply({ planId: planIds.Pro }),
	]);
	expect(answers.map((a) => a.status).sort()).toEqual([201, 409]);
});

test("GET /api/applications/mine: only the caller's, newest first", async () => {
	await apply({ planId: planIds.Pro });
	await db.update(applications).set({
		status: "rejected",
		decidedBy: "omar",
		decidedAt: new Date(),
	});
	await apply({ planId: planIds.Advanced });
	await apply({ planId: planIds.Daily }, omar);

	const { status, body } = await callApi(db, "GET", "/api/applications/mine", {
		session: salma,
	});
	expect(status).toBe(200);
	expect(
		body.map((a: { plan: { name: string }; status: string }) => [
			a.plan.name,
			a.status,
		]),
	).toEqual([
		["Advanced", "pending"],
		["Pro", "rejected"],
	]);
});
