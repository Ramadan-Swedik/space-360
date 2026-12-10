import { expect, test } from "bun:test";

import { parseAttendees } from "./parse-attendees";

test("rows pasted from a spreadsheet: tab between the cells, header skipped", () => {
	const pasted =
		"Name\tPhone\nSalma Ali\t0912345678\r\nOmar Saleh\t+218 92 345 6789\n";
	expect(parseAttendees(pasted)).toEqual([
		{ fullName: "Salma Ali", phone: "091 234 5678" },
		{ fullName: "Omar Saleh", phone: "092 345 6789" },
	]);
});

test("a message: commas, semicolons, or only spaces, phone first or last", () => {
	const pasted = [
		"Salma Ali, 091 234 5678",
		"0923456789; Omar Saleh",
		"Huda  Mansour 00218 94 567 8901",
		"095 678 9012 Ali Ben Omar",
	].join("\n");
	expect(parseAttendees(pasted)).toEqual([
		{ fullName: "Salma Ali", phone: "091 234 5678" },
		{ fullName: "Omar Saleh", phone: "092 345 6789" },
		{ fullName: "Huda Mansour", phone: "094 567 8901" },
		{ fullName: "Ali Ben Omar", phone: "095 678 9012" },
	]);
});

test("a wrong number stays in the phone box, a missing one stays empty", () => {
	// So the form shows what's wrong on that person's row.
	expect(parseAttendees("Salma Ali, 0812345\nOmar Saleh\n\n")).toEqual([
		{ fullName: "Salma Ali", phone: "0812345" },
		{ fullName: "Omar Saleh", phone: "" },
	]);
});

test("nothing to add from empty or blank text", () => {
	expect(parseAttendees("")).toEqual([]);
	expect(parseAttendees("\n  \n\t\n")).toEqual([]);
});

test("an Arabic list: Arabic commas and semicolons, Arabic-Indic digits", () => {
	const pasted = [
		"الاسم، الهاتف",
		"سلمى علي، ٠٩١ ٢٣٤ ٥٦٧٨",
		"٠٩٢٣٤٥٦٧٨٩؛ عمر صالح",
		"هدى منصور ٠٩٤ ٥٦٧ ٨٩٠١",
	].join("\n");
	expect(parseAttendees(pasted)).toEqual([
		{ fullName: "سلمى علي", phone: "091 234 5678" },
		{ fullName: "عمر صالح", phone: "092 345 6789" },
		{ fullName: "هدى منصور", phone: "094 567 8901" },
	]);
});
