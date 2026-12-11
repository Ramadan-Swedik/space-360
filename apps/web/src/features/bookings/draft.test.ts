import { expect, test } from "bun:test";
import type { Space } from "@/features/spaces/queries";

import { type DraftAnswer, formFromDraft } from "./draft";

const floor = { name: "Roof", level: 3, mapSvgKey: null };
const room = {
	id: "room",
	code: "M-01",
	kind: "meeting_room",
	name: "Roof meeting room",
	capacity: 14,
	status: "available",
	mapX: null,
	mapY: null,
	mapW: null,
	mapH: null,
	floor,
	layouts: [],
} as Space;
const spaces = [room];

const answer = (fields: Partial<DraftAnswer>): DraftAnswer => ({
	spaceId: null,
	openArea: false,
	date: null,
	start: null,
	end: null,
	people: null,
	...fields,
});

test("a full draft fills the form, with nothing left to choose", () => {
	expect(
		formFromDraft(
			answer({
				spaceId: "room",
				date: "2026-12-15",
				start: "10:00",
				end: "12:00",
				people: 8,
			}),
			spaces,
		),
	).toEqual({
		date: "2026-12-15",
		values: {
			spaceId: "room",
			from: "10:00",
			to: "12:00",
			headcount: "8",
			layoutId: "",
		},
		still: [],
	});
});

test("what the sentence didn't say stays empty and is listed", () => {
	expect(formFromDraft(answer({}), spaces)).toEqual({
		date: null,
		values: { spaceId: "", from: "", to: "", headcount: "", layoutId: "" },
		still: ["space", "day", "start", "end"],
	});
	expect(
		formFromDraft(answer({ spaceId: "room", start: "14:00" }), spaces).still,
	).toEqual(["day", "end", "people"]);
});

test("a desk: which one is the person's choice; more than one person books one each", () => {
	const desk = formFromDraft(
		answer({ openArea: true, date: "2026-12-12", start: "14:00", people: 2 }),
		spaces,
	);
	expect(desk.values.spaceId).toBe("");
	expect(desk.values.headcount).toBe("");
	expect(desk.still).toEqual(["desk", "end", "deskEach"]);
});

test("a time that isn't a quarter hour is left to pick, never rounded", () => {
	const draft = formFromDraft(
		answer({ spaceId: "room", start: "09:10", end: "11:00", people: 3 }),
		spaces,
	);
	expect(draft.values.from).toBe("");
	expect(draft.values.to).toBe("11:00");
	expect(draft.still).toEqual(["day", "start"]);
});

test("a space that's gone from the list isn't kept", () => {
	expect(
		formFromDraft(answer({ spaceId: "old-room" }), spaces).values.spaceId,
	).toBe("");
});

test("more people than the room holds are kept: the form says so, not the model", () => {
	expect(
		formFromDraft(answer({ spaceId: "room", people: 20 }), spaces).values
			.headcount,
	).toBe("20");
});
