import { os } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";

type Handlers = Record<string, Record<string, (input: never) => unknown>>;

// The API, faked for component tests: the app's real oRPC client and wire
// format, answered by the test's own handlers. Install `fetch` as
// globalThis.fetch. Every request is kept in `calls`.
export function fakeServer(handlers: Handlers) {
	const calls: { path: string; input: unknown }[] = [];
	const router = Object.fromEntries(
		Object.entries(handlers).map(([routerName, procedures]) => [
			routerName,
			Object.fromEntries(
				Object.entries(procedures).map(([name, answer]) => [
					name,
					os.handler(({ input }) => {
						calls.push({ path: `${routerName}.${name}`, input });
						return answer(input as never);
					}),
				]),
			),
		]),
	);
	const handler = new RPCHandler(router);

	return {
		calls,
		inputsTo: (path: string) =>
			calls.filter((call) => call.path === path).map((call) => call.input),
		fetch: (async (url: RequestInfo | URL, init?: RequestInit) => {
			const { matched, response } = await handler.handle(
				new Request(url, init),
				{
					prefix: "/rpc",
				},
			);
			return matched ? response : new Response(null, { status: 404 });
		}) as typeof fetch,
	};
}
