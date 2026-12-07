import { expect, test } from "bun:test";

import { formatLibyaTime } from "@/lib/libya-time";

import { viewOf } from "./query-state";

type Fields<T> = {
	data?: T;
	error?: Error | null;
	isFetching?: boolean;
	isPlaceholderData?: boolean;
};
const query = <T>(fields: Fields<T>) => ({
	data: fields.data,
	error: fields.error ?? null,
	isFetching: fields.isFetching ?? false,
	isPlaceholderData: fields.isPlaceholderData ?? false,
});
const failed = new Error("The database can't be reached");
const isEmpty = (list: string[]) => list.length === 0;

test("nothing to show yet: loading, or the error when the first load failed", () => {
	expect(viewOf(query({ isFetching: true }))).toEqual({ kind: "loading" });
	expect(viewOf(query({ error: failed }))).toEqual({
		kind: "error",
		error: failed,
	});
});

test("data on screen says how current it is", () => {
	const data = ["S-01"];
	const freshness = (fields: Fields<string[]>) => {
		const view = viewOf(query({ data, ...fields }), isEmpty);
		return view.kind === "data" ? view.freshness : view.kind;
	};

	expect(freshness({})).toBe("settled");
	expect(freshness({ isFetching: true })).toBe("refreshing");
	expect(freshness({ error: failed })).toBe("refresh-failed");
	// Retrying after a failed refresh shows as refreshing again.
	expect(freshness({ error: failed, isFetching: true })).toBe("refreshing");
	// Another key's data shown while this one loads.
	expect(freshness({ isPlaceholderData: true, isFetching: true })).toBe(
		"placeholder",
	);
});

test("an empty list is its own state, and still says how current it is", () => {
	expect(viewOf(query({ data: [] as string[] }), isEmpty)).toEqual({
		kind: "empty",
		data: [],
		freshness: "settled",
	});
});

test("times are shown on the venue's clock, whatever the device's zone", () => {
	expect(formatLibyaTime(new Date("2026-12-08T07:30:00Z"))).toBe("09:30");
	expect(formatLibyaTime(new Date("2026-12-08T21:59:00Z"))).toBe("23:59");
});
