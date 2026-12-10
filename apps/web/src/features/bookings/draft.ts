import type { Space } from "@/features/spaces/queries";

import { type BookingFormValues, emptyBooking } from "./form-values";

// What POST /api/bookings/draft answers: what the sentence said, null
// where it didn't.
export type DraftAnswer = {
	spaceId: string | null;
	openArea: boolean;
	date: string | null;
	start: string | null;
	end: string | null;
	people: number | null;
};

// What the person still has to choose, worded by the page.
export type StillToFill =
	| "space"
	| "desk"
	| "day"
	| "start"
	| "end"
	| "people"
	| "deskEach";

// The form's times are quarter hours; anything else is left for the
// person to pick, never rounded.
const QUARTER_HOUR = /^([01]\d|2[0-3]):(00|15|30|45)$/;

// A draft as the booking form's starting values. Only what the sentence
// said is filled; the rest is empty and listed, so nothing the model
// didn't read looks chosen. The person checks it and presses Book.
export function formFromDraft(
	draft: DraftAnswer,
	spaces: readonly Space[],
): { date: string | null; values: BookingFormValues; still: StillToFill[] } {
	const space = spaces.find((candidate) => candidate.id === draft.spaceId);
	const time = (value: string | null) =>
		value && QUARTER_HOUR.test(value) ? value : "";
	const values: BookingFormValues = {
		...emptyBooking(),
		spaceId: space?.id ?? "",
		from: time(draft.start),
		to: time(draft.end),
		headcount:
			space && space.kind !== "seat" && draft.people
				? String(draft.people)
				: "",
	};

	const still: StillToFill[] = [];
	if (!space) still.push(draft.openArea ? "desk" : "space");
	if (!draft.date) still.push("day");
	if (!values.from) still.push("start");
	if (!values.to) still.push("end");
	if (space && space.kind !== "seat" && !draft.people) still.push("people");
	if (draft.openArea && (draft.people ?? 1) > 1) still.push("deskEach");
	return { date: draft.date, values, still };
}
