import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { OpenAPIHandler } from "@orpc/openapi/fetch";
import type { Session } from "@space-360/auth";
import {
	bookings,
	floors,
	spaceLayouts,
	spaces,
	user,
} from "@space-360/db/schema/index";
import { freshTestDb, type TestDb } from "@space-360/db/test/helpers";

import { appRouter } from "../routers/index";

// The same REST handler the server mounts at /api, so these are the real
// status codes a client sees.
const handler = new OpenAPIHandler(appRouter);

let db: TestDb;
let customer: Session;
let roomId: string;
let hallId: string;
let hallLayoutId: string;
let brokenRoomId: string;

// Only the user matters to the API; the rest of Better Auth's session
// object isn't read.
const sessionOf = (id: string) => ({ user: { id } }) as unknown as Session;

async function postBooking(body: unknown, session: Session | null = customer) {
	const result = await handler.handle(
		new Request("http://localhost/api/bookings", {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(body),
		}),
		{ prefix: "/api", context: { db, session } },
	);
	if (!result.matched) throw new Error("POST /api/bookings didn't match");
	return {
		status: result.response.status,
		body: (await result.response.json()) as Record<string, unknown>,
	};
}

// Libya is UTC+2 all year.
const at = (time: string) => `2026-12-08T${time}:00+02:00`;
const room = (changes: Record<string, unknown> = {}) => ({
	spaceId: roomId,
	startsAt: at("09:00"),
	endsAt: at("11:00"),
	...changes,
});

beforeAll(async () => {
	db = await freshTestDb();
	await db
		.insert(user)
		.values({ id: "customer-1", name: "Customer", email: "c@example.test" });
	customer = sessionOf("customer-1");

	const [floor] = await db
		.insert(floors)
		.values({ name: "Roof", level: 3 })
		.returning();
	if (!floor) throw new Error("no floor");
	const [meetingRoom, hall, brokenRoom] = await db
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
			{
				floorId: floor.id,
				code: "M-02",
				kind: "meeting_room",
				name: "Broken room",
				capacity: 6,
				status: "out_of_service",
			},
		])
		.returning();
	if (!meetingRoom || !hall || !brokenRoom) throw new Error("no spaces");
	roomId = meetingRoom.id;
	hallId = hall.id;
	brokenRoomId = brokenRoom.id;

	const [layout] = await db
		.insert(spaceLayouts)
		.values({ spaceId: hallId, name: "rounds", capacity: 40 })
		.returning();
	if (!layout) throw new Error("no layout");
	hallLayoutId = layout.id;
});

afterEach(async () => {
	await db.delete(bookings);
});

afterAll(async () => {
	await db.$client.end();
});

test("201: a free slot is held for the signed-in customer", async () => {
	const { status, body } = await postBooking(room());
	expect(status).toBe(201);
	expect(body).toMatchObject({
		spaceId: roomId,
		kind: "room",
		status: "held",
		startsAt: "2026-12-08T07:00:00.000Z",
		endsAt: "2026-12-08T09:00:00.000Z",
	});

	const [saved] = await db.select().from(bookings);
	expect(saved?.userId).toBe("customer-1");
	expect(saved?.createdBy).toBe("customer-1");
});

test("409: the space is already booked for part of that time", async () => {
	expect((await postBooking(room())).status).toBe(201);

	const { status, body } = await postBooking(
		room({ startsAt: at("10:00"), endsAt: at("12:00") }),
	);
	expect(status).toBe(409);
	expect(body).toMatchObject({
		code: "CONFLICT",
		message: "This space is already booked for that time",
	});
});

test("two requests for the same slot at once: one 201, one 409", async () => {
	const statuses = await Promise.all([
		postBooking(room()),
		postBooking(room()),
	]).then((results) => results.map((r) => r.status).sort());
	expect(statuses).toEqual([201, 409]);
	expect(await db.select().from(bookings)).toHaveLength(1);
});

test("409: an out-of-service space takes no bookings", async () => {
	const { status, body } = await postBooking(room({ spaceId: brokenRoomId }));
	expect(status).toBe(409);
	expect(body.message).toBe("This space is out of service");
});

test("400: the end isn't after the start, or a field is wrong", async () => {
	const reversed = await postBooking(room({ endsAt: at("08:00") }));
	expect(reversed.status).toBe(400);

	const sameTime = await postBooking(room({ endsAt: at("09:00") }));
	expect(sameTime.status).toBe(400);

	const notADate = await postBooking(room({ startsAt: "tomorrow" }));
	expect(notADate.status).toBe(400);

	const notAnId = await postBooking(room({ spaceId: "M-01" }));
	expect(notAnId.status).toBe(400);

	expect(await db.select().from(bookings)).toHaveLength(0);
});

test("400: the layout must be the space's own, and the headcount fit it", async () => {
	const otherLayout = await postBooking(room({ layoutId: hallLayoutId }));
	expect(otherLayout.status).toBe(400);

	const tooMany = await postBooking({
		spaceId: hallId,
		layoutId: hallLayoutId,
		headcount: 41,
		startsAt: at("13:00"),
		endsAt: at("17:00"),
	});
	expect(tooMany.status).toBe(400);
	expect(tooMany.body.message).toBe("This space holds at most 40 people");

	const fits = await postBooking({
		spaceId: hallId,
		layoutId: hallLayoutId,
		headcount: 40,
		startsAt: at("13:00"),
		endsAt: at("17:00"),
	});
	expect(fits.status).toBe(201);
	expect(fits.body.kind).toBe("event");
});

test("404: no such space", async () => {
	const { status } = await postBooking(
		room({ spaceId: "019b0000-0000-7000-8000-000000000000" }),
	);
	expect(status).toBe(404);
});

test("401: only signed-in customers can book", async () => {
	const { status } = await postBooking(room(), null);
	expect(status).toBe(401);
	expect(await db.select().from(bookings)).toHaveLength(0);
});
