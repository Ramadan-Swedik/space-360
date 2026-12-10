import { expect, test } from "bun:test";

import { bookingDraftSchema, draftJsonSchema } from "./draft-schema";

const spaces = [
	{ name: "Room 1", seats: 12 },
	{ name: "Open area", seats: 40 },
];
const schema = bookingDraftSchema(spaces);
const draft = {
	space: "Room 1",
	date: "2026-12-15",
	start: "10:00",
	end: "12:00",
	people: 8,
	missing: [],
};

test("a full draft and an empty one are both drafts", () => {
	expect(schema.parse(draft)).toEqual(draft);
	const empty = {
		space: null,
		date: null,
		start: null,
		end: null,
		people: null,
		missing: ["everything"],
	};
	expect(schema.parse(empty)).toEqual(empty);
});

test("anything off the list or out of shape is refused", () => {
	for (const wrong of [
		{ space: "Room 9" },
		{ date: "15/12/2026" },
		{ date: "2026-02-30" },
		{ start: "10" },
		{ start: "10:00:00" },
		{ end: "25:00" },
		{ people: 0 },
		{ people: 2.5 },
		{ people: "8" },
		{ missing: undefined },
	]) {
		expect(schema.safeParse({ ...draft, ...wrong }).success).toBe(false);
	}
});

test("the JSON Schema the model gets names the spaces and draft-7", () => {
	const json = draftJsonSchema(spaces) as unknown as {
		$schema: string;
		properties: { space: { anyOf: { enum?: string[] }[] } };
		required: string[];
	};
	expect(json.$schema).toBe("http://json-schema.org/draft-07/schema#");
	expect(json.properties.space.anyOf[0]?.enum).toEqual(["Room 1", "Open area"]);
	expect(json.required).toEqual([
		"space",
		"date",
		"start",
		"end",
		"people",
		"missing",
	]);
});
