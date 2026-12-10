import { z } from "zod";

// One booking, drafted from a sentence someone typed (Day 11). The same
// fields as booking a space; null means the sentence didn't say it. The
// spaces are given, not fixed: the app passes the venue's, the evaluation
// the ten test cases'.
export type DraftSpace = { name: string; seats: number };

export function bookingDraftSchema(spaces: readonly DraftSpace[]) {
	const names = spaces.map((space) => space.name);
	if (names.length === 0) throw new Error("A draft needs at least one space");
	return z.object({
		space: z.enum(names as [string, ...string[]]).nullable(),
		date: z.iso.date().nullable(), // 2026-12-15
		start: z.iso.time({ precision: -1 }).nullable(), // 10:00
		end: z.iso.time({ precision: -1 }).nullable(), // 13:00
		people: z.number().int().positive().nullable(),
		missing: z.array(z.string()), // what to ask, e.g. "end time"
	});
}

export type BookingDraft = z.infer<ReturnType<typeof bookingDraftSchema>>;

// The schema as the Agent SDK takes it: JSON Schema draft-7.
export const draftJsonSchema = (spaces: readonly DraftSpace[]) =>
	z.toJSONSchema(bookingDraftSchema(spaces), { target: "draft-7" });
