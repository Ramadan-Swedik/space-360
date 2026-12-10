import { ORPCError } from "@orpc/client";
import {
	type QueryClient,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";

import { libyaDatesCovered } from "@/lib/libya-time";
import { orpc } from "@/utils/orpc";

import { bookingKeys, type DayBooking } from "./queries";

type Slot = { startsAt: Date; endsAt: Date };

// A booking changed: refetch the boards of the days it covers and my list.
// Other days, and the spaces, are left alone. With refetchType "none" they
// are only marked out of date, for a refetch later.
export function refreshBookingsTouching(
	queryClient: QueryClient,
	slot: Slot,
	refetchType: "active" | "none" = "active",
) {
	return Promise.all([
		...libyaDatesCovered(slot.startsAt, slot.endsAt).map((date) =>
			queryClient.invalidateQueries({
				queryKey: bookingKeys.day(date),
				refetchType,
			}),
		),
		queryClient.invalidateQueries({
			queryKey: bookingKeys.mine(),
			refetchType,
		}),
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

const byStart = (a: DayBooking, b: DayBooking) =>
	a.startsAt.getTime() - b.startsAt.getTime();

// Cancelling is optimistic. The owner of a held booking can always cancel
// it, so the answer is nearly always yes: my row says "Cancelled" and the
// slot leaves the boards at once, before the server answers.
export function cancelBookingOptions(queryClient: QueryClient) {
	const mutationKey = orpc.bookings.cancel.mutationKey();
	return orpc.bookings.cancel.mutationOptions({
		onMutate: async ({ id }) => {
			// The button is on my list, so the booking is in it.
			const booking = queryClient
				.getQueryData(bookingKeys.mine())
				?.find((b) => b.id === id);
			if (!booking) return undefined;
			const days = libyaDatesCovered(booking.startsAt, booking.endsAt);

			// A refetch already on its way would overwrite the change.
			await Promise.all(
				[bookingKeys.mine(), ...days.map(bookingKeys.day)].map((queryKey) =>
					queryClient.cancelQueries({ queryKey }),
				),
			);

			queryClient.setQueryData(bookingKeys.mine(), (list) =>
				list?.map((b) =>
					b.id === id ? { ...b, status: "cancelled" as const } : b,
				),
			);
			const removed: [date: string, entry: DayBooking][] = [];
			for (const date of days) {
				const entry = queryClient
					.getQueryData(bookingKeys.day(date))
					?.find((b) => b.id === id);
				if (!entry) continue;
				removed.push([date, entry]);
				queryClient.setQueryData(bookingKeys.day(date), (board) =>
					board?.filter((b) => b.id !== id),
				);
			}
			return { booking, removed };
		},
		// Put back this booking only, not a snapshot of the whole list: a
		// snapshot would also undo another cancel that's still on its way.
		onError: (_error, { id }, undo) => {
			if (!undo) return;
			const { status } = undo.booking;
			queryClient.setQueryData(bookingKeys.mine(), (list) =>
				list?.map((b) => (b.id === id ? { ...b, status } : b)),
			);
			for (const [date, entry] of undo.removed) {
				queryClient.setQueryData(bookingKeys.day(date), (board) =>
					board && !board.some((b) => b.id === id)
						? [...board, entry].sort(byStart)
						: board,
				);
			}
		},
		onSettled: async (_data, _error, _input, undo) => {
			// Mark what the booking touched as out of date...
			await (undo
				? refreshBookingsTouching(queryClient, undo.booking, "none")
				: queryClient.invalidateQueries({
						queryKey: bookingKeys.mine(),
						refetchType: "none",
					}));
			// ...and refetch once no other cancel is on its way. Before that,
			// the answer could bring back a row that's still being cancelled.
			// (This one still counts as on its way until onSettled ends.)
			if (queryClient.isMutating({ mutationKey }) > 1) return;
			await queryClient.refetchQueries({
				queryKey: bookingKeys.all(),
				type: "active",
				predicate: (query) => query.state.isInvalidated,
			});
		},
	});
}

export function useCancelBooking() {
	return useMutation(cancelBookingOptions(useQueryClient()));
}

// Reads a typed sentence into a draft for the booking form. It books
// nothing and changes no data, so nothing is refreshed.
export const useDraftBooking = () =>
	useMutation(orpc.bookings.draft.mutationOptions());
