import { afterAll, beforeAll, expect, test } from "bun:test";
import { sql } from "drizzle-orm";

import { floors, spaceLayouts, spaces } from "../schema";
import { errorCodeOf, freshTestDb, type TestDb } from "./helpers";

let db: TestDb;

beforeAll(async () => {
	db = await freshTestDb();
});

afterAll(async () => {
	await db.$client.end();
});

test("every migration applies to an empty database", async () => {
	const tables = await db.execute<{ table_name: string }>(
		sql`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`,
	);
	const names = tables.rows.map((row) => row.table_name);
	expect(names).toEqual(
		expect.arrayContaining([
			"user",
			"floors",
			"spaces",
			"space_layouts",
			"bookings",
			"booking_attendees",
		]),
	);

	const extensions = await db.execute<{ extname: string }>(
		sql`SELECT extname FROM pg_extension WHERE extname = 'btree_gist'`,
	);
	expect(extensions.rows).toHaveLength(1);
});

test("a seat holds exactly one person", async () => {
	const [floor] = await db
		.insert(floors)
		.values({ name: "Second", level: 2 })
		.returning();
	if (!floor) throw new Error("no floor");

	const code = await errorCodeOf(
		db.insert(spaces).values({
			floorId: floor.id,
			code: "S-99",
			kind: "seat",
			name: "Seat 99",
			capacity: 2,
		}),
	);
	expect(code).toBe("23514");
});

test("a space's layout names don't repeat", async () => {
	const [floor] = await db
		.insert(floors)
		.values({ name: "First", level: 1 })
		.returning();
	if (!floor) throw new Error("no floor");
	const [hall] = await db
		.insert(spaces)
		.values({
			floorId: floor.id,
			code: "H-99",
			kind: "hall",
			name: "Test hall",
			capacity: 100,
		})
		.returning();
	if (!hall) throw new Error("no hall");

	await db
		.insert(spaceLayouts)
		.values({ spaceId: hall.id, name: "theatre", capacity: 100 });
	const code = await errorCodeOf(
		db
			.insert(spaceLayouts)
			.values({ spaceId: hall.id, name: "theatre", capacity: 80 }),
	);
	expect(code).toBe("23505");
});
