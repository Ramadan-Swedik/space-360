import { afterAll, beforeAll, expect, test } from "bun:test";
import { OpenAPIHandler } from "@orpc/openapi/fetch";
import type { Database } from "@space-360/db";
import { freshTestDb, type TestDb } from "@space-360/db/test/helpers";

import { DATABASE_TIMEOUT_MS } from "../routers/health";
import { appRouter } from "../routers/index";

const handler = new OpenAPIHandler(appRouter);

let db: TestDb;

async function getHealth(database: Database) {
	const result = await handler.handle(
		new Request("http://localhost/api/health"),
		{ prefix: "/api", context: { db: database, session: null } },
	);
	if (!result.matched) throw new Error("GET /api/health didn't match");
	return {
		status: result.response.status,
		body: (await result.response.json()) as Record<string, unknown>,
	};
}

// A database stand-in for the failure cases; health only calls $client.query.
const databaseWhose = (query: () => Promise<unknown>) =>
	({ $client: { query } }) as unknown as Database;

beforeAll(async () => {
	db = await freshTestDb();
});

afterAll(async () => {
	await db.$client.end();
});

test("200 when the database answers, without signing in", async () => {
	const { status, body } = await getHealth(db);
	expect(status).toBe(200);
	expect(body).toEqual({ status: "ok", database: "ok" });
});

test("503 when the database refuses the connection", async () => {
	const refused = databaseWhose(() =>
		Promise.reject(new Error("connect ECONNREFUSED 127.0.0.1:5432")),
	);
	const { status, body } = await getHealth(refused);
	expect(status).toBe(503);
	expect(body.message).toBe("The database can't be reached");
	// The reason is logged, not sent.
	expect(JSON.stringify(body)).not.toContain("ECONNREFUSED");
});

test("503 within the time limit when the database never answers", async () => {
	const silent = databaseWhose(() => new Promise(() => {}));
	const started = performance.now();
	const { status } = await getHealth(silent);
	const tookMs = performance.now() - started;

	expect(status).toBe(503);
	expect(tookMs).toBeGreaterThanOrEqual(DATABASE_TIMEOUT_MS - 50);
	expect(tookMs).toBeLessThan(DATABASE_TIMEOUT_MS + 1000);
});
