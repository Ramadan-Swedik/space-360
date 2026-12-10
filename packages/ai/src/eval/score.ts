import type { BookingDraft } from "../draft-schema";

// How a draft is scored (Day 11): the five fields space, date, start, end
// and people. A wrong value is one error; a value the sentence never gave
// is one error (a guess). A value the sentence gave but the draft left out
// is wrong too ("missed"). The wording of missing isn't scored.
export const SCORED = ["space", "date", "start", "end", "people"] as const;
export type Scored = (typeof SCORED)[number];
export type RightDraft = Pick<BookingDraft, Scored>;

export type FieldError = {
	field: Scored;
	kind: "wrong" | "guess" | "missed";
	right: string | number | null;
	got: string | number | null;
};

export function scoreDraft(right: RightDraft, draft: RightDraft): FieldError[] {
	return SCORED.flatMap((field) => {
		const want = right[field];
		const got = draft[field];
		if (want === got) return [];
		const kind = want === null ? "guess" : got === null ? "missed" : "wrong";
		return [{ field, kind, right: want, got }];
	});
}
