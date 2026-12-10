import { Button } from "@space-360/ui/components/button";
import {
	Card,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@space-360/ui/components/card";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@space-360/ui/components/empty";
import { Tabs, TabsList, TabsTrigger } from "@space-360/ui/components/tabs";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import z from "zod";

import { QueryState } from "@/components/query-state";
import { applicationQueries } from "@/features/applications/queries";
import { ApplicationsTable } from "@/features/reception/applications-table";

const STATUSES = ["pending", "waitlisted", "accepted", "rejected"] as const;
const FILTERS = [...STATUSES, "all"] as const;
type Filter = (typeof FILTERS)[number];

// The view lives in the URL (?status=waitlisted&page=2), so a reload or a
// shared link opens the same one. Both are optional, so a plain link to
// the page works; a bad value is dropped and the default used.
const applicationsSearch = z.object({
	status: z.enum(FILTERS).optional().catch(undefined),
	page: z.coerce.number().int().min(1).optional().catch(undefined),
});

type View = { status: Filter; page: number };

const viewOf = (search: z.infer<typeof applicationsSearch>): View => ({
	status: search.status ?? "pending",
	page: search.page ?? 1,
});

const toInput = ({ status, page }: View) => ({
	status: status === "all" ? undefined : status,
	page,
});

export const Route = createFileRoute("/_auth/reception/applications")({
	validateSearch: (search) => applicationsSearch.parse(search),
	loaderDeps: ({ search }) => viewOf(search),
	loader: ({ context: { queryClient }, deps }) => {
		void queryClient.prefetchQuery(applicationQueries.list(toInput(deps)));
	},
	component: ApplicationsPage,
});

function ApplicationsPage() {
	const search = viewOf(Route.useSearch());
	const navigate = Route.useNavigate();
	const list = useQuery(applicationQueries.list(toInput(search)));
	const { t } = useTranslation();
	const counts = list.data?.counts;
	const pages = list.data
		? Math.max(1, Math.ceil(list.data.total / list.data.pageSize))
		: 1;
	const goTo = (next: Partial<View>) =>
		navigate({ search: { ...search, ...next } });

	return (
		// SidebarInset (the layout) is the page's <main>.
		<div className="grid content-start gap-6 p-4 md:p-6">
			<header>
				<h1 className="text-2xl font-semibold">
					{t("reception.applications")}
				</h1>
				<p className="text-muted-foreground max-w-2xl text-sm">
					{t("reception.applicationsIntro")}
				</p>
			</header>

			{/* dashboard-01's cards: how many in each status. */}
			<ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
				{STATUSES.map((status) => (
					<li key={status}>
						<Card size="sm">
							<CardHeader>
								<CardDescription>
									{t(`reception.status.${status}`)}
								</CardDescription>
								<CardTitle className="text-2xl tabular-nums">
									{counts ? counts[status] : "–"}
								</CardTitle>
							</CardHeader>
						</Card>
					</li>
				))}
			</ul>

			<Tabs
				value={search.status}
				onValueChange={(status) => goTo({ status: status as Filter, page: 1 })}
			>
				<TabsList aria-label={t("reception.filter")}>
					{FILTERS.map((filter) => (
						<TabsTrigger key={filter} value={filter}>
							{t(`reception.status.${filter}`)}
						</TabsTrigger>
					))}
				</TabsList>
			</Tabs>

			<QueryState
				query={list}
				isEmpty={(data) => data.items.length === 0}
				empty={
					<Empty className="border">
						<EmptyHeader>
							<EmptyTitle>{t(`reception.empty.${search.status}`)}</EmptyTitle>
							<EmptyDescription>{t("reception.emptyHint")}</EmptyDescription>
						</EmptyHeader>
					</Empty>
				}
			>
				{(data) => (
					<div className="grid gap-3">
						<div className="overflow-x-auto border">
							<ApplicationsTable items={data.items} />
						</div>
						{pages > 1 && (
							<nav
								aria-label={t("reception.page", { page: search.page, pages })}
								className="flex items-center justify-end gap-2 text-sm"
							>
								<Button
									size="icon"
									variant="outline"
									aria-label={t("reception.previousPage")}
									disabled={search.page <= 1}
									onClick={() => goTo({ page: search.page - 1 })}
								>
									<ChevronLeft className="rtl:rotate-180" />
								</Button>
								<span>{t("reception.page", { page: search.page, pages })}</span>
								<Button
									size="icon"
									variant="outline"
									aria-label={t("reception.nextPage")}
									disabled={search.page >= pages}
									onClick={() => goTo({ page: search.page + 1 })}
								>
									<ChevronRight className="rtl:rotate-180" />
								</Button>
							</nav>
						)}
					</div>
				)}
			</QueryState>
		</div>
	);
}
