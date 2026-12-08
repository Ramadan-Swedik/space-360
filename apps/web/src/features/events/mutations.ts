import { ORPCError } from "@orpc/client";
import {
	type QueryClient,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";

import { refreshBookingsTouching } from "@/features/bookings/mutations";
import { orpc } from "@/utils/orpc";

// An event is a hall booking, so it refreshes what a booking does: the
// boards of the days it covers and my list.
export function createEventOptions(queryClient: QueryClient) {
	return orpc.events.create.mutationOptions({
		onSuccess: (event) => refreshBookingsTouching(queryClient, event),
		onError: (error, input) => {
			// 409: the hall was taken (or the link) after the board was
			// loaded. Refresh the board, so the form's own check sees it.
			if (error instanceof ORPCError && error.status === 409) {
				// The API coerces dates, so the input's are typed unknown;
				// the form always sends Dates.
				return refreshBookingsTouching(queryClient, {
					startsAt: new Date(input.when.startsAt as Date),
					endsAt: new Date(input.when.endsAt as Date),
				});
			}
		},
	});
}

export function useCreateEvent() {
	return useMutation(createEventOptions(useQueryClient()));
}
