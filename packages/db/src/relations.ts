import { defineRelations, defineRelationsPart } from "drizzle-orm";

import * as schema from "./schema";

// Each table's relations live in one part; a later part with the same table
// name would replace the earlier one when spread.
const venueRelations = defineRelationsPart(
	{
		floors: schema.floors,
		spaces: schema.spaces,
		spaceLayouts: schema.spaceLayouts,
	},
	(r) => ({
		floors: {
			spaces: r.many.spaces({ from: r.floors.id, to: r.spaces.floorId }),
		},
		spaces: {
			floor: r.one.floors({ from: r.spaces.floorId, to: r.floors.id }),
			layouts: r.many.spaceLayouts({
				from: r.spaces.id,
				to: r.spaceLayouts.spaceId,
			}),
		},
		spaceLayouts: {
			space: r.one.spaces({ from: r.spaceLayouts.spaceId, to: r.spaces.id }),
		},
	}),
);

export const relations = {
	...defineRelations(schema),
	...schema.authRelations,
	...venueRelations,
};
