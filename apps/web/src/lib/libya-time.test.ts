import { expect, test } from "bun:test";

import { setLanguage } from "@/i18n";

import {
	addDays,
	formatDay,
	formatLibyaTime,
	formatSlot,
	libyaDate,
	libyaDatesCovered,
	libyaDateTime,
} from "./libya-time";

test("times are shown on the venue's clock, whatever the device's zone", () => {
	expect(formatLibyaTime(new Date("2026-12-08T07:30:00Z"))).toBe("09:30");
	expect(formatLibyaTime(new Date("2026-12-08T21:59:00Z"))).toBe("23:59");
});

test("the venue's date turns over at midnight in Libya, not in UTC", () => {
	expect(libyaDate(new Date("2026-12-07T21:59:00Z"))).toBe("2026-12-07");
	expect(libyaDate(new Date("2026-12-07T22:00:00Z"))).toBe("2026-12-08");
});

test("adding days crosses months and years", () => {
	expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
	expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
});

test("days and slots read the way people say them", () => {
	expect(formatDay("2026-12-08")).toBe("Tuesday 8 December");
	expect(
		formatSlot(
			new Date("2026-12-08T09:00:00+02:00"),
			new Date("2026-12-08T11:00:00+02:00"),
		),
	).toBe("Tue 8 Dec, 09:00–11:00");
	expect(
		formatSlot(
			new Date("2026-12-08T23:00:00+02:00"),
			new Date("2026-12-09T01:00:00+02:00"),
		),
	).toBe("Tue 8 Dec, 23:00–Wed 9 Dec 01:00");
});

test("in Arabic, days and slots are in Arabic with 0-9 digits", async () => {
	await setLanguage("ar");
	expect(formatDay("2026-12-08")).toBe("الثلاثاء، 8 ديسمبر");
	expect(
		formatSlot(
			new Date("2026-12-08T09:00:00+02:00"),
			new Date("2026-12-08T11:00:00+02:00"),
		),
	).toBe("الثلاثاء، 8 ديسمبر، 09:00–11:00");
	expect(formatLibyaTime(new Date("2026-12-08T07:30:00Z"))).toBe("09:30");
});

test("a venue date and clock time name one instant", () => {
	expect(libyaDateTime("2026-12-08", "09:00").toISOString()).toBe(
		"2026-12-08T07:00:00.000Z",
	);
});

test("a slot covers every venue date it touches, end excluded", () => {
	const at = (date: string, time: string) => libyaDateTime(date, time);
	expect(
		libyaDatesCovered(at("2026-12-08", "09:00"), at("2026-12-08", "11:00")),
	).toEqual(["2026-12-08"]);
	expect(
		libyaDatesCovered(at("2026-12-08", "23:00"), at("2026-12-09", "01:00")),
	).toEqual(["2026-12-08", "2026-12-09"]);
	// Ends exactly at midnight: the next day isn't touched.
	expect(
		libyaDatesCovered(at("2026-12-08", "09:00"), at("2026-12-09", "00:00")),
	).toEqual(["2026-12-08"]);
});
