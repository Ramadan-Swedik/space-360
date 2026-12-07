import { ORPCError } from "@orpc/client";
import { QueryCache, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

// A 4xx answer (bad input, signed out, not found, taken) is the same the
// second time, so only network failures and 5xx are retried.
export function shouldRetry(failureCount: number, error: unknown) {
	if (error instanceof ORPCError && error.status < 500) return false;
	return failureCount < 2;
}

export function createQueryClient() {
	return new QueryClient({
		defaultOptions: {
			queries: {
				// Server data is fresh for 30 s; after that it's refetched in the
				// background when a screen mounts it or the window regains focus.
				// Each domain's queries.ts can set its own.
				staleTime: 30_000,
				retry: shouldRetry,
			},
			// A write is never repeated behind the customer's back.
			mutations: { retry: false },
		},
		queryCache: new QueryCache({
			onError: (error, query) => {
				// A first load that fails shows its error where the data would
				// be (QueryState). Only a background refetch that fails, while
				// older data stays on screen, needs a toast. One toast per
				// query, so a failing refetch interval doesn't stack them.
				if (query.state.data === undefined) return;
				toast.error(`Couldn't refresh: ${error.message}`, {
					id: query.queryHash,
					action: {
						label: "Retry",
						onClick: () => {
							query.invalidate();
						},
					},
				});
			},
		}),
	});
}
