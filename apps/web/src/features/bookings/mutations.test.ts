import { expect, mock, test } from "bun:test";
import { ORPCError } from "@orpc/client";
import { MutationObserver, QueryClient } from "@tanstack/react-query";

// The real oRPC keys, without the env the browser build gets from varlock.
mock.module("@/env", () => ({
	ENV: { VITE_SERVER_URL: "http://localhost:3000" },
}));
const { createBookingOptions } = await import("./mutations");
const { bookingKeys } = await import("./queries");
const { spaceQueries } = await import("@/features/spaces/queries");

const at = (date: string, time: string) => new Date(`${date}T${time}:00+02:00`);
const overnight = {
	startsAt: at("2026-12-08", "23:00"),
	endsAt: at("2026-12-09", "01:00"),
};

// A cache with three days' boards, my list and the spaces, all fresh.
function cacheWithBoards() {
	const queryClient = new QueryClient();
	for (const date of ["2026-12-08", "2026-12-09", "2026-12-10"]) {
		queryClient.setQueryData(bookingKeys.day(date), []);
	}
	queryClient.setQueryData(bookingKeys.mine(), []);
	queryClient.setQueryData(spaceQueries.list().queryKey, []);
	return queryClient;
}

function invalidated(queryClient: QueryClient) {
	const keys = {
		"8 Dec": bookingKeys.day("2026-12-08"),
		"9 Dec": bookingKeys.day("2026-12-09"),
		"10 Dec": bookingKeys.day("2026-12-10"),
		mine: bookingKeys.mine(),
		spaces: spaceQueries.list().queryKey,
	};
	return Object.entries(keys)
		.filter(([, key]) => queryClient.getQueryState(key)?.isInvalidated)
		.map(([name]) => name);
}

async function book(queryClient: QueryClient, answer: () => Promise<unknown>) {
	const observer = new MutationObserver(queryClient, {
		...createBookingOptions(queryClient),
		mutationFn: answer as never,
	});
	await observer
		.mutate({ spaceId: "space-1", ...overnight } as never)
		.catch(() => {});
}

test("a new booking refreshes only the days it covers and my list", async () => {
	const queryClient = cacheWithBoards();

	await book(queryClient, async () => ({ id: "booking-1", ...overnight }));

	expect(invalidated(queryClient)).toEqual(["8 Dec", "9 Dec", "mine"]);
});

test("409: the board was out of date, so those days are refreshed", async () => {
	const queryClient = cacheWithBoards();

	await book(queryClient, () =>
		Promise.reject(new ORPCError("CONFLICT", { status: 409 })),
	);

	expect(invalidated(queryClient)).toEqual(["8 Dec", "9 Dec", "mine"]);
});

test("any other refusal changes nothing, so nothing is refetched", async () => {
	const queryClient = cacheWithBoards();

	await book(queryClient, () =>
		Promise.reject(new ORPCError("BAD_REQUEST", { status: 400 })),
	);

	expect(invalidated(queryClient)).toEqual([]);
});
