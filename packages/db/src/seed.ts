import { type AnyColumn, getTableName, sql, type Table } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";

import { relations } from "./relations";
import { floors, plans, spaceLayouts, spaces } from "./schema";

// Only what the building plans, the meeting notes and the owner settle.
// Left out until the client confirms it: the capacity of the roof garden.
// Every price stays null; the admin sets them.
// Floor names are the client's: "1st floor" is the drawing titled GROUND
// FLOOR, "Roof" the one titled 2nd floor. Only the 2nd floor has a drawn
// plan so far (apps/web/public/maps/), so only its places have a position.
const FLOORS = [
	{ level: 1, name: "1st floor", mapSvgKey: null },
	{ level: 2, name: "2nd floor", mapSvgKey: "maps/floor-2.svg" },
	{ level: 3, name: "Roof", mapSvgKey: null },
];

// A place on its floor's plan, in the plan's units (10 cm).
type Spot = { mapX: number; mapY: number; mapW: number; mapH: number };
const spot = (mapX: number, mapY: number, mapW: number, mapH: number) => ({
	mapX,
	mapY,
	mapW,
	mapH,
});

// The 28 desks of the 2nd-floor plan, in this order: the 8 of the left
// block (row by row), the 6 down each side of the middle bench, then the 8
// of the right block. The labels on the desks follow these numbers.
const block = (left: number) =>
	[61, 80, 98, 117].flatMap((y) => [
		spot(left, y, 12, 16),
		spot(left + 12, y, 12, 16),
	]);
const bench = (x: number) =>
	[62, 74, 85, 97, 108, 120].map((y) => spot(x, y, 14, 11));
const DESK_SPOTS: Spot[] = [
	...block(83),
	...bench(111),
	...bench(131),
	...block(149),
];

const seat = (where: Spot, i: number) => {
	const number = String(i + 1).padStart(2, "0");
	return {
		level: 2,
		code: `S-${number}`,
		kind: "seat" as const,
		name: `Seat ${number}`,
		capacity: 1,
		areaM2: null,
		...where,
	};
};

// Offices hold one person per 5 m² of floor (the owner's choice); the areas
// come from the plan's dimensions (O-01 has a slanted wall, so it's traced).
const office = (n: number, areaM2: string, capacity: number, where: Spot) => ({
	level: 2,
	code: `O-0${n}`,
	kind: "private_office" as const,
	name: `Office ${n}`,
	capacity,
	areaM2,
	...where,
});

const noSpot = { mapX: null, mapY: null, mapW: null, mapH: null };

const SPACES = [
	{
		level: 1,
		code: "H-01",
		kind: "hall" as const,
		name: "Event hall",
		capacity: 64,
		areaM2: null,
		...noSpot,
	},
	...DESK_SPOTS.map(seat),
	{
		level: 2,
		code: "M-02",
		kind: "meeting_room" as const,
		name: "2nd floor meeting room",
		capacity: 8,
		areaM2: "22.33",
		...spot(199, 37, 46, 47),
	},
	office(1, "24.75", 4, spot(66, 151, 50, 41)),
	office(2, "14.00", 2, spot(116, 151, 35, 41)),
	office(3, "19.60", 3, spot(151, 151, 48, 41)),
	office(4, "25.88", 5, spot(199, 134, 46, 58)),
	office(5, "23.03", 4, spot(199, 84, 46, 50)),
	{
		level: 3,
		code: "M-01",
		kind: "meeting_room" as const,
		name: "Roof meeting room",
		capacity: 14,
		areaM2: "35.00",
		...noSpot,
	},
];

const LAYOUTS = [{ spaceCode: "H-01", name: "theatre", capacity: 64 }];

// The contract annex: three monthly plans and Daily. They differ in
// internet, free printing, free meeting hours, devices and a locker. The
// admin edits every number later; seeding again keeps those edits.
const month = { billingUnit: "month" as const, durationDays: 30 };
const PLANS = [
	{
		name: "Pro",
		...month,
		priceLyd: "500.00",
		freeMeetingMinutes: 0,
		freePrintPages: 15,
		deviceLimit: 2,
		internetMbps: 8,
		lockerIncluded: false,
	},
	{
		name: "Advanced",
		...month,
		priceLyd: "750.00",
		freeMeetingMinutes: 300,
		freePrintPages: 45,
		deviceLimit: 3,
		internetMbps: 16,
		lockerIncluded: true,
	},
	{
		name: "Ultimate",
		...month,
		priceLyd: "900.00",
		freeMeetingMinutes: 1200,
		freePrintPages: 80,
		deviceLimit: null,
		internetMbps: 24,
		lockerIncluded: true,
	},
	{
		name: "Daily",
		billingUnit: "day" as const,
		durationDays: 1,
		priceLyd: "50.00",
		freeMeetingMinutes: 0,
		freePrintPages: 0,
		deviceLimit: 2,
		internetMbps: 12,
		lockerIncluded: false,
	},
].map((plan) => ({ ...plan, printPagePriceLyd: "0.50" }));

const connect = (url: string) => drizzle(url, { relations });
type Db = ReturnType<typeof connect>;

// A plan position fills in only where none is set yet: a database seeded
// before the plans existed gets them, and the admin's own moves stay.
const keepOrFill = (table: Table, column: AnyColumn) => {
	const name = `"${column.name}"`;
	return sql.raw(
		`COALESCE("${getTableName(table)}".${name}, excluded.${name})`,
	);
};

// Safe to run again: rows that already exist are left as they are, so the
// admin's later edits (names, prices, status, positions) survive.
export async function seed(db: Db) {
	await db.transaction(async (tx) => {
		await tx
			.insert(floors)
			.values(FLOORS)
			.onConflictDoUpdate({
				target: floors.level,
				set: { mapSvgKey: keepOrFill(floors, floors.mapSvgKey) },
			});
		const floorIds = new Map(
			(await tx.select().from(floors)).map((f) => [f.level, f.id]),
		);

		await tx
			.insert(spaces)
			.values(
				SPACES.map(({ level, ...space }) => {
					const floorId = floorIds.get(level);
					if (!floorId) throw new Error(`no floor at level ${level}`);
					return { ...space, floorId };
				}),
			)
			.onConflictDoUpdate({
				target: spaces.code,
				set: {
					mapX: keepOrFill(spaces, spaces.mapX),
					mapY: keepOrFill(spaces, spaces.mapY),
					mapW: keepOrFill(spaces, spaces.mapW),
					mapH: keepOrFill(spaces, spaces.mapH),
				},
			});
		const spaceIds = new Map(
			(await tx.select().from(spaces)).map((s) => [s.code, s.id]),
		);

		await tx
			.insert(spaceLayouts)
			.values(
				LAYOUTS.map(({ spaceCode, ...layout }) => {
					const spaceId = spaceIds.get(spaceCode);
					if (!spaceId) throw new Error(`no space ${spaceCode}`);
					return { ...layout, spaceId };
				}),
			)
			.onConflictDoNothing({
				target: [spaceLayouts.spaceId, spaceLayouts.name],
			});

		await tx
			.insert(plans)
			.values(PLANS)
			.onConflictDoNothing({ target: plans.name });
	});
}

if (import.meta.main) {
	await import("varlock/auto-load");
	const url = process.env.DATABASE_URL;
	if (!url) throw new Error("DATABASE_URL is not set (apps/server/.env)");
	const db = connect(url);
	await seed(db);
	await db.$client.end();
	console.log("Seeded floors, spaces, layouts and plans.");
}
