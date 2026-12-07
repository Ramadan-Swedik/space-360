import { join } from "node:path";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

import { relations } from "../relations";

// The test database is always the app database's name plus "_test".
export function testDatabaseUrl(): string {
	const raw = process.env.DATABASE_URL;
	if (!raw) throw new Error("DATABASE_URL is not set (apps/server/.env)");
	const url = new URL(raw);
	url.pathname = `${url.pathname}_test`;
	return url.toString();
}

// Wipes the test database and applies every migration from scratch, the same
// way a new server would. Refuses to touch a database not named *_test.
export async function freshTestDb() {
	const db = drizzle(testDatabaseUrl(), { relations });
	const result = await db.execute<{ name: string }>(
		sql`SELECT current_database() AS name`,
	);
	const name = result.rows[0]?.name ?? "";
	if (!name.endsWith("_test")) {
		await db.$client.end();
		throw new Error(`Refusing to wipe "${name}": not a _test database`);
	}
	await db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`);
	await db.execute(sql`DROP SCHEMA public CASCADE`);
	await db.execute(sql`CREATE SCHEMA public`);
	await migrate(db, {
		migrationsFolder: join(import.meta.dir, "..", "migrations"),
	});
	return db;
}

export type TestDb = Awaited<ReturnType<typeof freshTestDb>>;

// The PostgreSQL error code behind a failed query (Drizzle wraps it in
// .cause), or undefined if the query worked. 23514 = a CHECK failed,
// 23505 = a unique value repeated, 23P01 = an EXCLUDE rule (overlap).
export async function errorCodeOf(
	query: PromiseLike<unknown>,
): Promise<string | undefined> {
	try {
		await query;
		return undefined;
	} catch (error) {
		let current: unknown = error;
		while (current && typeof current === "object") {
			if ("code" in current && typeof current.code === "string") {
				return current.code;
			}
			current = "cause" in current ? current.cause : undefined;
		}
		return "not a database error";
	}
}
