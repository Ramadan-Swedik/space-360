import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { eq } from "drizzle-orm";

import { applications, plans, user } from "../schema";
import { seed } from "../seed";
import { errorCodeOf, freshTestDb, type TestDb } from "./helpers";

let db: TestDb;
let proId: string;

const decided = (status: "accepted" | "rejected" | "waitlisted") => ({
	status,
	decidedBy: "desk-1",
	decidedAt: new Date(),
});

beforeAll(async () => {
	db = await freshTestDb();
	await seed(db);
	await db.insert(user).values([
		{ id: "salma", name: "Salma Ali", email: "salma@example.test" },
		{
			id: "desk-1",
			name: "Huda",
			email: "desk@example.test",
			role: "reception",
		},
	]);
	const [pro] = await db.select().from(plans).where(eq(plans.name, "Pro"));
	proId = pro?.id ?? "";
});

afterEach(async () => {
	await db.delete(applications);
});

afterAll(async () => {
	await db.$client.end();
});

test("one open application per person; decided ones don't count", async () => {
	await db.insert(applications).values({ userId: "salma", planId: proId });
	expect(
		await errorCodeOf(
			db.insert(applications).values({ userId: "salma", planId: proId }),
		),
	).toBe("23505");

	// Waitlisted is still open.
	await db.update(applications).set(decided("waitlisted"));
	expect(
		await errorCodeOf(
			db.insert(applications).values({ userId: "salma", planId: proId }),
		),
	).toBe("23505");

	// Rejected isn't: the person may ask again.
	await db.update(applications).set(decided("rejected"));
	expect(
		await errorCodeOf(
			db.insert(applications).values({ userId: "salma", planId: proId }),
		),
	).toBeUndefined();
});

test("who decided and when go together, and only on a decided application", async () => {
	const [row] = await db
		.insert(applications)
		.values({ userId: "salma", planId: proId })
		.returning();
	const where = eq(applications.id, row?.id ?? "");

	expect(
		await errorCodeOf(
			db.update(applications).set({ status: "accepted" }).where(where),
		),
	).toBe("23514");
	expect(
		await errorCodeOf(
			db
				.update(applications)
				.set({ status: "accepted", decidedBy: "desk-1" })
				.where(where),
		),
	).toBe("23514");
	expect(
		await errorCodeOf(
			db
				.update(applications)
				.set({ decidedBy: "desk-1", decidedAt: new Date() })
				.where(where),
		),
	).toBe("23514");
	expect(
		await errorCodeOf(
			db.update(applications).set(decided("accepted")).where(where),
		),
	).toBeUndefined();
});

test("a note is at most 500 characters, and a plan with applications can't be deleted", async () => {
	expect(
		await errorCodeOf(
			db
				.insert(applications)
				.values({ userId: "salma", planId: proId, note: "x".repeat(501) }),
		),
	).toBe("23514");

	// ON DELETE RESTRICT refuses with restrict_violation.
	await db.insert(applications).values({ userId: "salma", planId: proId });
	expect(await errorCodeOf(db.delete(plans).where(eq(plans.id, proId)))).toBe(
		"23001",
	);
});
