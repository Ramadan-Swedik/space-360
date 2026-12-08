import { Button } from "@space-360/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@space-360/ui/components/empty";
import { cn } from "@space-360/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { QueryState } from "@/components/query-state";
import { formatSlot } from "@/lib/libya-time";
import { describeError } from "@/lib/query-client";

import { useCancelBooking } from "./mutations";
import { bookingQueries, type MyBooking } from "./queries";

export function MyBookings() {
	const mine = useQuery(bookingQueries.mine());
	const { t } = useTranslation();

	return (
		<QueryState
			query={mine}
			isEmpty={(list) => list.length === 0}
			empty={
				<Empty className="border">
					<EmptyHeader>
						<EmptyTitle>{t("mine.none")}</EmptyTitle>
						<EmptyDescription>{t("mine.noneHint")}</EmptyDescription>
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
	// Also re-renders the row's dates on a language change.
	const { t } = useTranslation();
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
				{t(`mine.status.${booking.status}`)}
			</span>
			{/* Free to cancel while held; once paid, only reception changes it. */}
			{booking.status === "held" && (
				<Button
					size="sm"
					variant="outline"
					aria-label={t("mine.cancelLabel", {
						space: booking.space.code,
						slot,
					})}
					onClick={() => cancel.mutate({ id: booking.id })}
				>
					{t("mine.cancel")}
				</Button>
			)}
			{cancel.error && (
				<p role="alert" className="text-destructive w-full text-xs">
					{t("mine.cancelFailed", { reason: describeError(cancel.error) })}
				</p>
			)}
		</li>
	);
}
