import { afterAll, beforeAll, expect, test } from "bun:test";
import { floors, spaceLayouts, spaces } from "@space-360/db/schema/index";
import { freshTestDb, type TestDb } from "@space-360/db/test/helpers";

import { callApi } from "./helpers";

let db: TestDb;

beforeAll(async () => {
	db = await freshTestDb();
	// The roof is inserted before the 2nd floor, so the order below comes
	// from the API, not from insertion.
	const [roof, second] = await db
		.insert(floors)
		.values([
			{ name: "Roof", level: 3 },
			{ name: "2nd floor", level: 2, mapSvgKey: "maps/floor-2.svg" },
		])
		.returning();
	if (!roof || !second) throw new Error("no floors");

	const [hall] = await db
		.insert(spaces)
		.values([
			{
				floorId: roof.id,
				code: "H-01",
				kind: "hall",
				name: "Hall",
				capacity: 64,
			},
			{
				floorId: second.id,
				code: "S-02",
				kind: "seat",
				name: "Seat 2",
				capacity: 1,
				status: "out_of_service",
			},
			{
				floorId: second.id,
				code: "S-01",
				kind: "seat",
				name: "Seat 1",
				capacity: 1,
				mapX: 83,
				mapY: 61,
				mapW: 12,
				mapH: 16,
			},
		])
		.returning();
	if (!hall) throw new Error("no hall");
	await db.insert(spaceLayouts).values([
		{ spaceId: hall.id, name: "rounds", capacity: 40 },
		{ spaceId: hall.id, name: "theatre", capacity: 64 },
	]);
});

afterAll(async () => {
	await db.$client.end();
});

test("200 without signing in: every space, by floor then code", async () => {
	const { status, body } = await callApi(db, "GET", "/api/spaces");

	expect(status).toBe(200);
	expect(body.map((space: { code: string }) => space.code)).toEqual([
		"S-01",
		"S-02",
		"H-01",
	]);
});

test("each space carries its floor, status and layouts, biggest first", async () => {
	const { body } = await callApi(db, "GET", "/api/spaces");
	const [, brokenSeat, hall] = body;

	expect(brokenSeat).toMatchObject({
		code: "S-02",
		status: "out_of_service",
		floor: { name: "2nd floor", level: 2 },
		layouts: [],
	});
	expect(hall).toMatchObject({
		kind: "hall",
		capacity: 64,
		floor: { name: "Roof", level: 3 },
		layouts: [
			{ name: "theatre", capacity: 64 },
			{ name: "rounds", capacity: 40 },
		],
	});
});

test("a space on a drawn floor carries its place on the plan, for the floor map", async () => {
	const { body } = await callApi(db, "GET", "/api/spaces");
	const [seat, , hall] = body;

	expect(seat).toMatchObject({
		code: "S-01",
		mapX: 83,
		mapY: 61,
		mapW: 12,
		mapH: 16,
		floor: { level: 2, mapSvgKey: "maps/floor-2.svg" },
	});
	expect(hall).toMatchObject({
		mapX: null,
		mapY: null,
		mapW: null,
		mapH: null,
		floor: { level: 3, mapSvgKey: null },
	});
});
