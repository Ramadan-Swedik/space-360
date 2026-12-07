import type { Space } from "./queries";

// Spaces come from the API ordered by floor, then code; this keeps that
// order and groups them: [["1st floor", [H-01]], ["2nd floor", [S-01, …]]].
export function groupByFloor(spaces: Space[]): [string, Space[]][] {
	const floors = new Map<string, Space[]>();
	for (const space of spaces) {
		const floor = floors.get(space.floor.name);
		if (floor) floor.push(space);
		else floors.set(space.floor.name, [space]);
	}
	return [...floors];
}
