import type { DraftSpace } from "./draft-schema";

// The desks have no name of their own: the app offers them as one space.
export const OPEN_AREA = "Open area";

// What the model is told along with the sentence. The model has no clock:
// without today's date, "next Tuesday" has no answer.
// Each change here is measured on the ten test sentences first
// (bun run ai:eval; docs/ai-eval.md): fewer errors, keep it; more, undo.
export function draftPrompt({
	today,
	spaces,
	text,
}: {
	today: string; // 2026-12-09, in Libya
	spaces: readonly DraftSpace[];
	text: string;
}) {
	const list = spaces
		.map((space) => `${space.name} (${space.seats} seats)`)
		.join(", ");
	return [
		`Today is ${today}.`,
		`Spaces: ${list}.`,
		// v1: "a desk" and "hot desk" were missed (baseline R02, R07).
		...(spaces.some((space) => space.name === OPEN_AREA)
			? [
					`${OPEN_AREA} is the desks: a desk, a hot desk or a seat (مكتب) means ${OPEN_AREA}.`,
					// v2: one desk with no number left people empty (v1 R02, R09).
					"One desk with no number of people is for 1 person. A room with no number stays null.",
				]
			: []),
		"Fill only what the sentence says. Leave everything else null and list it in missing.",
		// v3: "from 14:00 to 11:00" drafted end 11:00 (v2 R10).
		// v4: v3 read "from 10 to 1" as an end before the start (v3-repeat R03).
		"A bare hour (no minutes, no am or pm) is read as the venue's day: from 10 to 1 is 10:00 to 13:00, من 9 لين 5 is 09:00 to 17:00. A time with minutes, like 11:00, is taken as written.",
		"An end at or before the start is not an end: leave end null and list it in missing. Never swap them.",
		"",
		text,
	].join("\n");
}
