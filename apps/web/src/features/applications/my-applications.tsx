import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@space-360/ui/components/empty";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { QueryState } from "@/components/query-state";
import { formatDay, libyaDate } from "@/lib/libya-time";

import { applicationQueries } from "./queries";

const dayOf = (instant: Date | string) =>
	formatDay(libyaDate(new Date(instant)));

export function MyApplications() {
	const mine = useQuery(applicationQueries.mine());
	const { t } = useTranslation();

	return (
		<QueryState
			query={mine}
			isEmpty={(list) => list.length === 0}
			empty={
				<Empty className="border">
					<EmptyHeader>
						<EmptyTitle>{t("apply.none")}</EmptyTitle>
						<EmptyDescription>{t("apply.noneHint")}</EmptyDescription>
					</EmptyHeader>
				</Empty>
			}
		>
			{(list) => (
				<ul className="divide-y border">
					{list.map((application) => (
						<li
							key={application.id}
							className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2 text-sm"
						>
							<span className="font-medium">{application.plan.name}</span>
							<span className="flex-1">
								{t(`applicationStatus.${application.status}`)}
							</span>
							<span className="text-muted-foreground text-xs">
								{application.decidedAt
									? t("apply.answeredOn", {
											date: dayOf(application.decidedAt),
										})
									: t("apply.sentOn", { date: dayOf(application.createdAt) })}
							</span>
							{/* Shown as text: React escapes it, so markup in a note stays words. */}
							{application.note && (
								<p className="text-muted-foreground w-full text-xs whitespace-pre-line">
									{application.note}
								</p>
							)}
						</li>
					))}
				</ul>
			)}
		</QueryState>
	);
}
