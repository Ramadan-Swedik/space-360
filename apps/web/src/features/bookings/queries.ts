import type { InferRouterOutputs } from "@orpc/server";
import type { AppRouter } from "@space-360/api/routers/index";
import { keepPreviousData } from "@tanstack/react-query";

import { orpc } from "@/utils/orpc";

// The bookings domain. Keys come from oRPC and follow the router, so they
// nest the way the data does:
//
//   bookingKeys.all()      [["bookings"], {}]          everything below
//   bookingKeys.days()     [["bookings", "day"], {}]   every day's board
//   bookingKeys.day(date)  [["bookings", "day"], {input: {date}, type: "query"}]
//   bookingKeys.mine()     [["bookings", "mine"], {type: "query"}]
//
// Writes invalidate the narrowest keys they touch, never all().
export const bookingKeys = {
	all: () => orpc.bookings.key(),
	days: () => orpc.bookings.day.key(),
	day: (date: string) => orpc.bookings.day.queryKey({ input: { date } }),
	mine: () => orpc.bookings.mine.queryKey(),
};

export const bookingQueries = {
	// Other customers book all the time, so a board is fresh for 15 s and
	// refetched every minute while it's open. Changing day keeps the old
	// board on screen (dimmed) until the new one arrives.
	day: (date: string) =>
		orpc.bookings.day.queryOptions({
			input: { date },
			staleTime: 15_000,
			refetchInterval: 60_000,
			placeholderData: keepPreviousData,
		}),
	mine: () => orpc.bookings.mine.queryOptions(),
};

type Outputs = InferRouterOutputs<AppRouter>;
export type DayBooking = Outputs["bookings"]["day"][number];
export type MyBooking = Outputs["bookings"]["mine"][number];
