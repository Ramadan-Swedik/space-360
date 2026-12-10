import { drizzle } from "drizzle-orm/node-postgres";

import { relations } from "./relations";
import { floors, plans, spaceLayouts, spaces } from "./schema";

// Only what the building plans and the meeting notes settle. Left out until
// the client confirms them: the 7 private offices (sizes known, places not),
// and the capacity of the 2nd-floor meeting room and the roof garden. Every
// price stays null; the admin sets them.
// Floor names are the client's: "1st floor" is the drawing titled GROUND
// FLOOR, "Roof" the one titled 2nd floor.
const FLOORS = [
	{ level: 1, name: "1st floor" },
	{ level: 2, name: "2nd floor" },
	{ level: 3, name: "Roof" },
];

const seat = (n: number) => {
	const number = String(n).padStart(2, "0");
	return {
		level: 2,
		code: `S-${number}`,
		kind: "seat" as const,
		name: `Seat ${number}`,
		capacity: 1,
		areaM2: null,
	};
};

const SPACES = [
	{
		level: 1,
		code: "H-01",
		kind: "hall" as const,
		name: "Event hall",
		capacity: 64,
		areaM2: null,
	},
	// The 20 desks inside the gates, numbered like the labels on the desks.
	...Array.from({ length: 20 }, (_, i) => seat(i + 1)),
	{
		level: 3,
		code: "M-01",
		kind: "meeting_room" as const,
		name: "Roof meeting room",
		capacity: 14,
		areaM2: "35.00",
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

// Safe to run again: rows that already exist are left as they are, so the
// admin's later edits (names, prices, status) survive.
export async function seed(db: Db) {
	await db.transaction(async (tx) => {
		await tx
			.insert(floors)
			.values(FLOORS)
			.onConflictDoNothing({ target: floors.level });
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
			.onConflictDoNothing({ target: spaces.code });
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
