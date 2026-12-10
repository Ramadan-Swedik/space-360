import { ORPCError } from "@orpc/client";
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { i18n } from "@/i18n";
import { sayIssue } from "@/i18n/say";

// A 4xx answer (bad input, signed out, not found, taken) is the same the
// second time, so only network failures and 5xx are retried.
export function shouldRetry(failureCount: number, error: unknown) {
	if (error instanceof ORPCError && error.status < 500) return false;
	return failureCount < 2;
}

export type Message = { message: string; params?: Record<string, unknown> };

// The app's words for a refusal that has none of its own, by status.
const BY_STATUS: Record<number, string> = {
	400: "errors.badInput",
	401: "errors.signedOut",
	403: "errors.notAllowed",
	404: "errors.notFound",
};

// What to tell a person, as a message to word in their language. The
// server's refusals carry a key and params ("spaceHolds", { count: 14 });
// oRPC's own ("Unauthorized") are worded by status; anything that isn't an
// ORPCError is a network failure, which the browser words "Failed to fetch".
export function errorMessage(error: unknown): Message {
	if (!(error instanceof ORPCError)) return { message: "errors.network" };
	const params = (
		error.data as { params?: Record<string, unknown> } | undefined
	)?.params;
	if (i18n.exists(error.message, params)) {
		return { message: error.message, params };
	}
	if (error.status >= 500) return { message: "errors.server" };
	return { message: BY_STATUS[error.status] ?? error.message };
}

// The same, worded now in the current language.
export function describeError(error: unknown): string {
	return sayIssue(errorMessage(error)) ?? "";
}

// 401: the server doesn't know who this is (signed out, the login expired,
// or a staff login is older than 8 hours).
export const isSignedOut = (error: unknown) =>
	error instanceof ORPCError && error.status === 401;

// What a 401 does. main.tsx points it at the router: to sign in, then back.
let goToSignIn = () => {};
export function onSignedOut(handler: () => void) {
	goToSignIn = handler;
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
		mutationCache: new MutationCache({
			onError: (error) => {
				if (isSignedOut(error)) goToSignIn();
			},
		}),
		queryCache: new QueryCache({
			onError: (error, query) => {
				if (isSignedOut(error)) {
					goToSignIn();
					return;
				}
				// A first load that fails shows its error where the data would
				// be (QueryState). Only a background refetch that fails, while
				// older data stays on screen, needs a toast. One toast per
				// query, so a failing refetch interval doesn't stack them.
				if (query.state.data === undefined) return;
				toast.error(
					i18n.t("query.refreshFailedToast", { reason: describeError(error) }),
					{
						id: query.queryHash,
						action: {
							label: i18n.t("query.retry"),
							onClick: () => {
								query.invalidate();
							},
						},
					},
				);
			},
		}),
	});
}
