import { DraftError } from "@space-360/ai";
import z from "zod";

import { refusal } from "../field-error";
import { protectedProcedure } from "../index";
import { libyaToday } from "../libya-time";
import { message } from "../messages";

// What the model may name: each room and hall by its name, and the desks
// as one "Open area" (which desk is the person's choice on the board, not
// the model's).
export const OPEN_AREA = "Open area";

export const draftBookingInput = z.object({
	text: z
		.string()
		.trim()
		.min(1, message("draftEmpty"))
		.max(300, message("draftTooLong")),
});

// One sentence at a time per person: each draft runs a model, so a person
// can't start many at once.
const drafting = new Set<string>();

// A typed sentence becomes a draft for the booking form. It books nothing:
// the form shows the draft, the person checks it and presses Book, and
// POST /api/bookings checks the space, the time and the headcount as
// always.
export const draftBooking = protectedProcedure
	.route({
		method: "POST",
		path: "/bookings/draft",
		summary: "Draft a booking from a sentence",
		description:
			"Reads a sentence like \"Room for 8 next Tuesday from 10 to 12\" and returns what it says: the space, the date, the times and the people, null where the sentence doesn't say. Books nothing. 503 when drafting is off on this server, too slow, or the sentence couldn't be read.",
		tags: ["Bookings"],
	})
	.input(draftBookingInput)
	.handler(async ({ input, context }) => {
		const { db, session, draftBooking } = context;
		if (!draftBooking) throw refusal("SERVICE_UNAVAILABLE", "draftingOff");
		const userId = session.user.id;
		if (drafting.has(userId)) throw refusal("CONFLICT", "draftRunning");

		const spaces = await db.query.spaces.findMany({
			where: { status: "available" },
			columns: { id: true, name: true, kind: true, capacity: true },
			orderBy: { name: "asc" },
		});
		const rooms = spaces.filter((space) => space.kind !== "seat");
		const desks = spaces.filter((space) => space.kind === "seat");
		const choices = [
			...rooms.map((room) => ({ name: room.name, seats: room.capacity })),
			...(desks.length ? [{ name: OPEN_AREA, seats: desks.length }] : []),
		];
		if (choices.length === 0) {
			throw refusal("SERVICE_UNAVAILABLE", "draftFailed");
		}

		drafting.add(userId);
		try {
			const { draft, usage } = await draftBooking(input.text, {
				today: libyaToday(),
				spaces: choices,
			});
			// What a draft costs, never what was typed.
			console.log(
				`draft: ${usage.model}, ${usage.inputTokens} tokens in, ${usage.outputTokens} out, $${usage.costUsd.toFixed(4)}, ${usage.ms} ms`,
			);
			const room = rooms.find((candidate) => candidate.name === draft.space);
			return {
				spaceId: room?.id ?? null,
				openArea: draft.space === OPEN_AREA,
				date: draft.date,
				start: draft.start,
				end: draft.end,
				people: draft.people,
			};
		} catch (error) {
			if (error instanceof DraftError) {
				throw refusal(
					"SERVICE_UNAVAILABLE",
					error.reason === "noToken"
						? "draftingOff"
						: error.reason === "timeout"
							? "draftTooSlow"
							: "draftFailed",
				);
			}
			throw error;
		} finally {
			drafting.delete(userId);
		}
	});
