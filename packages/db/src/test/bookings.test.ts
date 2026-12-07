import { afterAll, beforeAll, expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";

import { bookings, floors, spaceLayouts, spaces, user } from "../schema";
import { errorCodeOf, freshTestDb, type TestDb } from "./helpers";

type NewBooking = typeof bookings.$inferInsert;

let db: TestDb;
let staffId: string;
let hallId: string;
let roomId: string;
let hallLayoutId: string;

// Libya is UTC+2 all year.
const at = (time: string) => new Date(`2026-12-08T${time}:00+02:00`);

// A valid booking of the meeting room, 09:00-11:00, made and owned by staff.
// Each test changes only what it is about.
function booking(changes: Partial<NewBooking> = {}): NewBooking {
	return {
		spaceId: roomId,
		userId: staffId,
		kind: "room",
		startsAt: at("09:00"),
		endsAt: at("11:00"),
		createdBy: staffId,
		...changes,
	};
}

function insertOne<T>(rows: T[]): T {
	const [row] = rows;
	if (!row) throw new Error("insert returned no row");
	return row;
}

beforeAll(async () => {
	db = await freshTestDb();
	staffId = insertOne(
		await db
			.insert(user)
			.values({ id: "staff-1", name: "Reception", email: "desk@example.test" })
			.returning(),
	).id;
	const floor = insertOne(
		await db.insert(floors).values({ name: "First", level: 1 }).returning(),
	);
	const [hall, room] = await db
		.insert(spaces)
		.values([
			{
				floorId: floor.id,
				code: "H-1",
				kind: "hall",
				name: "Event hall",
				capacity: 64,
			},
			{
				floorId: floor.id,
				code: "M-1",
				kind: "meeting_room",
				name: "Meeting room",
				capacity: 14,
			},
		])
		.returning();
	if (!hall || !room) throw new Error("no spaces");
	hallId = hall.id;
	roomId = room.id;
	hallLayoutId = insertOne(
		await db
			.insert(spaceLayouts)
			.values({ spaceId: hallId, name: "theatre", capacity: 64 })
			.returning(),
	).id;
});

afterAll(async () => {
	await db.$client.end();
});

test("the database makes the period from starts_at and ends_at", async () => {
	const { id } = insertOne(
		await db.insert(bookings).values(booking()).returning(),
	);
	const result = await db.execute<{ ok: boolean }>(
		sql`SELECT lower(period) = starts_at AND upper(period) = ends_at
			AND lower_inc(period) AND NOT upper_inc(period) AS ok
			FROM bookings WHERE id = ${id}`,
	);
	expect(result.rows[0]?.ok).toBe(true);
	await db.delete(bookings).where(eq(bookings.id, id));
});

test("a booking ends after it starts", async () => {
	// Same start and end makes an empty range, which never overlaps anything;
	// the CHECK stops it (23514).
	expect(
		await errorCodeOf(
			db.insert(bookings).values(booking({ endsAt: at("09:00") })),
		),
	).toBe("23514");
	// An end before the start fails earlier, while PostgreSQL builds the
	// period: tstzrange() refuses it (22000). The API checks the order first.
	expect(
		await errorCodeOf(
			db.insert(bookings).values(booking({ endsAt: at("08:00") })),
		),
	).toBe("22000");
});

test("a booking has exactly one owner: an account or a walk-in", async () => {
	const both = booking({ walkInName: "Daily customer" });
	expect(await errorCodeOf(db.insert(bookings).values(both))).toBe("23514");

	const neither = booking({ userId: null });
	expect(await errorCodeOf(db.insert(bookings).values(neither))).toBe("23514");

	const walkIn = booking({
		userId: null,
		walkInName: "Daily customer",
		walkInPhone: "0910000000",
		kind: "seat_day",
	});
	expect(await errorCodeOf(db.insert(bookings).values(walkIn))).toBeUndefined();
});

test("the chosen layout belongs to the booked space", async () => {
	const ownLayout = booking({
		spaceId: hallId,
		layoutId: hallLayoutId,
		kind: "event",
		startsAt: at("13:00"),
		endsAt: at("15:00"),
	});
	expect(
		await errorCodeOf(db.insert(bookings).values(ownLayout)),
	).toBeUndefined();

	const otherSpacesLayout = booking({ layoutId: hallLayoutId });
	expect(await errorCodeOf(db.insert(bookings).values(otherSpacesLayout))).toBe(
		"23503",
	);
});

test("only events get a public sign-up page", async () => {
	const room = booking({ signupSlug: "open-day" });
	expect(await errorCodeOf(db.insert(bookings).values(room))).toBe("23514");
});
