import { expect, test } from "bun:test";

import { createQueryClient } from "./query-client";
import { signOutAndForget } from "./sign-out";

test("signing out leaves the page, then forgets what the session loaded", async () => {
	const queryClient = createQueryClient();
	queryClient.setQueryData(["applications", "mine"], [{ id: "a1" }]);
	queryClient.setQueryData(["applications", "list"], {
		items: [{ email: "x@example.test" }],
	});
	const steps: string[] = [];

	await signOutAndForget({
		queryClient,
		signOut: async ({ fetchOptions }) => {
			steps.push("signed out");
			await fetchOptions.onSuccess();
		},
		leave: async () => {
			steps.push(
				`left with ${queryClient.getQueryCache().getAll().length} queries`,
			);
		},
	});

	expect(steps).toEqual(["signed out", "left with 2 queries"]);
	expect(queryClient.getQueryCache().getAll()).toEqual([]);
});

test("a sign-out that fails keeps the person, and their data", async () => {
	const queryClient = createQueryClient();
	queryClient.setQueryData(["applications", "mine"], [{ id: "a1" }]);
	let left = false;

	await signOutAndForget({
		queryClient,
		signOut: async () => ({ error: { status: 500 } }),
		leave: async () => {
			left = true;
		},
	});

	expect(left).toBe(false);
	expect(queryClient.getQueryData(["applications", "mine"])).toEqual([
		{ id: "a1" },
	]);
});
