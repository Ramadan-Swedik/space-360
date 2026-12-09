import { ORPCError } from "@orpc/client";
import {
	type QueryClient,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";

import { orpc } from "@/utils/orpc";

import { applicationKeys } from "./queries";

export function applyOptions(queryClient: QueryClient) {
	return orpc.applications.apply.mutationOptions({
		// 409 too: the waiting one may be from another tab; show it.
		onSettled: () =>
			queryClient.invalidateQueries({ queryKey: applicationKeys.mine() }),
	});
}

export function useApply() {
	return useMutation(applyOptions(useQueryClient()));
}

// Staff answer one application. Not optimistic: another receptionist may
// have answered first, and a 409 says so. Either way every page of the
// list is refreshed, so the row shows the answer that stands.
export function decideOptions(queryClient: QueryClient) {
	return orpc.applications.decide.mutationOptions({
		onSettled: (_data, error) => {
			if (error instanceof ORPCError && error.status === 401) return;
			return queryClient.invalidateQueries({
				queryKey: applicationKeys.lists(),
			});
		},
	});
}

export function useDecide() {
	return useMutation(decideOptions(useQueryClient()));
}
