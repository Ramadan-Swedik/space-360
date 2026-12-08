import type { DayBooking } from "./queries";

// The booking on a day's board that holds the space for part of the slot,
// if any. The board lists only bookings that hold their space (held,
// confirmed, checked in), the same ones the database's EXCLUDE rule counts.
export function bookingInTheWay(
	day: DayBooking[],
	spaceId: string,
	slot: { startsAt: Date; endsAt: Date },
): DayBooking | undefined {
	return day.find(
		(booking) =>
			booking.spaceId === spaceId &&
			booking.startsAt < slot.endsAt &&
			booking.endsAt > slot.startsAt,
	);
}
