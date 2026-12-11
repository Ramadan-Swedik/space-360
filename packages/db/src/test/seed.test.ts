import { afterAll, beforeAll, expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";

import { floors, plans, spaceLayouts, spaces } from "../schema";
import { seed } from "../seed";
import { freshTestDb, type TestDb } from "./helpers";

let db: TestDb;

beforeAll(async () => {
	db = await freshTestDb();
});

afterAll(async () => {
	await db.$client.end();
});

async function countSpacesByKind() {
	const result = await db.execute<{ kind: string; count: number }>(
		sql`SELECT kind, count(*)::int AS count FROM spaces GROUP BY kind ORDER BY kind`,
	);
	return Object.fromEntries(result.rows.map((row) => [row.kind, row.count]));
}

test("seeds the three floors, 28 desks, 5 offices, 2 meeting rooms and the hall", async () => {
	await seed(db);

	expect((await db.select().from(floors)).map((f) => f.name).sort()).toEqual([
		"1st floor",
		"2nd floor",
		"Roof",
	]);
	expect(await countSpacesByKind()).toEqual({
		seat: 28,
		private_office: 5,
		meeting_room: 2,
		hall: 1,
	});
	expect(await db.select().from(spaceLayouts)).toHaveLength(1);
});

test("seeding again adds nothing and keeps the admin's edits", async () => {
	await db
		.update(spaces)
		.set({ hourlyPriceLyd: "40.00" })
		.where(eq(spaces.code, "M-01"));

	await seed(db);

	expect(await countSpacesByKind()).toEqual({
		seat: 28,
		private_office: 5,
		meeting_room: 2,
		hall: 1,
	});
	expect(await db.select().from(floors)).toHaveLength(3);
	expect(await db.select().from(spaceLayouts)).toHaveLength(1);
	const [room] = await db.select().from(spaces).where(eq(spaces.code, "M-01"));
	expect(room?.hourlyPriceLyd).toBe("40.00");
});

test("seeds the contract's plans, and seeding again keeps the admin's prices", async () => {
	await seed(db);
	await db
		.update(plans)
		.set({ priceLyd: "550.00" })
		.where(eq(plans.name, "Pro"));
	await seed(db);

	const rows = await db
		.select({
			name: plans.name,
			price: plans.priceLyd,
			days: plans.durationDays,
			pages: plans.freePrintPages,
			locker: plans.lockerIncluded,
		})
		.from(plans)
		.orderBy(plans.priceLyd);
	expect(rows).toEqual([
		{ name: "Daily", price: "50.00", days: 1, pages: 0, locker: false },
		{ name: "Pro", price: "550.00", days: 30, pages: 15, locker: false },
		{ name: "Advanced", price: "750.00", days: 30, pages: 45, locker: true },
		{ name: "Ultimate", price: "900.00", days: 30, pages: 80, locker: true },
	]);
});

test("a plan's length must match its unit, and no price goes below zero", async () => {
	const pro = {
		name: "Broken",
		billingUnit: "month" as const,
		priceLyd: "1.00",
		printPagePriceLyd: "0.50",
		internetMbps: 8,
	};
	await expect(
		db
			.insert(plans)
			.values({ ...pro, durationDays: 31 })
			.execute(),
	).rejects.toThrow();
	await expect(
		db
			.insert(plans)
			.values({ ...pro, durationDays: 30, priceLyd: "-1.00" })
			.execute(),
	).rejects.toThrow();
});

// The plan's size, read from the drawing itself, so the two can't drift.
async function planBox(key: string) {
	const svg = await Bun.file(
		new URL(`../../../../apps/web/public/${key}`, import.meta.url),
	).text();
	const [, , width, height] = (svg.match(/viewBox="([^"]+)"/)?.[1] ?? "")
		.split(" ")
		.map(Number);
	return { width: width ?? 0, height: height ?? 0 };
}

test("every place on the 2nd floor sits inside its plan, and none overlap", async () => {
	await seed(db);
	const floor = await db.query.floors.findFirst({
		where: { level: 2 },
		with: { spaces: true },
	});
	if (!floor?.mapSvgKey) throw new Error("the 2nd floor has no plan");
	const box = await planBox(floor.mapSvgKey);
	expect(box.width).toBeGreaterThan(0);

	const places = floor.spaces.map((s) => ({
		code: s.code,
		x: s.mapX ?? -1,
		y: s.mapY ?? -1,
		w: s.mapW ?? 0,
		h: s.mapH ?? 0,
	}));
	expect(places).toHaveLength(34);
	for (const p of places) {
		expect({
			code: p.code,
			inside:
				p.x >= 0 &&
				p.y >= 0 &&
				p.w > 0 &&
				p.h > 0 &&
				p.x + p.w <= box.width &&
				p.y + p.h <= box.height,
		}).toEqual({ code: p.code, inside: true });
	}
	const overlapping = places.flatMap((a, i) =>
		places
			.slice(i + 1)
			.filter(
				(b) =>
					a.x < b.x + b.w &&
					b.x < a.x + a.w &&
					a.y < b.y + b.h &&
					b.y < a.y + a.h,
			)
			.map((b) => `${a.code}/${b.code}`),
	);
	expect(overlapping).toEqual([]);
});

test("seeding again fills in missing plan positions and keeps the admin's moves", async () => {
	await seed(db);
	await db.update(floors).set({ mapSvgKey: null }).where(eq(floors.level, 2));
	await db
		.update(spaces)
		.set({ mapX: null, mapY: null, mapW: null, mapH: null })
		.where(eq(spaces.code, "S-01"));
	await db.update(spaces).set({ mapX: 90 }).where(eq(spaces.code, "S-02"));

	await seed(db);

	const [floor] = await db.select().from(floors).where(eq(floors.level, 2));
	expect(floor?.mapSvgKey).toBe("maps/floor-2.svg");
	const rows = await db
		.select({ code: spaces.code, x: spaces.mapX, w: spaces.mapW })
		.from(spaces)
		.where(sql`${spaces.code} IN ('S-01', 'S-02', 'M-01')`)
		.orderBy(spaces.code);
	expect(rows).toEqual([
		{ code: "M-01", x: null, w: null },
		{ code: "S-01", x: 83, w: 12 },
		{ code: "S-02", x: 90, w: 12 },
	]);
});
