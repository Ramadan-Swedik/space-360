import { Button } from "@space-360/ui/components/button";
import { Input } from "@space-360/ui/components/input";
import { createFileRoute } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import z from "zod";
import { MyBookings } from "@/features/bookings/my-bookings";
import { bookingQueries } from "@/features/bookings/queries";
import { SpaceBoard } from "@/features/bookings/space-board";
import { BookByTyping } from "@/features/bookings/type-booking";
import { spaceQueries } from "@/features/spaces/queries";
import { addDays, formatDay, libyaDate } from "@/lib/libya-time";

// The day lives in the URL (/book?date=2026-12-08), not in client state: a
// link or a reload shows the same day. A bad date falls back to today.
const bookSearch = z.object({
	date: z.iso.date().optional().catch(undefined),
});

export const Route = createFileRoute("/_auth/book")({
	validateSearch: (search) => bookSearch.parse(search),
	loaderDeps: ({ search }) => ({ date: search.date ?? libyaDate() }),
	// Start the requests as soon as the route matches (or on hover over a
	// link to it), without waiting: each section shows its own loading state.
	loader: ({ context: { queryClient }, deps }) => {
		void queryClient.prefetchQuery(spaceQueries.list());
		void queryClient.prefetchQuery(bookingQueries.day(deps.date));
		void queryClient.prefetchQuery(bookingQueries.mine());
	},
	component: BookPage,
});

function BookPage() {
	const { date } = Route.useLoaderDeps();
	const navigate = Route.useNavigate();
	const today = libyaDate();
	const goTo = (next: string) => navigate({ search: { date: next } });
	const { t } = useTranslation();

	return (
		<main className="container mx-auto grid max-w-4xl content-start gap-8 px-4 py-6">
			<header className="flex flex-wrap items-end justify-between gap-3">
				<div>
					<h1 className="text-2xl font-semibold">{t("book.title")}</h1>
					<p className="text-muted-foreground text-sm">{formatDay(date)}</p>
				</div>
				<div className="flex items-center gap-1">
					<Button
						size="icon"
						variant="outline"
						aria-label={t("book.previousDay")}
						onClick={() => goTo(addDays(date, -1))}
					>
						{/* Back is to the right in Arabic. */}
						<ChevronLeft className="rtl:rotate-180" />
					</Button>
					<Input
						type="date"
						aria-label={t("book.day")}
						className="w-40"
						value={date}
						onChange={(event) => {
							if (event.target.value) goTo(event.target.value);
						}}
					/>
					<Button
						size="icon"
						variant="outline"
						aria-label={t("book.nextDay")}
						onClick={() => goTo(addDays(date, 1))}
					>
						<ChevronRight className="rtl:rotate-180" />
					</Button>
					<Button
						variant="outline"
						disabled={date === today}
						onClick={() => goTo(today)}
					>
						{t("book.today")}
					</Button>
				</div>
			</header>

			<section aria-labelledby="book-title">
				<h2 id="book-title" className="mb-2 font-medium">
					{t("book.bookHeading")}
				</h2>
				<BookByTyping date={date} onDay={goTo} />
			</section>

			<section aria-labelledby="board-title">
				<h2 id="board-title" className="mb-2 font-medium">
					{t("book.spacesHeading")}
				</h2>
				<SpaceBoard date={date} />
			</section>

			<section aria-labelledby="mine-title">
				<h2 id="mine-title" className="mb-2 font-medium">
					{t("book.mineHeading")}
				</h2>
				<MyBookings />
			</section>
		</main>
	);
}
