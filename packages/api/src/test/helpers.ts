import { OpenAPIHandler } from "@orpc/openapi/fetch";
import type { Role, Session } from "@space-360/auth";
import type { TestDb } from "@space-360/db/test/helpers";

import type { DraftBooking } from "../context";
import { appRouter } from "../routers/index";

// The same REST handler the server mounts at /api, so tests see the real
// status codes a client sees.
const handler = new OpenAPIHandler(appRouter);

// What the API reads of Better Auth's session: the user, their role and
// when they signed in. Staff routes want a login younger than 8 hours.
export const sessionOf = (
	id: string,
	{
		role = "subscriber",
		signedInAt = new Date(),
	}: { role?: Role; signedInAt?: Date } = {},
) =>
	({
		user: { id, role },
		session: { userId: id, createdAt: signedInAt },
	}) as unknown as Session;

// Sends one request through the /api handler, e.g.
// callApi(db, "GET", "/api/bookings?date=2026-12-08", { session }).
export async function callApi(
	db: TestDb,
	method: "GET" | "POST" | "PATCH",
	path: string,
	{
		body,
		session = null,
		draftBooking,
	}: {
		body?: unknown;
		session?: Session | null;
		draftBooking?: DraftBooking;
	} = {},
) {
	const result = await handler.handle(
		new Request(`http://localhost${path}`, {
			method,
			headers: body === undefined ? {} : { "content-type": "application/json" },
			body: body === undefined ? undefined : JSON.stringify(body),
		}),
		{ prefix: "/api", context: { db, session, draftBooking } },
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
