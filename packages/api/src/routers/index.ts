import type { RouterClient } from "@orpc/server";

import { protectedProcedure } from "../index";
import { bookingsRouter } from "./bookings";
import { health } from "./health";

export const appRouter = {
	bookings: bookingsRouter,
	health,
	privateData: protectedProcedure.handler(({ context }) => {
		return {
			message: "This is private",
			user: context.session?.user,
		};
	}),
};
export type AppRouter = typeof appRouter;
export type AppRouterClient = RouterClient<typeof appRouter>;
