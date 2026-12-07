import { afterAll, beforeAll, expect, test } from "bun:test";
import { bookings, floors, spaces, user } from "@space-360/db/schema/index";
import { freshTestDb, type TestDb } from "@space-360/db/test/helpers";

import { callApi, libyaTime, sessionOf } from "./helpers";

// Far from today, so "hasn't ended yet" holds whenever the tests run.
const DAY = "2099-01-15";
const before = "2099-01-14";
const after = "2099-01-16";

let db: TestDb;
const me = sessionOf("customer-1");
const someoneElse = sessionOf("customer-2");
const ids: Record<string, string> = {};

beforeAll(async () => {
	db = await freshTestDb();
	await db.insert(user).values([
		{ id: "customer-1", name: "Me", email: "me@example.test" },
		{ id: "customer-2", name: "Other", email: "other@example.test" },
	]);
	const [floor] = await db
		.insert(floors)
		.values({ name: "Roof", level: 3 })
		.returning();
	if (!floor) throw new Error("no floor");
	const [room, hall] = await db
		.insert(spaces)
		.values([
			{
				floorId: floor.id,
				code: "M-01",
				kind: "meeting_room",
				name: "Meeting room",
				capacity: 14,
			},
			{
				floorId: floor.id,
				code: "H-01",
				kind: "hall",
				name: "Hall",
				capacity: 64,
			},
		])
		.returning();
	if (!room || !hall) throw new Error("no spaces");

	const booking = (
		name: string,
		spaceId: string,
		owner: string,
		from: [string, string],
		to: [string, string],
		status: "held" | "confirmed" | "cancelled" = "held",
	) => ({
		name,
		row: {
			spaceId,
			userId: owner,
			kind: spaceId === room.id ? ("room" as const) : ("event" as const),
			startsAt: new Date(libyaTime(...from)),
			endsAt: new Date(libyaTime(...to)),
			status,
			createdBy: owner,
		},
	});
	const fixtures = [
		booking("morning", room.id, "customer-1", [DAY, "09:00"], [DAY, "11:00"]),
		// Starts the evening before and runs past midnight into DAY.
		booking(
			"overnightIn",
			hall.id,
			"customer-2",
			[before, "23:00"],
			[DAY, "01:00"],
			"confirmed",
		),
		// Starts late on DAY and runs into the next day.
		booking(
			"lateNight",
			room.id,
			"customer-2",
			[DAY, "23:30"],
			[after, "00:30"],
		),
		// Ends exactly when DAY starts: not part of it.
		booking(
			"endsAtMidnight",
			room.id,
			"customer-2",
			[before, "22:00"],
			[DAY, "00:00"],
		),
		// Starts exactly when DAY ends: not part of it.
		booking(
			"nextDay",
			hall.id,
			"customer-2",
			[after, "00:00"],
			[after, "02:00"],
		),
		booking(
			"cancelled",
			room.id,
			"customer-1",
			[DAY, "12:00"],
			[DAY, "13:00"],
			"cancelled",
		),
		// Mine, but already over.
		booking(
			"past",
			room.id,
			"customer-1",
			["2020-01-15", "09:00"],
			["2020-01-15", "10:00"],
		),
	];
	const rows = await db
		.insert(bookings)
		.values(fixtures.map((fixture) => fixture.row))
		.returning({ id: bookings.id });
	fixtures.forEach((fixture, i) => {
		const row = rows[i];
		if (!row) throw new Error("missing booking");
		ids[fixture.name] = row.id;
	});
});

afterAll(async () => {
	await db.$client.end();
});

test("a day's board: every booking that holds a space for part of the Libyan day", async () => {
	const { status, body } = await callApi(
		db,
		"GET",
		`/api/bookings?date=${DAY}`,
		{
			session: me,
		},
	);

	expect(status).toBe(200);
	expect(body.map((booking: { id: string }) => booking.id)).toEqual([
		ids.overnightIn,
		ids.morning,
		ids.lateNight,
	]);
});

test("the board marks the caller's own bookings and never says who booked", async () => {
	const { body } = await callApi(db, "GET", `/api/bookings?date=${DAY}`, {
		session: someoneElse,
	});

	expect(body.map((booking: { mine: boolean }) => booking.mine)).toEqual([
		true,
		false,
		true,
	]);
	for (const booking of body) {
		expect(Object.keys(booking).sort()).toEqual(
			["endsAt", "id", "mine", "spaceId", "startsAt", "status"].sort(),
		);
	}
});

test("400 for a date that isn't YYYY-MM-DD", async () => {
	for (const date of ["tomorrow", "2099-13-40", "15-01-2099"]) {
		const { status } = await callApi(db, "GET", `/api/bookings?date=${date}`, {
			session: me,
		});
		expect(status).toBe(400);
	}
});

test("my bookings: only mine, not over yet, soonest first, cancelled ones shown", async () => {
	const { status, body } = await callApi(db, "GET", "/api/bookings/mine", {
		session: me,
	});

	expect(status).toBe(200);
	expect(body.map((booking: { id: string }) => booking.id)).toEqual([
		ids.morning,
		ids.cancelled,
	]);
	expect(body[0]).toMatchObject({
		status: "held",
		kind: "room",
		space: { code: "M-01", name: "Meeting room" },
	});
	expect(body[1].status).toBe("cancelled");
});

test("401 for both lists without signing in", async () => {
	for (const path of [`/api/bookings?date=${DAY}`, "/api/bookings/mine"]) {
		const { status } = await callApi(db, "GET", path);
		expect(status).toBe(401);
	}
});
