import { publicProcedure } from "../index";

export const spacesRouter = {
	// The venue's spaces change only when the admin edits them, so clients can
	// cache this for a long time. Public: it's what the floor map shows.
	list: publicProcedure
		.route({
			method: "GET",
			path: "/spaces",
			summary: "List the venue's spaces",
			description:
				"Every space with its floor and layouts, ordered by floor and code. Out-of-service spaces are included so the map can grey them out. Each space has its place on the plan (mapX, mapY, mapW, mapH, in tenths of a metre) and its floor has the plan file (mapSvgKey, a path under the web app); both are null where the floor isn't drawn yet.",
			tags: ["Spaces"],
		})
		.handler(async ({ context }) => {
			const rows = await context.db.query.spaces.findMany({
				columns: {
					id: true,
					code: true,
					kind: true,
					name: true,
					capacity: true,
					status: true,
					// Where the space sits on its floor's plan, in the plan's units;
					// null on a floor that isn't drawn yet.
					mapX: true,
					mapY: true,
					mapW: true,
					mapH: true,
				},
				with: {
					floor: { columns: { name: true, level: true, mapSvgKey: true } },
					layouts: {
						columns: { id: true, name: true, capacity: true },
						orderBy: { capacity: "desc" },
					},
				},
				orderBy: { code: "asc" },
			});
			// Drizzle can't order by a related table's column, so floors are
			// ordered here; the sort is stable, so codes stay in order.
			return rows.sort((a, b) => a.floor.level - b.floor.level);
		}),
};
