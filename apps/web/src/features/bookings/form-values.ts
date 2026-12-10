import { message } from "@space-360/api/messages";
import z from "zod";

import type { Space } from "@/features/spaces/queries";
import { libyaDateTime } from "@/lib/libya-time";

// Messages are i18n keys ("book.pickSpace", and the API's
// "endBeforeStart"), worded where the error is shown.

// What the customer fills in to book a slot on the board's day, kept as
// typed; toCreateBookingInput turns it into what the API takes.
export type BookingFormValues = {
	spaceId: string;
	from: string;
	to: string;
	headcount: string;
	layoutId: string;
};

export function emptyBooking(): BookingFormValues {
	return {
		spaceId: "",
		from: "09:00",
		to: "10:00",
		headcount: "",
		layoutId: "",
	};
}

// A seat is one person; rooms, offices and halls say how many are coming.
export const takesHeadcount = (space: Space | undefined) =>
	Boolean(space && space.kind !== "seat");

// The most people a booking holds: the chosen layout's seats, else the
// space's (the API's rule).
export function capacityOf(space: Space, layoutId: string) {
	return (
		space.layouts.find((layout) => layout.id === layoutId)?.capacity ??
		space.capacity
	);
}

export function bookingFormSchema(spaceOf: (id: string) => Space | undefined) {
	return z
		.object({
			spaceId: z.string().min(1, "book.pickSpace"),
			// Empty until chosen: a typed booking leaves out the times the
			// sentence didn't give.
			from: z.string().min(1, "book.pickStart"),
			to: z.string().min(1, "book.pickEnd"),
			headcount: z.string(),
			layoutId: z.string(),
		})
		.superRefine(
			(booking, ctx) => {
				if (booking.from && booking.to && booking.to <= booking.from) {
					ctx.addIssue({
						code: "custom",
						message: message("endBeforeStart"),
						path: ["to"],
					});
				}
				// Optional, and only asked of a space that takes a headcount.
				const space = spaceOf(booking.spaceId);
				const typed = booking.headcount.trim();
				if (!space || !takesHeadcount(space) || typed === "") return;
				const capacity = capacityOf(space, booking.layoutId);
				const problem = !/^\d+$/.test(typed)
					? { message: "book.wholeNumber" }
					: Number(typed) < 1
						? { message: "book.atLeastOne" }
						: Number(typed) > capacity
							? {
									message: "book.spaceHolds",
									params: { space: space.code, count: capacity },
								}
							: undefined;
				if (problem)
					ctx.addIssue({ code: "custom", ...problem, path: ["headcount"] });
			},
			// The times and the headcount are checked before a space is picked too.
			{ when: ({ value }) => typeof value === "object" && value !== null },
		);
}

export function toCreateBookingInput(
	values: BookingFormValues,
	date: string,
	space: Space | undefined,
) {
	const headcount = values.headcount.trim();
	return {
		spaceId: values.spaceId,
		startsAt: libyaDateTime(date, values.from),
		endsAt: libyaDateTime(date, values.to),
		headcount:
			takesHeadcount(space) && headcount ? Number(headcount) : undefined,
		layoutId: values.layoutId || undefined,
	};
}
