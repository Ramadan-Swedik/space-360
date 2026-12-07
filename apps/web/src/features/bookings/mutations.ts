import { ORPCError } from "@orpc/client";
import {
	type QueryClient,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";

import { libyaDatesCovered } from "@/lib/libya-time";
import { orpc } from "@/utils/orpc";

import { bookingKeys } from "./queries";

type Slot = { startsAt: Date; endsAt: Date };

// A booking changed: refetch the boards of the days it covers and my list.
// Other days, and the spaces, are left alone.
export function refreshBookingsTouching(queryClient: QueryClient, slot: Slot) {
	return Promise.all([
		...libyaDatesCovered(slot.startsAt, slot.endsAt).map((date) =>
			queryClient.invalidateQueries({ queryKey: bookingKeys.day(date) }),
		),
		queryClient.invalidateQueries({ queryKey: bookingKeys.mine() }),
	]);
}

// Booking isn't optimistic: the server decides whether the slot is free,
// and a 409 is a normal answer. The form waits for the answer, then
// refreshes only what the new booking touches.
export function createBookingOptions(queryClient: QueryClient) {
	return orpc.bookings.create.mutationOptions({
		// Returning the promise keeps the form busy until the board shows
		// the new booking.
		onSuccess: (booking) => refreshBookingsTouching(queryClient, booking),
		onError: (error, input) => {
			// 409: someone took the slot after this board was loaded, so the
			// board is out of date. Refresh it so the taken slot shows.
			if (error instanceof ORPCError && error.status === 409) {
				// The API coerces dates, so the input's are typed unknown;
				// the form always sends Dates.
				return refreshBookingsTouching(queryClient, {
					startsAt: new Date(input.startsAt as Date),
					endsAt: new Date(input.endsAt as Date),
				});
			}
		},
	});
}

export function useCreateBooking() {
	return useMutation(createBookingOptions(useQueryClient()));
}
