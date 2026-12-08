import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { bookingQueries } from "@/features/bookings/queries";
import { EventForm } from "@/features/events/event-form";
import { spaceQueries } from "@/features/spaces/queries";
import { libyaDate } from "@/lib/libya-time";

// An organization's contact books a hall for an event (docs/design.md,
// /org). The form starts on today; its own checks load other days.
export const Route = createFileRoute("/_auth/org")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(spaceQueries.list());
		void queryClient.prefetchQuery(bookingQueries.day(libyaDate()));
	},
	component: OrgPage,
});

function OrgPage() {
	const { t } = useTranslation();
	return (
		<main className="container mx-auto grid max-w-3xl content-start gap-6 px-4 py-6">
			<header>
				<h1 className="text-2xl font-semibold">{t("events.title")}</h1>
				<p className="text-muted-foreground text-sm">{t("events.intro")}</p>
			</header>
			<EventForm date={libyaDate()} />
		</main>
	);
}
