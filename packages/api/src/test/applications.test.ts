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
const desk = sessionOf("desk", { role: "reception" });

const apply = (body: unknown, session = salma) =>
	callApi(db, "POST", "/api/applications", { body, session });

beforeAll(async () => {
	db = await freshTestDb();
	await seed(db);
	await db.insert(user).values([
		{ id: "salma", name: "Salma Ali", email: "salma@example.test" },
		{ id: "omar", name: "Omar Saleh", email: "omar@example.test" },
		{ id: "desk", name: "Huda", email: "desk@example.test", role: "reception" },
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

const list = (query = "", session = desk) =>
	callApi(db, "GET", `/api/applications${query}`, { session });

// n people, each with one application made a minute apart, oldest first.
async function manyApplicants(n: number) {
	const people = Array.from({ length: n }, (_, i) => ({
		id: `person-${i}`,
		name: `Person ${i}`,
		email: `person-${i}@example.test`,
	}));
	await db.insert(user).values(people).onConflictDoNothing();
	const start = Date.now() - n * 60_000;
	await db.insert(applications).values(
		people.map((person, i) => ({
			userId: person.id,
			planId: planIds.Pro as string,
			createdAt: new Date(start + i * 60_000),
		})),
	);
}

test("GET /api/applications: staff see the queue, oldest first, with who and which plan", async () => {
	await manyApplicants(3);
	const { status, body } = await list("?status=pending");
	expect(status).toBe(200);
	expect(body.total).toBe(3);
	expect(
		body.items.map((a: { applicant: { name: string } }) => a.applicant.name),
	).toEqual(["Person 0", "Person 1", "Person 2"]);
	expect(body.items[0]).toMatchObject({
		status: "pending",
		plan: { name: "Pro" },
		applicant: { email: "person-0@example.test" },
	});
});

test("20 to a page; ?page=2 has the rest", async () => {
	await manyApplicants(23);
	const first = await list("?status=pending");
	expect(first.body).toMatchObject({ total: 23, page: 1, pageSize: 20 });
	expect(first.body.items).toHaveLength(20);
	const second = await list("?status=pending&page=2");
	expect(
		second.body.items.map(
			(a: { applicant: { name: string } }) => a.applicant.name,
		),
	).toEqual(["Person 20", "Person 21", "Person 22"]);
});

test("the status filter, and a made-up status or page is 400", async () => {
	await manyApplicants(2);
	await db
		.update(applications)
		.set({ status: "accepted", decidedBy: "desk", decidedAt: new Date() })
		.where(eq(applications.userId, "person-0"));

	expect((await list("?status=accepted")).body.total).toBe(1);
	// The cards' counts don't depend on the filter.
	expect((await list("?status=accepted")).body.counts).toEqual({
		pending: 1,
		waitlisted: 0,
		accepted: 1,
		rejected: 0,
	});
	expect((await list("?status=pending")).body.total).toBe(1);
	expect((await list()).body.total).toBe(2);
	expect((await list("?status=approved")).status).toBe(400);
	expect((await list("?page=0")).status).toBe(400);
});

test("a subscriber: 403; no login: 401", async () => {
	const subscriber = await list("", salma);
	expect(subscriber.status).toBe(403);
	expect(subscriber.body.message).toBe("staffOnly");
	expect((await list("", null as never)).status).toBe(401);
});

const decide = (id: string, status: string, session = desk) =>
	callApi(db, "PATCH", `/api/applications/${id}`, {
		body: { status },
		session,
	});

async function oneApplication() {
	const { body } = await apply({ planId: planIds.Pro });
	return body.id as string;
}

test("PATCH /api/applications/:id: staff accept, and who and when are kept", async () => {
	const id = await oneApplication();
	const { status, body } = await decide(id, "accepted");
	expect(status).toBe(200);
	expect(body).toMatchObject({ id, status: "accepted", plan: { name: "Pro" } });
	expect(body.decidedAt).not.toBeNull();
	const [row] = await db
		.select()
		.from(applications)
		.where(eq(applications.id, id));
	expect(row?.decidedBy).toBe("desk");

	// The person sees it, and may apply again.
	const mine = await callApi(db, "GET", "/api/applications/mine", {
		session: salma,
	});
	expect(mine.body[0].status).toBe("accepted");
	expect((await apply({ planId: planIds.Advanced })).status).toBe(201);
});

test("waitlisted stays open: it can still be accepted or rejected", async () => {
	const id = await oneApplication();
	expect((await decide(id, "waitlisted")).body.status).toBe("waitlisted");
	expect((await apply({ planId: planIds.Ultimate })).status).toBe(409);
	expect((await decide(id, "rejected")).body.status).toBe("rejected");
});

test("the same answer again is 200; a different answer to a final one is 409", async () => {
	const id = await oneApplication();
	await decide(id, "accepted");
	expect((await decide(id, "accepted")).status).toBe(200);

	const changed = await decide(id, "rejected");
	expect(changed.status).toBe(409);
	expect(changed.body.message).toBe("alreadyDecided");
	expect((await decide(id, "waitlisted")).status).toBe(409);
});

test("two staff answering at once: one wins, the other is told", async () => {
	const id = await oneApplication();
	const answers = await Promise.all([
		decide(id, "accepted"),
		decide(id, "rejected", sessionOf("desk", { role: "admin" })),
	]);
	expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
});

test("no such application: 404; a made-up answer: 400", async () => {
	const none = await decide("0195f0e2-0000-7000-8000-000000000000", "accepted");
	expect(none.status).toBe(404);
	expect(none.body.message).toBe("noSuchApplication");

	const id = await oneApplication();
	expect((await decide(id, "pending")).status).toBe(400);
	expect((await decide(id, "approved")).status).toBe(400);
});

test("a subscriber can't decide, not even their own: 403; no login: 401", async () => {
	const id = await oneApplication();
	expect((await decide(id, "accepted", salma)).status).toBe(403);
	expect((await decide(id, "accepted", null as never)).status).toBe(401);
	const [row] = await db
		.select()
		.from(applications)
		.where(eq(applications.id, id));
	expect(row?.status).toBe("pending");
});
