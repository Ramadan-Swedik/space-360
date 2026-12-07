import { ORPCError } from "@orpc/server";

import { publicProcedure } from "../index";

// An uptime monitor must get an answer quickly. Without a limit, a database
// that accepts the connection but never replies would hang the check.
export const DATABASE_TIMEOUT_MS = 2000;

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(
			() => reject(new Error(`no answer within ${ms} ms`)),
			ms,
		);
	});
	return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

export const health = publicProcedure
	.route({
		method: "GET",
		path: "/health",
		summary: "Is the server up, and can it reach the database?",
		description:
			"200 when the database answers a query within 2 seconds, 503 when it doesn't. For uptime monitors; needs no sign-in.",
		tags: ["Health"],
	})
	.handler(async ({ context }) => {
		try {
			await withTimeout(
				context.db.$client.query("SELECT 1"),
				DATABASE_TIMEOUT_MS,
			);
		} catch (error) {
			// The reason stays in the server log; the public answer says only
			// that the database can't be reached.
			console.error("GET /api/health: database check failed", error);
			throw new ORPCError("SERVICE_UNAVAILABLE", {
				message: "The database can't be reached",
			});
		}
		return { status: "ok" as const, database: "ok" as const };
	});
