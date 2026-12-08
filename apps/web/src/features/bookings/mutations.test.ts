import { expect, mock, test } from "bun:test";
import { ORPCError } from "@orpc/client";
import {
	MutationObserver,
	QueryClient,
	QueryObserver,
} from "@tanstack/react-query";

// The real oRPC keys, without the env the browser build gets from varlock.
mock.module("@/env", () => ({
	ENV: { VITE_SERVER_URL: "http://localhost:3000" },
}));
const { cancelBookingOptions, createBookingOptions } = await import(
	"./mutations"
);
const { bookingKeys } = await import("./queries");
type DayBooking = import("./queries").DayBooking;
type MyBooking = import("./queries").MyBooking;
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

// Cancelling. "overnight" (23:00–01:00) sits on the 8th's and 9th's boards,
// "morning" (09:00–10:00) on the 8th's only, "other" is someone else's.
const morning = {
	startsAt: at("2026-12-08", "09:00"),
	endsAt: at("2026-12-08", "10:00"),
};
const mineRow = (id: string, slot: typeof overnight) =>
	({ id, status: "held", ...slot }) as MyBooking;
const boardRow = (id: string, slot: typeof overnight) =>
	({ id, status: "held", mine: id !== "other", ...slot }) as DayBooking;

function cacheWithMyBookings() {
	const queryClient = cacheWithBoards();
	queryClient.setQueryData(bookingKeys.mine(), [
		mineRow("morning", morning),
		mineRow("overnight", overnight),
	]);
	queryClient.setQueryData(bookingKeys.day("2026-12-08"), [
		boardRow("morning", morning),
		boardRow("other", { ...morning, startsAt: at("2026-12-08", "12:00") }),
		boardRow("overnight", overnight),
	]);
	queryClient.setQueryData(bookingKeys.day("2026-12-09"), [
		boardRow("overnight", overnight),
	]);
	return queryClient;
}

const statuses = (queryClient: QueryClient) =>
	queryClient.getQueryData(bookingKeys.mine())?.map((b) => b.status);
const board = (queryClient: QueryClient, date: string) =>
	queryClient.getQueryData(bookingKeys.day(date))?.map((b) => b.id);

// Starts a cancel and waits until its request is on its way. The answer is
// given later with answer.resolve / answer.reject.
async function startCancel(queryClient: QueryClient, id: string) {
	const sent = Promise.withResolvers<void>();
	const answer = Promise.withResolvers<unknown>();
	const observer = new MutationObserver(queryClient, {
		...cancelBookingOptions(queryClient),
		mutationFn: () => {
			sent.resolve();
			return answer.promise as never;
		},
	});
	const settled = observer.mutate({ id }).catch(() => {});
	await sent.promise;
	return { answer, settled };
}

test("a cancel shows at once: my row says cancelled and the slot leaves its days' boards", async () => {
	const queryClient = cacheWithMyBookings();

	const cancel = await startCancel(queryClient, "overnight");

	expect(statuses(queryClient)).toEqual(["held", "cancelled"]);
	expect(board(queryClient, "2026-12-08")).toEqual(["morning", "other"]);
	expect(board(queryClient, "2026-12-09")).toEqual([]);
	expect(board(queryClient, "2026-12-10")).toEqual([]);

	cancel.answer.resolve({ id: "overnight", status: "cancelled" });
	await cancel.settled;
	expect(invalidated(queryClient)).toEqual(["8 Dec", "9 Dec", "mine"]);
});

test("a refused cancel puts back its own booking, and keeps another cancel still on its way", async () => {
	const queryClient = cacheWithMyBookings();

	const first = await startCancel(queryClient, "morning");
	const second = await startCancel(queryClient, "overnight");
	first.answer.reject(new ORPCError("CONFLICT", { status: 409 }));
	await first.settled;

	expect(statuses(queryClient)).toEqual(["held", "cancelled"]);
	// Back in its place by start time, and the other cancel still applies.
	expect(board(queryClient, "2026-12-08")).toEqual(["morning", "other"]);
	expect(board(queryClient, "2026-12-09")).toEqual([]);

	second.answer.resolve({ id: "overnight", status: "cancelled" });
	await second.settled;
});

test("overlapping cancels refetch once, after the last answer", async () => {
	const queryClient = cacheWithMyBookings();
	// My list on screen: an active query that counts its fetches.
	let fetches = 0;
	const onScreen = new QueryObserver(queryClient, {
		queryKey: bookingKeys.mine(),
		queryFn: async () => {
			fetches++;
			return queryClient.getQueryData(bookingKeys.mine()) ?? [];
		},
		staleTime: Number.POSITIVE_INFINITY,
	});
	const stop = onScreen.subscribe(() => {});

	const first = await startCancel(queryClient, "morning");
	const second = await startCancel(queryClient, "overnight");
	first.answer.resolve({ id: "morning", status: "cancelled" });
	await first.settled;
	// A refetch now would bring back "overnight" as held.
	expect(fetches).toBe(0);

	second.answer.resolve({ id: "overnight", status: "cancelled" });
	await second.settled;
	expect(fetches).toBe(1);
	stop();
});
