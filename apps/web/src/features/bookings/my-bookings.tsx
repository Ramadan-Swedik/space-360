import { Button } from "@space-360/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@space-360/ui/components/empty";
import { cn } from "@space-360/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";

import { QueryState } from "@/components/query-state";
import { formatSlot } from "@/lib/libya-time";
import { describeError } from "@/lib/query-client";

import { useCancelBooking } from "./mutations";
import { bookingQueries, type MyBooking } from "./queries";

const STATUS_LABEL: Record<MyBooking["status"], string> = {
	held: "Held, not paid",
	confirmed: "Paid",
	checked_in: "Checked in",
	completed: "Done",
	no_show: "No-show",
	cancelled: "Cancelled",
};

export function MyBookings() {
	const mine = useQuery(bookingQueries.mine());

	return (
		<QueryState
			query={mine}
			isEmpty={(list) => list.length === 0}
			empty={
				<Empty className="border">
					<EmptyHeader>
						<EmptyTitle>No upcoming bookings</EmptyTitle>
						<EmptyDescription>
							Bookings you make show here until they end.
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			}
		>
			{(list) => (
				<ul className="divide-y border">
					{list.map((booking) => (
						<BookingRow key={booking.id} booking={booking} />
					))}
				</ul>
			)}
		</QueryState>
	);
}

// Each row has its own cancel, so a refusal shows on the row it's about.
function BookingRow({ booking }: { booking: MyBooking }) {
	const cancel = useCancelBooking();
	const cancelled = booking.status === "cancelled";
	const slot = formatSlot(booking.startsAt, booking.endsAt);
	return (
		<li
			aria-busy={cancel.isPending}
			className={cn(
				"flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm",
				cancelled && "text-muted-foreground",
			)}
		>
			<span className="w-12 font-mono">{booking.space.code}</span>
			<span className="min-w-40 flex-1">
				{slot}
				<span className="text-muted-foreground"> · {booking.space.name}</span>
			</span>
			<span className={cn("text-xs", cancelled && "line-through")}>
				{STATUS_LABEL[booking.status]}
			</span>
			{/* Free to cancel while held; once paid, only reception changes it. */}
			{booking.status === "held" && (
				<Button
					size="sm"
					variant="outline"
					aria-label={`Cancel ${booking.space.code}, ${slot}`}
					onClick={() => cancel.mutate({ id: booking.id })}
				>
					Cancel
				</Button>
			)}
			{cancel.error && (
				<p role="alert" className="text-destructive w-full text-xs">
					Couldn't cancel: {describeError(cancel.error)}
				</p>
			)}
		</li>
	);
}
