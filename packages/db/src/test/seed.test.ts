import { afterAll, beforeAll, expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";

import { floors, plans, spaceLayouts, spaces } from "../schema";
import { seed } from "../seed";
import { freshTestDb, type TestDb } from "./helpers";

let db: TestDb;

beforeAll(async () => {
	db = await freshTestDb();
});

afterAll(async () => {
	await db.$client.end();
});

async function countSpacesByKind() {
	const result = await db.execute<{ kind: string; count: number }>(
		sql`SELECT kind, count(*)::int AS count FROM spaces GROUP BY kind ORDER BY kind`,
	);
	return Object.fromEntries(result.rows.map((row) => [row.kind, row.count]));
}

test("seeds the three floors, 20 desks, the hall and the roof meeting room", async () => {
	await seed(db);

	expect((await db.select().from(floors)).map((f) => f.name).sort()).toEqual([
		"1st floor",
		"2nd floor",
		"Roof",
	]);
	expect(await countSpacesByKind()).toEqual({
		seat: 20,
		meeting_room: 1,
		hall: 1,
	});
	expect(await db.select().from(spaceLayouts)).toHaveLength(1);
});

test("seeding again adds nothing and keeps the admin's edits", async () => {
	await db
		.update(spaces)
		.set({ hourlyPriceLyd: "40.00" })
		.where(eq(spaces.code, "M-01"));

	await seed(db);

	expect(await countSpacesByKind()).toEqual({
		seat: 20,
		meeting_room: 1,
		hall: 1,
	});
	expect(await db.select().from(floors)).toHaveLength(3);
	expect(await db.select().from(spaceLayouts)).toHaveLength(1);
	const [room] = await db.select().from(spaces).where(eq(spaces.code, "M-01"));
	expect(room?.hourlyPriceLyd).toBe("40.00");
});

test("seeds the contract's plans, and seeding again keeps the admin's prices", async () => {
	await seed(db);
	await db
		.update(plans)
		.set({ priceLyd: "550.00" })
		.where(eq(plans.name, "Pro"));
	await seed(db);

	const rows = await db
		.select({
			name: plans.name,
			price: plans.priceLyd,
			days: plans.durationDays,
			pages: plans.freePrintPages,
			locker: plans.lockerIncluded,
		})
		.from(plans)
		.orderBy(plans.priceLyd);
	expect(rows).toEqual([
		{ name: "Daily", price: "50.00", days: 1, pages: 0, locker: false },
		{ name: "Pro", price: "550.00", days: 30, pages: 15, locker: false },
		{ name: "Advanced", price: "750.00", days: 30, pages: 45, locker: true },
		{ name: "Ultimate", price: "900.00", days: 30, pages: 80, locker: true },
	]);
});

test("a plan's length must match its unit, and no price goes below zero", async () => {
	const pro = {
		name: "Broken",
		billingUnit: "month" as const,
		priceLyd: "1.00",
		printPagePriceLyd: "0.50",
		internetMbps: 8,
	};
	await expect(
		db
			.insert(plans)
			.values({ ...pro, durationDays: 31 })
			.execute(),
	).rejects.toThrow();
	await expect(
		db
			.insert(plans)
			.values({ ...pro, durationDays: 30, priceLyd: "-1.00" })
			.execute(),
	).rejects.toThrow();
});
