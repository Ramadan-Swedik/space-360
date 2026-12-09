import { expect, test } from "bun:test";

import { returnPath } from "./return-path";

test("a path on this site comes back as it is", () => {
	expect(returnPath("/reception/applications?status=pending&page=2")).toBe(
		"/reception/applications?status=pending&page=2",
	);
	expect(returnPath("/book")).toBe("/book");
});

test("another site, or nothing usable, is refused", () => {
	for (const value of [
		"https://evil.example/",
		"//evil.example/x",
		"/\\evil.example",
		"javascript:alert(1)",
		"book",
		"",
		undefined,
		42,
		"/login?redirect=/book",
	]) {
		expect(returnPath(value)).toBeUndefined();
	}
});
