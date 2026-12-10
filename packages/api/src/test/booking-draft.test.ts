import { afterAll, beforeAll, expect, test } from "bun:test";
import { type BookingDraft, DraftError } from "@space-360/ai";
import { floors, spaces, user } from "@space-360/db/schema/index";
import { freshTestDb, type TestDb } from "@space-360/db/test/helpers";
import { sql } from "drizzle-orm";

import type { DraftBooking } from "../context";
import { libyaToday } from "../libya-time";
import { callApi, sessionOf } from "./helpers";

// POST /api/bookings/draft with a fake model: what it's asked, and what
// comes back. Nothing is ever booked.

let db: TestDb;
let roomId: string;
const subscriber = sessionOf("subscriber-1");

const draftOf = (fields: Partial<BookingDraft>): BookingDraft => ({
	space: null,
	date: null,
	start: null,
	end: null,
	people: null,
	missing: [],
	...fields,
});

const usage = {
	model: "fake",
	inputTokens: 1,
	outputTokens: 1,
	costUsd: 0,
	ms: 1,
};

// A fake model that answers with this draft and records what it was asked.
function model(answer: BookingDraft | (() => Promise<never>)) {
	const asked: Parameters<DraftBooking>[] = [];
	const draftBooking: DraftBooking = async (...args) => {
		asked.push(args);
		if (typeof answer === "function") return answer();
		return { draft: answer, usage };
	};
	return { asked, draftBooking };
}

const draft = (
	text: unknown,
	draftBooking?: DraftBooking,
	session = subscriber,
) =>
	callApi(db, "POST", "/api/bookings/draft", {
		body: { text },
		session,
		draftBooking,
	});

beforeAll(async () => {
	db = await freshTestDb();
	await db
		.insert(user)
		.values({ id: "subscriber-1", name: "S", email: "s@example.test" });
	const [floor] = await db
		.insert(floors)
		.values({ name: "Roof", level: 3 })
		.returning();
	if (!floor) throw new Error("no floor");
	const rows = await db
		.insert(spaces)
		.values([
			{
				floorId: floor.id,
				code: "M-01",
				kind: "meeting_room",
				name: "Roof meeting room",
				capacity: 14,
			},
			{
				floorId: floor.id,
				code: "H-01",
				kind: "hall",
				name: "Event hall",
				capacity: 64,
			},
			{
				floorId: floor.id,
				code: "S-01",
				kind: "seat",
				name: "Seat 01",
				capacity: 1,
			},
			{
				floorId: floor.id,
				code: "S-02",
				kind: "seat",
				name: "Seat 02",
				capacity: 1,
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
		.returning({ id: spaces.id, code: spaces.code });
	roomId = rows.find((row) => row.code === "M-01")?.id ?? "";
});
afterAll(async () => {
	await db.$client.end();
});

test("a sentence comes back as a draft for the form, and nothing is booked", async () => {
	const { asked, draftBooking } = model(
		draftOf({
			space: "Roof meeting room",
			date: "2026-12-15",
			start: "10:00",
			end: "12:00",
			people: 8,
		}),
	);
	const response = await draft(
		"  Roof room for 8 next Tuesday 10 to 12  ",
		draftBooking,
	);
	expect(response.status).toBe(200);
	expect(response.body).toEqual({
		spaceId: roomId,
		openArea: false,
		date: "2026-12-15",
		start: "10:00",
		end: "12:00",
		people: 8,
	});
	// The model is asked with the trimmed sentence, Libya's today, and the
	// spaces in service: rooms by name, the desks as one open area.
	const [[text, choices] = []] = asked;
	expect(text).toBe("Roof room for 8 next Tuesday 10 to 12");
	expect(choices?.today).toBe(libyaToday());
	expect(choices?.spaces).toEqual([
		{ name: "Event hall", seats: 64 },
		{ name: "Roof meeting room", seats: 14 },
		{ name: "Open area", seats: 2 },
	]);
	const booked = await db.execute<{ n: number }>(
		sql`SELECT count(*)::int AS n FROM bookings`,
	);
	expect(booked.rows[0]?.n).toBe(0);
});

test("a desk is the open area: which desk is the person's choice", async () => {
	const { draftBooking } = model(
		draftOf({ space: "Open area", date: "2026-12-10", people: 1 }),
	);
	const response = await draft("A desk tomorrow morning please.", draftBooking);
	expect(response.body).toMatchObject({
		spaceId: null,
		openArea: true,
		start: null,
	});
});

test("signed out: 401, and the model isn't asked", async () => {
	const { asked, draftBooking } = model(draftOf({}));
	expect((await draft("Room 1", draftBooking, null as never)).status).toBe(401);
	expect(asked).toEqual([]);
});

test("empty or over 300 characters: 400, and the model isn't asked", async () => {
	const { asked, draftBooking } = model(draftOf({}));
	const empty = await draft("   ", draftBooking);
	expect(empty.status).toBe(400);
	expect(empty.body.data.issues[0].message).toBe("draftEmpty");
	const long = await draft("x".repeat(301), draftBooking);
	expect(long.body.data.issues[0].message).toBe("draftTooLong");
	expect(asked).toEqual([]);
});

test("no token on the server: 503 draftingOff", async () => {
	const response = await draft("Room 1 tomorrow");
	expect(response).toEqual({
		status: 503,
		body: expect.objectContaining({ message: "draftingOff" }),
	});
});

test("each way a draft fails has its own message, and the token never shows", async () => {
	for (const [reason, said] of [
		["timeout", "draftTooSlow"],
		["invalidDraft", "draftFailed"],
		["failed", "draftFailed"],
		["noToken", "draftingOff"],
	] as const) {
		const { draftBooking } = model(() =>
			Promise.reject(new DraftError(reason, "401 for sk-ant-oat01-secret")),
		);
		const response = await draft("Room 1 tomorrow", draftBooking);
		expect(response.status).toBe(503);
		expect(response.body.message).toBe(said);
		expect(JSON.stringify(response.body)).not.toContain("sk-ant");
	}
});

test("one sentence at a time per person: a second one while the first runs is 409", async () => {
	let finish = () => {};
	const slow: DraftBooking = () =>
		new Promise((resolve) => {
			finish = () => resolve({ draft: draftOf({}), usage });
		});
	const first = draft("Room 1 tomorrow", slow);
	await Bun.sleep(20);
	const second = await draft("Room 1 tomorrow", slow);
	expect(second.status).toBe(409);
	expect(second.body.message).toBe("draftRunning");
	finish();
	expect((await first).status).toBe(200);
	// Once it's done, the next one runs.
	const { draftBooking } = model(draftOf({}));
	expect((await draft("Room 1 tomorrow", draftBooking)).status).toBe(200);
});

test("Libya's today, whatever the server's clock zone", () => {
	expect(libyaToday(new Date("2026-12-09T21:59:00Z"))).toBe("2026-12-09");
	expect(libyaToday(new Date("2026-12-09T22:00:00Z"))).toBe("2026-12-10");
});
