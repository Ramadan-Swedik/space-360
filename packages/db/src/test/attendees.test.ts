import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";

import { bookingAttendees, bookings, floors, spaces, user } from "../schema";
import { errorCodeOf, freshTestDb, type TestDb } from "./helpers";

type NewAttendee = typeof bookingAttendees.$inferInsert;

let db: TestDb;
let eventId: string;
let otherEventId: string;

const at = (time: string) => new Date(`2026-12-08T${time}:00+02:00`);

// A valid attendee of the first event. Each test changes only what it's about.
const attendee = (changes: Partial<NewAttendee> = {}): NewAttendee => ({
	bookingId: eventId,
	fullName: "Amal Salem",
	phone: "+218912345678",
	source: "org_list",
	...changes,
});

beforeAll(async () => {
	db = await freshTestDb();
	const [organizer] = await db
		.insert(user)
		.values({ id: "org-1", name: "Organizer", email: "org@example.test" })
		.returning();
	const [floor] = await db
		.insert(floors)
		.values({ name: "First", level: 1 })
		.returning();
	if (!organizer || !floor) throw new Error("setup");
	const [hall] = await db
		.insert(spaces)
		.values({
			floorId: floor.id,
			code: "H-1",
			kind: "hall",
			name: "Event hall",
			capacity: 64,
		})
		.returning();
	if (!hall) throw new Error("no hall");
	const event = (from: string, to: string) => ({
		spaceId: hall.id,
		userId: organizer.id,
		createdBy: organizer.id,
		kind: "event" as const,
		startsAt: at(from),
		endsAt: at(to),
	});
	const rows = await db
		.insert(bookings)
		.values([event("09:00", "12:00"), event("14:00", "17:00")])
		.returning();
	eventId = rows[0]?.id ?? "";
	otherEventId = rows[1]?.id ?? "";
});

afterEach(async () => {
	await db.delete(bookingAttendees);
});

afterAll(async () => {
	await db.$client.end();
});

test("one sign-up per phone number per event", async () => {
	await db.insert(bookingAttendees).values(attendee());

	expect(
		await errorCodeOf(
			db
				.insert(bookingAttendees)
				.values(attendee({ fullName: "Someone else" })),
		),
	).toBe("23505");
	// The same person can come to another event.
	expect(
		await errorCodeOf(
			db.insert(bookingAttendees).values(attendee({ bookingId: otherEventId })),
		),
	).toBeUndefined();
});

test("phones are stored in international form", async () => {
	for (const phone of [
		"0912345678",
		"912345678",
		"+218 91 234 5678",
		"+0912345678",
	]) {
		expect(
			await errorCodeOf(
				db.insert(bookingAttendees).values(attendee({ phone })),
			),
		).toBe("23514");
	}
});

test("a name and a phone are required until the event's details are purged", async () => {
	expect(
		await errorCodeOf(
			db.insert(bookingAttendees).values(attendee({ fullName: null })),
		),
	).toBe("23514");
	expect(
		await errorCodeOf(
			db.insert(bookingAttendees).values(attendee({ phone: null })),
		),
	).toBe("23514");

	// Purged rows keep the count: blanked phones don't collide.
	const purged = attendee({
		fullName: null,
		phone: null,
		purgedAt: new Date(),
	});
	expect(
		await errorCodeOf(db.insert(bookingAttendees).values([purged, purged])),
	).toBeUndefined();
});
