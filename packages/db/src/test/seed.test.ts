import { afterAll, beforeAll, expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";

import { floors, spaceLayouts, spaces } from "../schema";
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
