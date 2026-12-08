import { expect, test } from "bun:test";

import { bookingInTheWay } from "./availability";
import type { DayBooking } from "./queries";

const at = (time: string) => new Date(`2026-12-09T${time}:00+02:00`);
const booking = (spaceId: string, from: string, to: string): DayBooking => ({
	id: `${spaceId}-${from}`,
	spaceId,
	startsAt: at(from),
	endsAt: at(to),
	status: "held",
	mine: false,
});
const day = [
	booking("hall", "10:00", "12:00"),
	booking("room", "13:00", "15:00"),
];
const slot = (from: string, to: string) => ({
	startsAt: at(from),
	endsAt: at(to),
});

test("a slot that overlaps the space's booking is in its way", () => {
	expect(bookingInTheWay(day, "hall", slot("11:00", "13:00"))?.id).toBe(
		"hall-10:00",
	);
	expect(bookingInTheWay(day, "hall", slot("09:00", "10:15"))?.id).toBe(
		"hall-10:00",
	);
	expect(bookingInTheWay(day, "hall", slot("10:30", "11:30"))?.id).toBe(
		"hall-10:00",
	);
});

test("touching end to start is free, like the database's [) ranges", () => {
	expect(bookingInTheWay(day, "hall", slot("12:00", "14:00"))).toBeUndefined();
	expect(bookingInTheWay(day, "hall", slot("08:00", "10:00"))).toBeUndefined();
});

test("another space's booking is not in the way", () => {
	expect(bookingInTheWay(day, "hall", slot("13:00", "15:00"))).toBeUndefined();
});
