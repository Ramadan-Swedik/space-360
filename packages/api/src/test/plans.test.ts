import { afterAll, beforeAll, expect, test } from "bun:test";
import { plans } from "@space-360/db/schema/index";
import { seed } from "@space-360/db/seed";
import { freshTestDb, type TestDb } from "@space-360/db/test/helpers";
import { eq } from "drizzle-orm";

import { callApi } from "./helpers";

let db: TestDb;

beforeAll(async () => {
	db = await freshTestDb();
	await seed(db);
});

afterAll(async () => {
	await db.$client.end();
});

test("GET /api/plans: anyone sees the plans on sale, cheapest first", async () => {
	await db.update(plans).set({ active: false }).where(eq(plans.name, "Pro"));

	const { status, body } = await callApi(db, "GET", "/api/plans");
	expect(status).toBe(200);
	expect(body.map((p: { name: string }) => p.name)).toEqual([
		"Daily",
		"Advanced",
		"Ultimate",
	]);
	expect(body[2]).toMatchObject({
		name: "Ultimate",
		priceLyd: "900.00",
		durationDays: 30,
		freeMeetingMinutes: 1200,
		deviceLimit: null,
		lockerIncluded: true,
	});
	expect(body[0]).not.toHaveProperty("active");
});
