import { OpenAPIHandler } from "@orpc/openapi/fetch";
import type { Session } from "@space-360/auth";
import type { TestDb } from "@space-360/db/test/helpers";

import { appRouter } from "../routers/index";

// The same REST handler the server mounts at /api, so tests see the real
// status codes a client sees.
const handler = new OpenAPIHandler(appRouter);

// Only the user matters to the API; the rest of Better Auth's session
// object isn't read.
export const sessionOf = (id: string) =>
	({ user: { id } }) as unknown as Session;

// Sends one request through the /api handler, e.g.
// callApi(db, "GET", "/api/bookings?date=2026-12-08", { session }).
export async function callApi(
	db: TestDb,
	method: "GET" | "POST",
	path: string,
	{ body, session = null }: { body?: unknown; session?: Session | null } = {},
) {
	const result = await handler.handle(
		new Request(`http://localhost${path}`, {
			method,
			headers: body === undefined ? {} : { "content-type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		}),
		{ prefix: "/api", context: { db, session } },
	);
	if (!result.matched) throw new Error(`${method} ${path} didn't match`);
	return {
		status: result.response.status,
		// biome-ignore lint/suspicious/noExplicitAny: tests read whatever came back
		body: (await result.response.json()) as any,
	};
}

// Libya is UTC+2 all year.
export const libyaTime = (date: string, time: string) =>
	`${date}T${time}:00+02:00`;
