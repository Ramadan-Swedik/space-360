import { ORPCError } from "@orpc/server";
import { pgError } from "@space-360/db/errors";
import { bookings } from "@space-360/db/schema/bookings";
import { and, eq } from "drizzle-orm";
import z from "zod";

import { protectedProcedure } from "../index";
import { libyaDay } from "../libya-time";

// The statuses that hold a space: the same list bookings_no_overlap counts.
const HOLDS_THE_SPACE = ["held", "confirmed", "checked_in"] as const;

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
	// What's taken on one day, for the booking board. It never says who
	// booked: only whether it's the caller's own booking.
	day: protectedProcedure
		.route({
			method: "GET",
			path: "/bookings",
			summary: "A day's taken slots",
			description:
				"The bookings that hold a space for any part of a Libyan calendar day (00:00 to 24:00, UTC+2), soonest first. Cancelled, completed and no-show bookings are left out.",
			tags: ["Bookings"],
		})
		.input(z.object({ date: z.iso.date() }))
		.handler(async ({ input, context }) => {
			const { start, end } = libyaDay(input.date);
			const rows = await context.db.query.bookings.findMany({
				columns: {
					id: true,
					spaceId: true,
					startsAt: true,
					endsAt: true,
					status: true,
					userId: true,
				},
				where: {
					status: { in: [...HOLDS_THE_SPACE] },
					startsAt: { lt: end },
					endsAt: { gt: start },
				},
				orderBy: { startsAt: "asc" },
			});
			return rows.map(({ userId, ...booking }) => ({
				...booking,
				mine: userId === context.session.user.id,
			}));
		}),

	// The caller's bookings that haven't ended yet, cancelled ones included
	// so a customer sees that a cancel went through.
	mine: protectedProcedure
		.route({
			method: "GET",
			path: "/bookings/mine",
			summary: "My upcoming bookings",
			description:
				"The signed-in customer's bookings that haven't ended, soonest first, with the space's code and name.",
			tags: ["Bookings"],
		})
		.handler(async ({ context }) => {
			return context.db.query.bookings.findMany({
				columns: {
					id: true,
					kind: true,
					status: true,
					startsAt: true,
					endsAt: true,
					headcount: true,
					priceLyd: true,
				},
				with: {
					space: { columns: { id: true, code: true, name: true } },
				},
				where: {
					userId: context.session.user.id,
					endsAt: { gt: new Date() },
				},
				orderBy: { startsAt: "asc" },
			});
		}),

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

	// Cancelling is free while the booking is only held (docs/design.md,
	// bookings). Once it's paid there are no refunds, so only reception
	// changes it.
	cancel: protectedProcedure
		.route({
			method: "POST",
			path: "/bookings/{id}/cancel",
			summary: "Cancel a held booking",
			description:
				"Frees the space. Only the customer's own booking, and only while it's held (not paid). Cancelling a cancelled booking again answers 200, so a retry is safe.",
			tags: ["Bookings"],
		})
		.input(z.object({ id: z.uuid() }))
		.handler(async ({ input, context }) => {
			const { db, session } = context;
			const result = { id: bookings.id, status: bookings.status };

			// One statement, so a booking paid a moment ago can't be cancelled.
			const [cancelled] = await db
				.update(bookings)
				.set({ status: "cancelled", cancelReason: "Cancelled by the customer" })
				.where(
					and(
						eq(bookings.id, input.id),
						eq(bookings.userId, session.user.id),
						eq(bookings.status, "held"),
					),
				)
				.returning(result);
			if (cancelled) return cancelled;

			const booking = await db.query.bookings.findFirst({
				columns: { id: true, status: true },
				// Someone else's booking is a 404, so ids can't be probed.
				where: { id: input.id, userId: session.user.id },
			});
			if (!booking) {
				throw new ORPCError("NOT_FOUND", { message: "No such booking" });
			}
			if (booking.status === "cancelled") return booking;
			throw new ORPCError("CONFLICT", {
				message:
					booking.status === "confirmed" || booking.status === "checked_in"
						? "This booking is paid, so only reception can change it"
						: "This booking is already over",
			});
		}),
};
