import { expect, test } from "bun:test";
import type { Space } from "@/features/spaces/queries";
import { setLanguage } from "@/i18n";
import { sayIssue } from "@/i18n/say";

import {
	type BookingFormValues,
	bookingFormSchema,
	emptyBooking,
	toCreateBookingInput,
} from "./form-values";

const floor = { name: "Ground floor", level: 0, mapSvgKey: null };
const seat = {
	id: "seat",
	code: "S-20",
	kind: "seat",
	name: "Seat 20",
	capacity: 1,
	status: "available",
	mapX: null,
	mapY: null,
	mapW: null,
	mapH: null,
	floor,
	layouts: [],
} as Space;
const room = {
	...seat,
	id: "room",
	code: "M-01",
	kind: "meeting_room",
	capacity: 8,
} as Space;
const hall = {
	...seat,
	id: "hall",
	code: "H-01",
	kind: "hall",
	capacity: 80,
	layouts: [{ id: "theatre", name: "theatre", capacity: 64 }],
} as Space;
const spaces = [seat, room, hall];
const spaceOf = (id: string) => spaces.find((space) => space.id === id);
const schema = bookingFormSchema(spaceOf);

const booking = (change: Partial<BookingFormValues>) => ({
	...emptyBooking(),
	...change,
});

function problems(values: BookingFormValues) {
	return (schema.safeParse(values).error?.issues ?? []).map(
		(issue) => `${issue.path.join(".")}: ${sayIssue(issue)}`,
	);
}

test("a space and an end after the start", () => {
	expect(problems(emptyBooking())).toEqual(["spaceId: Pick a space"]);
	expect(
		problems(booking({ spaceId: "seat", from: "10:00", to: "10:00" })),
	).toEqual(["to: It has to end after it starts"]);
	expect(problems(booking({ spaceId: "seat" }))).toEqual([]);
});

test("a time left empty is asked for, not compared", () => {
	expect(problems(booking({ spaceId: "seat", from: "", to: "" }))).toEqual([
		"from: Pick a start time",
		"to: Pick an end time",
	]);
	expect(problems(booking({ spaceId: "seat", from: "14:00", to: "" }))).toEqual(
		["to: Pick an end time"],
	);
});

test("how many people: optional, a whole number, up to what the space or layout holds", () => {
	expect(problems(booking({ spaceId: "room", headcount: "" }))).toEqual([]);
	expect(problems(booking({ spaceId: "room", headcount: "8" }))).toEqual([]);
	expect(problems(booking({ spaceId: "room", headcount: "9" }))).toEqual([
		"headcount: M-01 holds at most 8 people",
	]);
	expect(problems(booking({ spaceId: "room", headcount: "0" }))).toEqual([
		"headcount: At least 1 person",
	]);
	expect(problems(booking({ spaceId: "room", headcount: "six" }))).toEqual([
		"headcount: A whole number of people",
	]);
	expect(problems(booking({ spaceId: "hall", headcount: "70" }))).toEqual([]);
	expect(
		problems(
			booking({ spaceId: "hall", headcount: "70", layoutId: "theatre" }),
		),
	).toEqual(["headcount: H-01 holds at most 64 people"]);
});

test("in Arabic, the count picks the plural form", async () => {
	await setLanguage("ar");
	expect(problems(booking({ spaceId: "room", headcount: "9" }))).toEqual([
		"headcount: تتسع M-01 لـ 8 أشخاص على الأكثر",
	]);
	expect(
		problems(
			booking({ spaceId: "hall", headcount: "70", layoutId: "theatre" }),
		),
	).toEqual(["headcount: تتسع H-01 لـ 64 شخصًا على الأكثر"]);
	expect(problems(emptyBooking())).toEqual(["spaceId: اختر مساحة"]);
});

test("a seat is one person: a headcount left from another space is neither checked nor sent", () => {
	const leftOver = booking({ spaceId: "seat", headcount: "six" });
	expect(problems(leftOver)).toEqual([]);
	expect(
		toCreateBookingInput(leftOver, "2026-12-09", seat).headcount,
	).toBeUndefined();
});

test("what the API gets: Libya times, a number, a layout only when picked", () => {
	expect(
		toCreateBookingInput(
			booking({
				spaceId: "room",
				from: "18:00",
				to: "19:30",
				headcount: " 6 ",
			}),
			"2026-12-09",
			room,
		),
	).toEqual({
		spaceId: "room",
		startsAt: new Date("2026-12-09T16:00:00Z"),
		endsAt: new Date("2026-12-09T17:30:00Z"),
		headcount: 6,
		layoutId: undefined,
	});
});
