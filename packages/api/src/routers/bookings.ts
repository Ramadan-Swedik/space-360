import { ORPCError } from "@orpc/server";
import { pgError } from "@space-360/db/errors";
import { bookings } from "@space-360/db/schema/bookings";
import z from "zod";

import { protectedProcedure } from "../index";

// What a booking of each kind of space is called (docs/design.md, bookings).
// A subscriber's fixed seat (seat_term) comes with the subscription, not here.
const BOOKING_KIND = {
	seat: "seat_day",
	private_office: "office",
	meeting_room: "room",
	hall: "event",
} as const;

// Dates arrive as Date over RPC and as ISO strings over REST; coerce takes
// both, e.g. "2026-12-08T09:00:00+02:00".
export const createBookingInput = z
	.object({
		spaceId: z.uuid(),
		startsAt: z.coerce.date(),
		endsAt: z.coerce.date(),
		layoutId: z.uuid().optional(),
		headcount: z.int().positive().optional(),
	})
	// Checked here so the customer gets a clear 400; the database would also
	// refuse it, but with a less useful error.
	.refine((booking) => booking.endsAt > booking.startsAt, {
		message: "endsAt must be after startsAt",
		path: ["endsAt"],
	});

export const bookingsRouter = {
	create: protectedProcedure
		.route({
			method: "POST",
			path: "/bookings",
			successStatus: 201,
			summary: "Book a space",
			description:
				"Holds the space for the signed-in customer. 409 when the space is already booked for any part of that time, or out of service.",
			tags: ["Bookings"],
		})
		.input(createBookingInput)
		.handler(async ({ input, context }) => {
			const { db, session } = context;

			const space = await db.query.spaces.findFirst({
				where: { id: input.spaceId },
			});
			if (!space) {
				throw new ORPCError("NOT_FOUND", { message: "No such space" });
			}
			if (space.status === "out_of_service") {
				throw new ORPCError("CONFLICT", {
					message: "This space is out of service",
				});
			}

			// A hall holds as many as its chosen layout allows.
			let capacity = space.capacity;
			if (input.layoutId) {
				const layout = await db.query.spaceLayouts.findFirst({
					where: { id: input.layoutId, spaceId: space.id },
				});
				if (!layout) {
					throw new ORPCError("BAD_REQUEST", {
						message: "That layout doesn't belong to this space",
					});
				}
				capacity = layout.capacity;
			}
			if (input.headcount !== undefined && input.headcount > capacity) {
				throw new ORPCError("BAD_REQUEST", {
					message: `This space holds at most ${capacity} people`,
				});
			}

			try {
				const [booking] = await db
					.insert(bookings)
					.values({
						spaceId: space.id,
						userId: session.user.id,
						kind: BOOKING_KIND[space.kind],
						startsAt: input.startsAt,
						endsAt: input.endsAt,
						layoutId: input.layoutId,
						headcount: input.headcount,
						createdBy: session.user.id,
					})
					.returning({
						id: bookings.id,
						spaceId: bookings.spaceId,
						kind: bookings.kind,
						status: bookings.status,
						startsAt: bookings.startsAt,
						endsAt: bookings.endsAt,
						layoutId: bookings.layoutId,
						headcount: bookings.headcount,
						priceLyd: bookings.priceLyd,
					});
				if (!booking) throw new Error("insert returned no booking");
				return booking;
			} catch (error) {
				// bookings_no_overlap: someone holds this space for part of that
				// time, even if their request landed a moment before this one.
				if (pgError(error)?.code === "23P01") {
					throw new ORPCError("CONFLICT", {
						message: "This space is already booked for that time",
					});
				}
				throw error;
			}
		}),
};
