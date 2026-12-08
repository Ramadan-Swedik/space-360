import { expect, mock, test } from "bun:test";
import { ORPCError } from "@orpc/client";

// Module mocks last for the whole test run, so the rest of toast stays
// real for the other files.
const { toast } = await import("sonner");
const toastError = mock((_message: string, _options: { id: string }) => {});
mock.module("sonner", () => ({ toast: { ...toast, error: toastError } }));

const { createQueryClient, describeError, shouldRetry } = await import(
	"./query-client"
);

test("4xx answers are never retried; 5xx and network failures twice", () => {
	for (const code of ["BAD_REQUEST", "UNAUTHORIZED", "NOT_FOUND", "CONFLICT"]) {
		expect(shouldRetry(0, new ORPCError(code))).toBe(false);
	}
	const down = new ORPCError("SERVICE_UNAVAILABLE");
	const offline = new TypeError("Failed to fetch");
	for (const error of [down, offline]) {
		expect([0, 1, 2].map((count) => shouldRetry(count, error))).toEqual([
			true,
			true,
			false,
		]);
	}
});

test("a failed first load doesn't toast; a failed background refetch does, under one toast id per query", async () => {
	const queryClient = createQueryClient();
	const fail = () => Promise.reject(new ORPCError("NOT_FOUND"));

	await queryClient
		.fetchQuery({ queryKey: ["first-load"], queryFn: fail })
		.catch(() => {});
	expect(toastError).not.toHaveBeenCalled();

	queryClient.setQueryData(["on-screen"], ["older data"]);
	for (let i = 0; i < 2; i++) {
		await queryClient
			.fetchQuery({ queryKey: ["on-screen"], queryFn: fail, staleTime: 0 })
			.catch(() => {});
	}
	expect(toastError).toHaveBeenCalledTimes(2);
	const ids = toastError.mock.calls.map(([, options]) => options.id);
	expect(new Set(ids).size).toBe(1);
	expect(queryClient.getQueryData(["on-screen"])).toEqual(["older data"]);
});

test("people see the server's message, or plain words for a network failure", () => {
	expect(
		describeError(
			new ORPCError("CONFLICT", {
				message: "This space is already booked for that time",
			}),
		),
	).toBe("This space is already booked for that time");
	expect(describeError(new TypeError("Failed to fetch"))).toBe(
		"Can't reach the server. Check the connection and try again.",
	);
});
