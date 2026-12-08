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
import { groupByFloor } from "@/features/spaces/floors";
import { type Space, spaceQueries } from "@/features/spaces/queries";
import { formatLibyaTime } from "@/lib/libya-time";

import { bookingQueries, type DayBooking } from "./queries";

// One day at the venue: every space, floor by floor, with the slots that
// are taken. Two queries: the spaces (rarely change) and the day's
// bookings (change all the time); the freshness line is the day's.
export function SpaceBoard({ date }: { date: string }) {
	const spaces = useQuery(spaceQueries.list());
	const day = useQuery(bookingQueries.day(date));
	const { t } = useTranslation();

	return (
		<QueryState
			query={spaces}
			showFreshness={false}
			isEmpty={(list) => list.length === 0}
			empty={
				<Empty className="border">
					<EmptyHeader>
						<EmptyTitle>{t("board.noSpaces")}</EmptyTitle>
						<EmptyDescription>{t("board.noSpacesHint")}</EmptyDescription>
					</EmptyHeader>
				</Empty>
			}
		>
			{(spaceList) => (
				<QueryState query={day} empty={null}>
					{(taken) => <Floors spaces={spaceList} taken={taken} />}
				</QueryState>
			)}
		</QueryState>
	);
}

function Floors({ spaces, taken }: { spaces: Space[]; taken: DayBooking[] }) {
	return (
		<div className="grid gap-4">
			{groupByFloor(spaces).map(([floor, floorSpaces]) => (
				<section key={floor} aria-label={floor}>
					<h3 className="text-muted-foreground mb-1 text-xs font-medium uppercase">
						{floor}
					</h3>
					<ul className="divide-y border">
						{floorSpaces.map((space) => (
							<SpaceRow
								key={space.id}
								space={space}
								taken={taken.filter((booking) => booking.spaceId === space.id)}
							/>
						))}
					</ul>
				</section>
			))}
		</div>
	);
}

function SpaceRow({ space, taken }: { space: Space; taken: DayBooking[] }) {
	const outOfService = space.status === "out_of_service";
	const { t } = useTranslation();
	return (
		<li
			className={cn(
				"flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm",
				outOfService && "text-muted-foreground",
			)}
		>
			<span className="w-12 font-mono">{space.code}</span>
			<span className="min-w-32 flex-1">
				{space.name}
				<span className="text-muted-foreground"> · {space.capacity}</span>
			</span>
			{outOfService ? (
				<span className="text-xs">{t("board.outOfService")}</span>
			) : taken.length === 0 ? (
				<span className="text-muted-foreground text-xs">
					{t("board.freeAllDay")}
				</span>
			) : (
				<ul className="flex flex-wrap gap-1" aria-label={t("board.taken")}>
					{taken.map((booking) => (
						<li
							key={booking.id}
							className={cn(
								"border px-1.5 py-0.5 font-mono text-xs",
								booking.mine
									? "border-primary text-primary"
									: "bg-muted text-muted-foreground",
							)}
						>
							{formatLibyaTime(booking.startsAt)}–
							{formatLibyaTime(booking.endsAt)}
							{booking.mine && (
								<span className="sr-only"> {t("board.yours")}</span>
							)}
						</li>
					))}
				</ul>
			)}
		</li>
	);
}
