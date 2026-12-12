import { bookingInTheWay } from "@/features/bookings/availability";
import type { DayBooking } from "@/features/bookings/queries";
import { libyaDateTime } from "@/lib/libya-time";

import type { Space } from "./queries";

// What a place on the floor map shows. With hours chosen: free, taken or
// yours for those hours. Without them: free all day, partly taken, or
// yours (you hold some of it). Out of service wins over everything.
export type PlaceState = "free" | "partly" | "taken" | "yours" | "closed";

export type Slot = { startsAt: Date; endsAt: Date };

// The form's hours as a slot on the day, or none while they're missing or
// backwards (the map then shows the whole day).
export function slotOf(
	date: string,
	from: string,
	to: string,
): Slot | undefined {
	if (!from || !to || to <= from) return undefined;
	return {
		startsAt: libyaDateTime(date, from),
		endsAt: libyaDateTime(date, to),
	};
}

export function placeState(
	space: Space,
	day: DayBooking[],
	slot: Slot | undefined,
): PlaceState {
	if (space.status === "out_of_service") return "closed";
	if (slot) {
		const inTheWay = bookingInTheWay(day, space.id, slot);
		if (!inTheWay) return "free";
		return inTheWay.mine ? "yours" : "taken";
	}
	const held = day.filter((booking) => booking.spaceId === space.id);
	if (held.length === 0) return "free";
	return held.some((booking) => booking.mine) ? "yours" : "partly";
}

// A floor's plan and the places drawn on it. Floors without a plan, and
// places without a position, are left out: the Space list covers them.
export type DrawnFloor = {
	level: number;
	name: string;
	plan: string;
	places: (Space & {
		mapX: number;
		mapY: number;
		mapW: number;
		mapH: number;
	})[];
};

export function drawnFloors(spaces: Space[]): DrawnFloor[] {
	const floors = new Map<number, DrawnFloor>();
	for (const space of spaces) {
		const { mapX, mapY, mapW, mapH } = space;
		const plan = space.floor.mapSvgKey;
		if (
			!plan ||
			mapX === null ||
			mapY === null ||
			mapW === null ||
			mapH === null
		)
			continue;
		const floor = floors.get(space.floor.level) ?? {
			level: space.floor.level,
			name: space.floor.name,
			plan,
			places: [],
		};
		floor.places.push({ ...space, mapX, mapY, mapW, mapH });
		floors.set(floor.level, floor);
	}
	return [...floors.values()].sort((a, b) => a.level - b.level);
}

// The names of floors with places but no plan, for "not on the map yet".
export function undrawnFloors(spaces: Space[]): string[] {
	const drawn = new Set(drawnFloors(spaces).map((floor) => floor.level));
	return [
		...new Set(
			spaces
				.filter((space) => !drawn.has(space.floor.level))
				.map((space) => space.floor.name),
		),
	];
}
