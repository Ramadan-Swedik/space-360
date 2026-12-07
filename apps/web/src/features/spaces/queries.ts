import type { InferRouterOutputs } from "@orpc/server";
import type { AppRouter } from "@space-360/api/routers/index";

import { orpc } from "@/utils/orpc";

// The spaces domain. Keys come from oRPC and follow the router:
// [["spaces", "list"], {type: "query"}]. Spaces change only when the admin
// edits one, so the list stays fresh for 5 minutes.
export const spaceQueries = {
	list: () => orpc.spaces.list.queryOptions({ staleTime: 5 * 60_000 }),
};

export type Space = InferRouterOutputs<AppRouter>["spaces"]["list"][number];
