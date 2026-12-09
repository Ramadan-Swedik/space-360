import type { RouterClient } from "@orpc/server";

import { protectedProcedure } from "../index";
import { applicationsRouter } from "./applications";
import { bookingsRouter } from "./bookings";
import { eventsRouter } from "./events";
import { health } from "./health";
import { plansRouter } from "./plans";
import { spacesRouter } from "./spaces";

export const appRouter = {
	applications: applicationsRouter,
	bookings: bookingsRouter,
	events: eventsRouter,
	health,
	plans: plansRouter,
	spaces: spacesRouter,
	privateData: protectedProcedure.handler(({ context }) => {
		return {
			message: "This is private",
			user: context.session?.user,
		};
	}),
};
export type AppRouter = typeof appRouter;
export type AppRouterClient = RouterClient<typeof appRouter>;
