import { describe, expect, test } from "bun:test";
import { smokeSeedRefusal } from "./smoke-accounts";

const local = "postgresql://space360:pw@localhost:5432/space360";

describe("smokeSeedRefusal", () => {
	test("runs on a local database outside production", () => {
		expect(smokeSeedRefusal("development", local)).toBeUndefined();
		expect(
			smokeSeedRefusal("test", "postgresql://u:p@127.0.0.1/space360"),
		).toBeUndefined();
	});

	test("refuses production, even on a local database", () => {
		expect(smokeSeedRefusal("production", local)).toBe(
			"NODE_ENV is production",
		);
	});

	test("refuses a database on another machine", () => {
		expect(
			smokeSeedRefusal("development", "postgresql://u:p@db.example.ly/x"),
		).toBe("the database is on db.example.ly, not this computer");
	});

	test("refuses a value that isn't a URL", () => {
		expect(smokeSeedRefusal("development", "not a url")).toBe(
			"DATABASE_URL is not a URL",
		);
	});
});
