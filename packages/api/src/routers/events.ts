import { pgError } from "@space-360/db/errors";
import { bookingAttendees, bookings } from "@space-360/db/schema/index";
import z from "zod";

import { fieldError } from "../field-error";
import { protectedProcedure } from "../index";
import { attendeeList, signupSlug } from "../inputs";

export const createEventInput = z
	.object({
		hall: z.object({ spaceId: z.uuid(), layoutId: z.uuid() }),
		when: z
			.object({ startsAt: z.coerce.date(), endsAt: z.coerce.date() })
			.refine((when) => when.endsAt > when.startsAt, {
				message: "It has to end after it starts",
				path: ["endsAt"],
			}),
		headcount: z.int().positive(),
		// Present for an open event: its public sign-up page /e/<slug>.
		signup: z.object({ slug: signupSlug }).nullable().default(null),
		attendees: attendeeList.default([]),
	})
	.refine((event) => event.attendees.length <= event.headcount, {
		message: "More people on the list than the headcount",
		path: ["attendees"],
	});

// Events: a hall booked with a layout and a headcount, and the organizer's
// list of who's coming (docs/design.md, events).
export const eventsRouter = {
	create: protectedProcedure
		.route({
			method: "POST",
			path: "/events",
			successStatus: 201,
			summary: "Book a hall for an event",
			description:
				"Holds the hall with the chosen layout and saves the organizer's list in one go. A refusal names the field it's about in data.issues, e.g. 409 on when.startsAt when the hall is taken.",
			tags: ["Events"],
		})
		.input(createEventInput)
		.handler(async ({ input, context }) => {
			const { db, session } = context;

			const hall = await db.query.spaces.findFirst({
				where: { id: input.hall.spaceId },
				with: { layouts: true },
			});
			if (!hall) {
				throw fieldError("NOT_FOUND", ["hall", "spaceId"], "No such hall");
			}
			if (hall.kind !== "hall") {
				throw fieldError(
					"BAD_REQUEST",
					["hall", "spaceId"],
					"Events are held in a hall",
				);
			}
			if (hall.status === "out_of_service") {
				throw fieldError(
					"CONFLICT",
					["hall", "spaceId"],
					"This hall is out of service",
				);
			}
			const layout = hall.layouts.find((l) => l.id === input.hall.layoutId);
			if (!layout) {
				throw fieldError(
					"BAD_REQUEST",
					["hall", "layoutId"],
					"That layout isn't one of this hall's",
				);
			}
			if (input.headcount > layout.capacity) {
				throw fieldError(
					"BAD_REQUEST",
					["headcount"],
					`Set as ${layout.name}, the hall seats ${layout.capacity}`,
				);
			}

			try {
				return await db.transaction(async (tx) => {
					const [event] = await tx
						.insert(bookings)
						.values({
							spaceId: hall.id,
							userId: session.user.id,
							kind: "event",
							startsAt: input.when.startsAt,
							endsAt: input.when.endsAt,
							layoutId: layout.id,
							headcount: input.headcount,
							signupSlug: input.signup?.slug ?? null,
							createdBy: session.user.id,
						})
						.returning({
							id: bookings.id,
							spaceId: bookings.spaceId,
							status: bookings.status,
							startsAt: bookings.startsAt,
							endsAt: bookings.endsAt,
							headcount: bookings.headcount,
							signupSlug: bookings.signupSlug,
						});
					if (!event) throw new Error("insert returned no booking");
					if (input.attendees.length > 0) {
						await tx.insert(bookingAttendees).values(
							input.attendees.map((person) => ({
								bookingId: event.id,
								fullName: person.fullName,
								phone: person.phone,
								source: "org_list" as const,
							})),
						);
					}
					return { ...event, attendees: input.attendees.length };
				});
			} catch (error) {
				const pg = pgError(error);
				// bookings_no_overlap: the hall is held for part of that time.
				if (pg?.code === "23P01") {
					throw fieldError(
						"CONFLICT",
						["when", "startsAt"],
						"The hall is booked for part of that time",
					);
				}
				if (
					pg?.code === "23505" &&
					pg.constraint === "bookings_signup_slug_key"
				) {
					throw fieldError(
						"CONFLICT",
						["signup", "slug"],
						"Another event has this link",
					);
				}
				throw error;
			}
		}),

	// For the form, while the organizer types the link.
	slugFree: protectedProcedure
		.route({
			method: "GET",
			path: "/events/slug-free",
			summary: "Is a sign-up link free?",
			tags: ["Events"],
		})
		.input(z.object({ slug: signupSlug }))
		.handler(async ({ input, context }) => {
			const taken = await context.db.query.bookings.findFirst({
				columns: { id: true },
				where: { signupSlug: input.slug },
			});
			return { slug: input.slug, free: !taken };
		}),
};
