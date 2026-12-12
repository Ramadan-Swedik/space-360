import { expect, test } from "bun:test";

import type { DayBooking } from "@/features/bookings/queries";

import { drawnFloors, placeState, slotOf, undrawnFloors } from "./map-state";
import type { Space } from "./queries";

const DATE = "2026-12-09";
const at = (time: string) => new Date(`${DATE}T${time}:00+02:00`);

const second = { name: "2nd floor", level: 2, mapSvgKey: "maps/floor-2.svg" };
const roof = { name: "Roof", level: 3, mapSvgKey: null };
const space = (id: string, change: Partial<Space> = {}): Space => ({
	id,
	code: id,
	kind: "seat",
	name: id,
	capacity: 1,
	status: "available",
	mapX: 10,
	mapY: 10,
	mapW: 12,
	mapH: 16,
	floor: second,
	layouts: [],
	...change,
});
const booking = (
	spaceId: string,
	from: string,
	to: string,
	mine = false,
): DayBooking => ({
	id: `${spaceId}-${from}`,
	spaceId,
	startsAt: at(from),
	endsAt: at(to),
	status: "held",
	mine,
});

const day = [
	booking("S-01", "09:00", "12:00"),
	booking("S-02", "14:00", "16:00", true),
];

test("with hours chosen, a place is free, taken or yours for those hours", () => {
	const morning = slotOf(DATE, "10:00", "11:00");
	expect(placeState(space("S-01"), day, morning)).toBe("taken");
	expect(placeState(space("S-02"), day, morning)).toBe("free");
	expect(placeState(space("S-02"), day, slotOf(DATE, "15:00", "17:00"))).toBe(
		"yours",
	);
	// Touching end to start is free, like the database's [) ranges.
	expect(placeState(space("S-01"), day, slotOf(DATE, "12:00", "13:00"))).toBe(
		"free",
	);
});

test("without hours, a place is free all day, partly taken or yours", () => {
	expect(placeState(space("S-01"), day, undefined)).toBe("partly");
	expect(placeState(space("S-02"), day, undefined)).toBe("yours");
	expect(placeState(space("S-03"), day, undefined)).toBe("free");
});

test("out of service wins over everything", () => {
	const closed = space("S-01", { status: "out_of_service" });
	expect(placeState(closed, [], undefined)).toBe("closed");
	expect(placeState(closed, day, slotOf(DATE, "10:00", "11:00"))).toBe(
		"closed",
	);
});

test("missing or backwards hours give no slot, so the map shows the day", () => {
	expect(slotOf(DATE, "", "10:00")).toBeUndefined();
	expect(slotOf(DATE, "11:00", "10:00")).toBeUndefined();
	expect(slotOf(DATE, "10:00", "10:00")).toBeUndefined();
	expect(slotOf(DATE, "09:00", "10:00")).toEqual({
		startsAt: at("09:00"),
		endsAt: at("10:00"),
	});
});

test("only floors with a plan and places with a position are drawn", () => {
	const spaces = [
		space("S-01"),
		space("S-02", { mapX: null }),
		space("M-01", {
			floor: roof,
			mapX: null,
			mapY: null,
			mapW: null,
			mapH: null,
		}),
	];
	const floors = drawnFloors(spaces);
	expect(floors.map((floor) => floor.name)).toEqual(["2nd floor"]);
	expect(floors[0]?.plan).toBe("maps/floor-2.svg");
	expect(floors[0]?.places.map((place) => place.code)).toEqual(["S-01"]);
	expect(undrawnFloors(spaces)).toEqual(["Roof"]);
});
