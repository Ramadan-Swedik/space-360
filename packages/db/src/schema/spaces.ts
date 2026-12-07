import { sql } from "drizzle-orm";
import {
	check,
	index,
	integer,
	numeric,
	pgEnum,
	pgTable,
	smallint,
	text,
	unique,
	uuid,
} from "drizzle-orm/pg-core";

// PostgreSQL 18 makes uuidv7() itself: ordered by time, so inserts stay fast,
// and still impossible to guess in a URL.
export const uuidV7Pk = () => uuid("id").primaryKey().default(sql`uuidv7()`);

// Money in LYD keeps two decimals. Drizzle returns numeric as a string, so
// prices stay exact (no 0.1 + 0.2 surprises).
export const lyd = (name: string) => numeric(name, { precision: 10, scale: 2 });

export const spaceKind = pgEnum("space_kind", [
	"seat",
	"private_office",
	"meeting_room",
	"hall",
]);

export const spaceStatus = pgEnum("space_status", [
	"available",
	"out_of_service",
]);

export const floors = pgTable("floors", {
	id: uuidV7Pk(),
	name: text("name").notNull(),
	level: smallint("level").notNull().unique(),
	mapSvgKey: text("map_svg_key"),
});

export const spaces = pgTable(
	"spaces",
	{
		id: uuidV7Pk(),
		floorId: uuid("floor_id")
			.notNull()
			.references(() => floors.id, { onDelete: "restrict" }),
		// The same number as the label on the desk or the door, e.g. S-12.
		code: text("code").notNull().unique(),
		kind: spaceKind("kind").notNull(),
		name: text("name").notNull(),
		capacity: integer("capacity").notNull(),
		areaM2: numeric("area_m2", { precision: 6, scale: 2 }),
		// Set by the admin; null until the client gives a price. Seats are
		// priced by the plan, not here.
		hourlyPriceLyd: lyd("hourly_price_lyd"),
		halfDayPriceLyd: lyd("half_day_price_lyd"),
		dayPriceLyd: lyd("day_price_lyd"),
		status: spaceStatus("status").notNull().default("available"),
		mapX: integer("map_x"),
		mapY: integer("map_y"),
		mapW: integer("map_w"),
		mapH: integer("map_h"),
	},
	(t) => [
		index("spaces_floor_id_idx").on(t.floorId),
		check("spaces_capacity_positive", sql`${t.capacity} > 0`),
		check(
			"spaces_seat_holds_one",
			sql`${t.kind} <> 'seat' OR ${t.capacity} = 1`,
		),
		check("spaces_area_positive", sql`${t.areaM2} IS NULL OR ${t.areaM2} > 0`),
		check(
			"spaces_prices_not_negative",
			sql`COALESCE(${t.hourlyPriceLyd}, 0) >= 0 AND COALESCE(${t.halfDayPriceLyd}, 0) >= 0 AND COALESCE(${t.dayPriceLyd}, 0) >= 0`,
		),
	],
);

// A hall's capacity depends on how the tables are set: theatre, classroom,
// rounds, boardroom. Up to about 220 chairs.
export const spaceLayouts = pgTable(
	"space_layouts",
	{
		id: uuidV7Pk(),
		spaceId: uuid("space_id")
			.notNull()
			.references(() => spaces.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		capacity: integer("capacity").notNull(),
	},
	(t) => [
		unique("space_layouts_space_id_name_unique").on(t.spaceId, t.name),
		// Lets bookings check that a chosen layout belongs to the booked space.
		unique("space_layouts_id_space_id_unique").on(t.id, t.spaceId),
		check("space_layouts_capacity_positive", sql`${t.capacity} > 0`),
	],
);
