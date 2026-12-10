import { expect, test } from "bun:test";

import { draftPrompt } from "./prompt";

const today = "2026-12-09";

test("the prompt carries today, the spaces and the sentence last", () => {
	const prompt = draftPrompt({
		today,
		spaces: [{ name: "Room 1", seats: 12 }],
		text: "Room 1 tomorrow",
	});
	expect(prompt).toStartWith(
		"Today is 2026-12-09.\nSpaces: Room 1 (12 seats).",
	);
	expect(prompt).toEndWith("\n\nRoom 1 tomorrow");
	expect(prompt).not.toContain("desk");
	expect(prompt).toContain("Never swap them.");
	expect(prompt).toContain("from 10 to 1 is 10:00 to 13:00");
});

test("with an open area, a desk is named as it", () => {
	const prompt = draftPrompt({
		today,
		spaces: [
			{ name: "Room 1", seats: 12 },
			{ name: "Open area", seats: 40 },
		],
		text: "A desk tomorrow",
	});
	expect(prompt).toContain(
		"a desk, a hot desk or a seat (مكتب) means Open area",
	);
	expect(prompt).toContain(
		"One desk with no number of people is for 1 person.",
	);
});
