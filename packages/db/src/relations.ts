import { defineRelations, defineRelationsPart } from "drizzle-orm";

import * as schema from "./schema";

// Each table's relations live in one part; a later part with the same table
// name would replace the earlier one when spread.
// optional: false where the foreign key is NOT NULL, so the related row is
// typed as always there.
const venueRelations = defineRelationsPart(
	{
		floors: schema.floors,
		spaces: schema.spaces,
		spaceLayouts: schema.spaceLayouts,
		bookings: schema.bookings,
		bookingAttendees: schema.bookingAttendees,
		plans: schema.plans,
		applications: schema.applications,
		user: schema.user,
	},
	(r) => ({
		floors: {
			spaces: r.many.spaces({ from: r.floors.id, to: r.spaces.floorId }),
		},
		spaces: {
			floor: r.one.floors({
				from: r.spaces.floorId,
				to: r.floors.id,
				optional: false,
			}),
			layouts: r.many.spaceLayouts({
				from: r.spaces.id,
				to: r.spaceLayouts.spaceId,
			}),
			bookings: r.many.bookings({ from: r.spaces.id, to: r.bookings.spaceId }),
		},
		spaceLayouts: {
			space: r.one.spaces({
				from: r.spaceLayouts.spaceId,
				to: r.spaces.id,
				optional: false,
			}),
		},
		bookings: {
			space: r.one.spaces({
				from: r.bookings.spaceId,
				to: r.spaces.id,
				optional: false,
			}),
			layout: r.one.spaceLayouts({
				from: r.bookings.layoutId,
				to: r.spaceLayouts.id,
			}),
			attendees: r.many.bookingAttendees({
				from: r.bookings.id,
				to: r.bookingAttendees.bookingId,
			}),
		},
		plans: {
			applications: r.many.applications({
				from: r.plans.id,
				to: r.applications.planId,
			}),
		},
		applications: {
			plan: r.one.plans({
				from: r.applications.planId,
				to: r.plans.id,
				optional: false,
			}),
			applicant: r.one.user({
				from: r.applications.userId,
				to: r.user.id,
				optional: false,
			}),
		},
		bookingAttendees: {
			booking: r.one.bookings({
				from: r.bookingAttendees.bookingId,
				to: r.bookings.id,
				optional: false,
			}),
		},
	}),
);

export const relations = {
	...defineRelations(schema),
	...schema.authRelations,
	...venueRelations,
};
