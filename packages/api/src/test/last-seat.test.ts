import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { bookings, user } from "@space-360/db/schema/index";
import { seed } from "@space-360/db/seed";
import { freshTestDb, type TestDb } from "@space-360/db/test/helpers";
import { eq, sql } from "drizzle-orm";

import { callApi, libyaTime, sessionOf } from "./helpers";

// The last seat, asked for by ten people at once. The venue as seeded has
// 20 seats of one person each. Nineteen are taken for the morning, then ten
// customers ask for S-20 at the same moment.

let db: TestDb;
let seats: { id: string; code: string; capacity: number }[];
let lastSeat: string;

const morning = {
	startsAt: libyaTime("2026-12-08", "09:00"),
	endsAt: libyaTime("2026-12-08", "13:00"),
};
const early = Array.from({ length: 19 }, (_, i) => `early-${i + 1}`);
const racers = Array.from({ length: 10 }, (_, i) => `racer-${i + 1}`);

beforeAll(async () => {
	db = await freshTestDb();
	await seed(db);
	await db.insert(user).values(
		[...early, ...racers].map((id) => ({
			id,
			name: id,
			email: `${id}@example.test`,
		})),
	);
	seats = await db.query.spaces.findMany({
		columns: { id: true, code: true, capacity: true },
		where: { kind: "seat" },
		orderBy: { code: "asc" },
	});
	const s20 = seats.find((seat) => seat.code === "S-20");
	if (seats.length !== 20 || !s20) throw new Error("the seed has changed");
	lastSeat = s20.id;
});

afterEach(async () => {
	await db.delete(bookings);
});

afterAll(async () => {
	await db.$client.end();
});

// S-01 to S-19, one early customer each.
async function takeAllButTheLastSeat() {
	for (const [index, seat] of seats.slice(0, 19).entries()) {
		const { status } = await callApi(db, "POST", "/api/bookings", {
			body: { spaceId: seat.id, ...morning },
			session: sessionOf(early[index] as string),
		});
		expect(status).toBe(201);
	}
}

// Ten requests for S-20, all sent before any is answered. The database
// pool has ten connections, so they reach PostgreSQL together.
const raceForTheLastSeat = () =>
	Promise.all(
		racers.map((id) =>
			callApi(db, "POST", "/api/bookings", {
				body: { spaceId: lastSeat, ...morning },
				session: sessionOf(id),
			}),
		),
	);

// Live bookings that overlap the morning, per seat.
async function seatedThisMorning() {
	const { rows } = await db.execute<{ code: string; booked: number }>(sql`
		SELECT s.code, count(*)::int AS booked
		FROM bookings b JOIN spaces s ON s.id = b.space_id
		WHERE s.kind = 'seat'
			AND b.status IN ('held', 'confirmed', 'checked_in')
			AND b.period && tstzrange(${morning.startsAt}::timestamptz, ${morning.endsAt}::timestamptz, '[)')
		GROUP BY s.code
		ORDER BY s.code`);
	return rows;
}

test("ten customers at once for the last seat: one gets it, nine get 409", async () => {
	await takeAllButTheLastSeat();

	const answers = await raceForTheLastSeat();

	const statuses = answers.map((answer) => answer.status);
	expect(statuses.toSorted()).toEqual([201, ...Array(9).fill(409)]);
	for (const refused of answers.filter((answer) => answer.status === 409)) {
		expect(refused.body.message).toBe(
			"This space is already booked for that time",
		);
	}

	// The winner's booking is saved, for the winner.
	const winner = statuses.indexOf(201);
	const saved = await db
		.select()
		.from(bookings)
		.where(eq(bookings.spaceId, lastSeat));
	expect(saved).toEqual([
		expect.objectContaining({
			id: answers[winner]?.body.id,
			userId: racers[winner],
			status: "held",
		}),
	]);

	// Every seat holds exactly as many bookings as people: one.
	expect(await seatedThisMorning()).toEqual(
		seats.map((seat) => ({ code: seat.code, booked: seat.capacity })),
	);
});

// The control: the same race with the EXCLUDE rule dropped. Nothing else
// stops it, so all ten get the seat. The rule is put back afterwards, as
// PostgreSQL had it.
test("without bookings_no_overlap the same race books S-20 ten times", async () => {
	const {
		rows: [rule],
	} = await db.execute<{ definition: string }>(sql`
		SELECT pg_get_constraintdef(oid) AS definition
		FROM pg_constraint WHERE conname = 'bookings_no_overlap'`);
	if (!rule) throw new Error("bookings_no_overlap is missing");
	await db.execute(
		sql`ALTER TABLE bookings DROP CONSTRAINT bookings_no_overlap`,
	);
	try {
		await takeAllButTheLastSeat();

		const answers = await raceForTheLastSeat();

		expect(answers.map((answer) => answer.status)).toEqual(Array(10).fill(201));
		expect(await seatedThisMorning()).toContainEqual({
			code: "S-20",
			booked: 10,
		});
	} finally {
		await db.delete(bookings);
		await db.execute(
			sql.raw(
				`ALTER TABLE bookings ADD CONSTRAINT bookings_no_overlap ${rule.definition}`,
			),
		);
	}
});
