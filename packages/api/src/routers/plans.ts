import { publicProcedure } from "../index";

export const plansRouter = {
	// What a person can apply for, cheapest first. Public: it's the price
	// list. Prices are strings ("500.00"), exact to the dirham.
	list: publicProcedure
		.route({
			method: "GET",
			path: "/plans",
			summary: "List the plans on sale",
			description:
				"The active plans, cheapest first, with what each includes. free_print_pages and device_limit are null when unlimited. Prices are LYD as strings.",
			tags: ["Plans"],
		})
		.handler(({ context }) =>
			context.db.query.plans.findMany({
				columns: {
					id: true,
					name: true,
					billingUnit: true,
					durationDays: true,
					priceLyd: true,
					freeMeetingMinutes: true,
					freePrintPages: true,
					printPagePriceLyd: true,
					deviceLimit: true,
					internetMbps: true,
					lockerIncluded: true,
				},
				where: { active: true },
				orderBy: { priceLyd: "asc" },
			}),
		),
};
