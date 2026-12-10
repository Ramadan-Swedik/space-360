import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import {
	bookingAttendees,
	bookings,
	floors,
	spaceLayouts,
	spaces,
	user,
} from "@space-360/db/schema/index";
import { freshTestDb, type TestDb } from "@space-360/db/test/helpers";

import { libyanMobile } from "../inputs";
import { callApi, libyaTime, sessionOf } from "./helpers";

let db: TestDb;
let hallId: string;
let roomId: string;
let theatreId: string;
const organizer = sessionOf("organizer-1");
const DAY = "2099-01-15";

// A valid event: the hall set as theatre (64), 14:00–17:00, two people.
// Each test changes only what it's about.
function event(changes: Record<string, unknown> = {}) {
	return {
		hall: { spaceId: hallId, layoutId: theatreId },
		when: {
			startsAt: libyaTime(DAY, "14:00"),
			endsAt: libyaTime(DAY, "17:00"),
		},
		headcount: 40,
		signup: null,
		attendees: [
			{ fullName: "Amal Salem", phone: "091 234 5678" },
			{ fullName: "Omar Ali", phone: "+218 92 765 4321" },
		],
		...changes,
	};
}

const create = (body: unknown) =>
	callApi(db, "POST", "/api/events", { body, session: organizer });

// The field each refusal is about, as "path: message {params}". The message
// is a key from messages.ts; the app words it.
type Issue = { path: unknown[]; message: string; params?: object };
const issues = (body: { data?: { issues?: Issue[] } }) =>
	(body.data?.issues ?? []).map(
		(i) =>
			`${i.path.join(".")}: ${i.message}${i.params ? ` ${JSON.stringify(i.params)}` : ""}`,
	);

beforeAll(async () => {
	db = await freshTestDb();
	await db.insert(user).values({
		id: "organizer-1",
		name: "Organizer",
		email: "org@example.test",
	});
	const [floor] = await db
		.insert(floors)
		.values({ name: "1st floor", level: 1 })
		.returning();
	if (!floor) throw new Error("no floor");
	const [hall, room] = await db
		.insert(spaces)
		.values([
			{
				floorId: floor.id,
				code: "H-01",
				kind: "hall",
				name: "Event hall",
				capacity: 64,
			},
			{
				floorId: floor.id,
				code: "M-01",
				kind: "meeting_room",
				name: "Meeting room",
				capacity: 14,
			},
		])
		.returning();
	if (!hall || !room) throw new Error("no spaces");
	hallId = hall.id;
	roomId = room.id;
	const [theatre] = await db
		.insert(spaceLayouts)
		.values({ spaceId: hallId, name: "theatre", capacity: 64 })
		.returning();
	if (!theatre) throw new Error("no layout");
	theatreId = theatre.id;
});

afterEach(async () => {
	await db.delete(bookingAttendees);
	await db.delete(bookings);
});

afterAll(async () => {
	await db.$client.end();
});

test("an event holds the hall and saves the organizer's list in one go", async () => {
	const res = await create(event({ signup: { slug: "Tanmia-Open-Day" } }));

	expect(res.status).toBe(201);
	expect(res.body).toMatchObject({
		headcount: 40,
		attendees: 2,
		signupSlug: "tanmia-open-day",
	});
	const saved = await db.query.bookings.findFirst({
		where: { id: res.body.id },
		with: { attendees: { orderBy: { fullName: "asc" } } },
	});
	expect(saved).toMatchObject({
		kind: "event",
		layoutId: theatreId,
		status: "held",
	});
	expect(
		saved?.attendees.map((a) => [a.fullName, a.phone, a.source, a.status]),
	).toEqual([
		["Amal Salem", "+218912345678", "org_list", "invited"],
		["Omar Ali", "+218927654321", "org_list", "invited"],
	]);
});

test("input errors name their field, down to the person on the list", async () => {
	const res = await create(
		event({
			attendees: [
				{ fullName: "Amal Salem", phone: "0912345678" },
				{ fullName: "A", phone: "12345" },
				{ fullName: "Amal again", phone: "+218912345678" },
			],
		}),
	);

	expect(res.status).toBe(400);
	expect(issues(res.body)).toEqual([
		"attendees.1.fullName: fullNameRequired",
		"attendees.1.phone: phoneNotLibyan",
		'attendees.2.phone: listRepeats {"person":1}',
	]);
});

test("the hall's own rules name their field too", async () => {
	expect(issues((await create(event({ headcount: 70 }))).body)).toEqual([
		'headcount: hallSeats {"layout":"theatre","count":64}',
	]);
	expect(issues((await create(event({ headcount: 1 }))).body)).toEqual([
		"attendees: listOverHeadcount",
	]);
	expect(
		issues(
			(await create(event({ hall: { spaceId: roomId, layoutId: theatreId } })))
				.body,
		),
	).toEqual(["hall.spaceId: eventsInHalls"]);
});

test("409s say which field: the time when the hall is taken, the link when it's used", async () => {
	expect((await create(event({ signup: { slug: "open-day" } }))).status).toBe(
		201,
	);

	const overlapping = await create(
		event({
			when: {
				startsAt: libyaTime(DAY, "16:00"),
				endsAt: libyaTime(DAY, "18:00"),
			},
		}),
	);
	expect(overlapping.status).toBe(409);
	expect(issues(overlapping.body)).toEqual(["when.startsAt: hallTaken"]);

	const sameLink = await create(
		event({
			when: {
				startsAt: libyaTime(DAY, "18:00"),
				endsAt: libyaTime(DAY, "20:00"),
			},
			signup: { slug: "open-day" },
		}),
	);
	expect(sameLink.status).toBe(409);
	expect(issues(sameLink.body)).toEqual(["signup.slug: linkTaken"]);
	// Nothing half-saved: the refused event left no booking and no list.
	expect(await db.$count(bookings)).toBe(1);
	expect(await db.$count(bookingAttendees)).toBe(2);
});

test("a link is free until an event has it, whatever its case", async () => {
	const free = (slug: string) =>
		callApi(db, "GET", `/api/events/slug-free?slug=${slug}`, {
			session: organizer,
		});

	expect((await free("open-day")).body).toEqual({
		slug: "open-day",
		free: true,
	});
	await create(event({ signup: { slug: "open-day" } }));
	expect((await free("Open-Day")).body).toEqual({
		slug: "open-day",
		free: false,
	});
	expect((await free("no spaces")).status).toBe(400);
});

test("Libyan mobile numbers are read the usual ways", () => {
	for (const typed of [
		"091 234 5678",
		"0912345678",
		"912345678",
		"+218 91 234 5678",
		"00218-91-234-5678",
		// Arabic keyboards type Arabic-Indic digits, Persian ones Eastern.
		"٠٩١ ٢٣٤ ٥٦٧٨",
		"+٢١٨ ٩١ ٢٣٤ ٥٦٧٨",
		"۰۹۱۲۳۴۵۶۷۸",
	]) {
		expect(libyanMobile(typed)).toBe("+218912345678");
	}
	for (const typed of [
		"021 123 4567",
		"09123456",
		"+218 91 234 56789",
		"phone",
	]) {
		expect(libyanMobile(typed)).toBeUndefined();
	}
});
