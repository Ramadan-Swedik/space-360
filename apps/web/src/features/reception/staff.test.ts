import { expect, test } from "bun:test";

import { isStaff } from "./staff";

test("reception and admin are staff; anyone else, or no role, isn't", () => {
	expect(isStaff("reception")).toBe(true);
	expect(isStaff("admin")).toBe(true);
	for (const role of ["subscriber", "owner", "", undefined, null]) {
		expect(isStaff(role)).toBe(false);
	}
});
