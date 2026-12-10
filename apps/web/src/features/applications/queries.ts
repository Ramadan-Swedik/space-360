import type { InferRouterOutputs } from "@orpc/server";
import type { AppRouter } from "@space-360/api/routers/index";
import { keepPreviousData } from "@tanstack/react-query";

import { orpc } from "@/utils/orpc";

// The applications domain. Keys come from oRPC:
//
//   applicationKeys.mine()     the person's own
//   applicationKeys.lists()    every page of the staff list, any filter
//
// A decision refreshes the staff lists; an application refreshes mine.
export const applicationKeys = {
	mine: () => orpc.applications.mine.queryKey(),
	lists: () => orpc.applications.list.key(),
};

export type ApplicationStatus =
	| "pending"
	| "waitlisted"
	| "accepted"
	| "rejected";

export const applicationQueries = {
	// Prices change only when the admin edits them.
	plans: () => orpc.plans.list.queryOptions({ staleTime: 5 * 60_000 }),
	mine: () => orpc.applications.mine.queryOptions(),
	// Others apply and decide all the time: fresh for 15 s, refetched each
	// minute while open. A new page or filter keeps the old rows on screen
	// (dimmed) until the new ones come.
	list: (search: { status?: ApplicationStatus; page: number }) =>
		orpc.applications.list.queryOptions({
			input: search,
			staleTime: 15_000,
			refetchInterval: 60_000,
			placeholderData: keepPreviousData,
		}),
};

type Outputs = InferRouterOutputs<AppRouter>;
export type Plan = Outputs["plans"]["list"][number];
export type MyApplication = Outputs["applications"]["mine"][number];
export type StaffApplication = Outputs["applications"]["list"]["items"][number];
