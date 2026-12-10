import { expect, test } from "bun:test";

import cases from "./booking-requests-10.json";
import { scoreDraft } from "./score";

const right = {
	space: "Room 1",
	date: "2026-12-15",
	start: "10:00",
	end: "12:00",
	people: 8,
};

test("the right draft scores no errors", () => {
	expect(scoreDraft(right, right)).toEqual([]);
});

test("a wrong value, a guess and a missed value are one error each", () => {
	const empty = {
		space: null,
		date: null,
		start: null,
		end: null,
		people: null,
	};
	expect(
		scoreDraft(
			{ ...empty, space: "Open area", people: 1 },
			{
				...empty,
				space: "Room 2",
				start: "09:00",
				people: null,
			},
		),
	).toEqual([
		{ field: "space", kind: "wrong", right: "Open area", got: "Room 2" },
		{ field: "start", kind: "guess", right: null, got: "09:00" },
		{ field: "people", kind: "missed", right: 1, got: null },
	]);
});

test("the ten cases are the course's, each with a right draft", () => {
	expect(cases.today).toBe("2026-12-09");
	expect(cases.requests.map((request) => request.id)).toEqual(
		Array.from({ length: 10 }, (_, i) => `R${String(i + 1).padStart(2, "0")}`),
	);
	for (const request of cases.requests) {
		expect(Object.keys(request.right).sort()).toEqual([
			"date",
			"end",
			"people",
			"space",
			"start",
		]);
	}
});
