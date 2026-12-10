import { Button } from "@space-360/ui/components/button";
import { Skeleton } from "@space-360/ui/components/skeleton";
import { cn } from "@space-360/ui/lib/utils";
import type { UseQueryResult } from "@tanstack/react-query";
import { AlertTriangle, Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { formatLibyaTime } from "@/lib/libya-time";
import { describeError } from "@/lib/query-client";

// How current the data on screen is, once there is some:
// - placeholder: the previous key's data, shown while the new key loads
//   (e.g. yesterday's board while today's loads);
// - refreshing: a background refetch is running;
// - refresh-failed: the last refetch failed, so the data may be out of date;
// - settled: the data is what the server last said.
export type Freshness =
	| "placeholder"
	| "refreshing"
	| "refresh-failed"
	| "settled";

export type QueryView<TData> =
	| { kind: "loading" }
	| { kind: "error"; error: Error }
	| { kind: "empty" | "data"; data: TData; freshness: Freshness };

type QueryFields<TData> = Pick<
	UseQueryResult<TData>,
	"data" | "error" | "isFetching" | "isPlaceholderData"
>;

export function viewOf<TData>(
	query: QueryFields<TData>,
	isEmpty: (data: TData) => boolean = () => false,
): QueryView<TData> {
	if (query.data === undefined) {
		return query.error
			? { kind: "error", error: query.error }
			: { kind: "loading" };
	}
	const freshness: Freshness = query.isPlaceholderData
		? "placeholder"
		: query.isFetching
			? "refreshing"
			: query.error
				? "refresh-failed"
				: "settled";
	return {
		kind: isEmpty(query.data) ? "empty" : "data",
		data: query.data,
		freshness,
	};
}

// One way to show a query everywhere: a skeleton while it first loads, the
// error with a retry when there's nothing to show, the empty state, or the
// data with a line saying how current it is. Nested QueryStates can turn
// the line off on the outer one, so a screen shows one line, not two.
export function QueryState<TData>({
	query,
	isEmpty,
	empty,
	loading,
	showFreshness = true,
	children,
}: {
	query: UseQueryResult<TData>;
	isEmpty?: (data: TData) => boolean;
	empty: ReactNode;
	loading?: ReactNode;
	showFreshness?: boolean;
	children: (data: TData) => ReactNode;
}) {
	const view = viewOf(query, isEmpty);
	const { t } = useTranslation();

	if (view.kind === "loading") {
		return (
			<div aria-busy="true" aria-live="polite">
				<span className="sr-only">{t("query.loading")}</span>
				{loading ?? (
					<div className="grid gap-2">
						<Skeleton className="h-8" />
						<Skeleton className="h-8" />
						<Skeleton className="h-8" />
					</div>
				)}
			</div>
		);
	}

	if (view.kind === "error") {
		return (
			<div
				role="alert"
				className="border-destructive/40 flex flex-wrap items-center gap-3 border p-3 text-sm"
			>
				<AlertTriangle className="text-destructive size-4" />
				<span className="flex-1">{describeError(view.error)}</span>
				<Button
					size="sm"
					variant="outline"
					disabled={query.isFetching}
					onClick={() => query.refetch()}
				>
					{query.isFetching ? t("query.tryingAgain") : t("query.tryAgain")}
				</Button>
			</div>
		);
	}

	return (
		<div
			aria-busy={
				view.freshness !== "settled" && view.freshness !== "refresh-failed"
			}
		>
			{showFreshness && (
				<FreshnessLine
					freshness={view.freshness}
					updatedAt={query.dataUpdatedAt}
					onRetry={() => query.refetch()}
				/>
			)}
			<div
				className={cn(
					"transition-opacity",
					view.freshness === "placeholder" && "opacity-50",
				)}
			>
				{view.kind === "empty" ? empty : children(view.data)}
			</div>
		</div>
	);
}

function FreshnessLine({
	freshness,
	updatedAt,
	onRetry,
}: {
	freshness: Freshness;
	updatedAt: number;
	onRetry: () => void;
}) {
	const { t } = useTranslation();
	return (
		<p
			aria-live="polite"
			className={cn(
				"mb-2 flex min-h-6 items-center gap-2 text-xs",
				freshness === "refresh-failed"
					? "text-amber-600"
					: "text-muted-foreground",
			)}
		>
			{freshness === "placeholder" && (
				<>
					<Loader2 className="size-3 animate-spin" /> {t("query.loadingMore")}
				</>
			)}
			{freshness === "refreshing" && (
				<>
					<Loader2 className="size-3 animate-spin" /> {t("query.refreshing")}
				</>
			)}
			{freshness === "refresh-failed" && (
				<>
					<AlertTriangle className="size-3" />
					{t("query.refreshFailed", { time: formatLibyaTime(updatedAt) })}
					<Button
						size="xs"
						variant="link"
						className="h-auto p-0"
						onClick={onRetry}
					>
						{t("query.tryAgain")}
					</Button>
				</>
			)}
			{freshness === "settled" &&
				t("query.updated", { time: formatLibyaTime(updatedAt) })}
		</p>
	);
}
