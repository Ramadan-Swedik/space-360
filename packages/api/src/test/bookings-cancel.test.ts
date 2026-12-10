import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import type { Session } from "@space-360/auth";
import { bookings, floors, spaces, user } from "@space-360/db/schema/index";
import { freshTestDb, type TestDb } from "@space-360/db/test/helpers";

import { callApi, libyaTime, sessionOf } from "./helpers";

let db: TestDb;
let roomId: string;
const me = sessionOf("customer-1");

const DAY = "2099-01-15";

async function insertBooking(
	from: string,
	to: string,
	{
		owner = "customer-1",
		status = "held",
	}: {
		owner?: string;
		status?: "held" | "confirmed" | "checked_in" | "completed" | "cancelled";
	} = {},
) {
	const [row] = await db
		.insert(bookings)
		.values({
			spaceId: roomId,
			userId: owner,
			kind: "room",
			startsAt: new Date(libyaTime(DAY, from)),
			endsAt: new Date(libyaTime(DAY, to)),
			status,
			createdBy: owner,
		})
		.returning({ id: bookings.id });
	if (!row) throw new Error("no booking");
	return row.id;
}

const cancel = (id: string, session: Session | null = me) =>
	callApi(db, "POST", `/api/bookings/${id}/cancel`, { session });

const statusOf = async (id: string) =>
	(await db.query.bookings.findFirst({ where: { id } }))?.status;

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
	const [room] = await db
		.insert(spaces)
		.values({
			floorId: floor.id,
			code: "M-01",
			kind: "meeting_room",
			name: "Meeting room",
			capacity: 14,
		})
		.returning();
	if (!room) throw new Error("no room");
	roomId = room.id;
});

afterEach(async () => {
	await db.delete(bookings);
});

afterAll(async () => {
	await db.$client.end();
});

test("200: my held booking is cancelled and the slot is free again", async () => {
	const id = await insertBooking("09:00", "11:00");

	const { status, body } = await cancel(id);

	expect(status).toBe(201);
	expect(body).toEqual({ id, status: "cancelled" });
	const row = await db.query.bookings.findFirst({ where: { id } });
	expect(row?.cancelReason).toBe("Cancelled by the customer");

	const again = await callApi(db, "POST", "/api/bookings", {
		session: sessionOf("customer-2"),
		body: {
			spaceId: roomId,
			startsAt: libyaTime(DAY, "09:00"),
			endsAt: libyaTime(DAY, "11:00"),
		},
	});
	expect(again.status).toBe(201);
});

test("200 again for a booking that's already cancelled, so a retry is safe", async () => {
	const id = await insertBooking("09:00", "11:00");

	expect((await cancel(id)).status).toBe(200);
	const retry = await cancel(id);

	expect(retry.status).toBe(200);
	expect(retry.body).toEqual({ id, status: "cancelled" });
});

test("409: a paid or finished booking stays as it is", async () => {
	const paid = await insertBooking("09:00", "10:00", { status: "confirmed" });
	const inside = await insertBooking("10:00", "11:00", {
		status: "checked_in",
	});
	const over = await insertBooking("11:00", "12:00", { status: "completed" });

	for (const id of [paid, inside]) {
		const { status, body } = await cancel(id);
		expect(status).toBe(409);
		expect(body.message).toContain("reception");
	}
	const { status, body } = await cancel(over);
	expect(status).toBe(409);
	expect(body.message).toContain("over");

	expect(await statusOf(paid)).toBe("confirmed");
	expect(await statusOf(inside)).toBe("checked_in");
	expect(await statusOf(over)).toBe("completed");
});

test("404: someone else's booking, which stays held", async () => {
	const theirs = await insertBooking("09:00", "11:00", { owner: "customer-2" });

	const { status } = await cancel(theirs);

	expect(status).toBe(404);
	expect(await statusOf(theirs)).toBe("held");
});

test("404 for an unknown id, 400 for one that isn't a uuid", async () => {
	expect((await cancel("01900000-0000-7000-8000-000000000000")).status).toBe(
		404,
	);
	expect((await cancel("not-a-uuid")).status).toBe(400);
});

test("401 without signing in", async () => {
	const id = await insertBooking("09:00", "11:00");

	expect((await cancel(id, null)).status).toBe(401);
	expect(await statusOf(id)).toBe("held");
});
