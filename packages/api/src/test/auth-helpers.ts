import { createAuth } from "@space-360/auth";
import type { Database } from "@space-360/db";
import type { TestDb } from "@space-360/db/test/helpers";

// A real Better Auth on the test database, answering requests the way the
// server mounts it at /api/auth.
export function realAuth(db: TestDb) {
	const auth = createAuth(
		{
			BETTER_AUTH_URL: "http://localhost:3000",
			BETTER_AUTH_SECRET: "a test secret that is at least 32 characters",
			CORS_ORIGIN: "http://localhost:3001",
		},
		db as unknown as Database,
	);
	const post = (
		path: string,
		body: unknown,
		{ ip = "10.0.0.1", cookie }: { ip?: string; cookie?: string } = {},
	) =>
		auth.handler(
			new Request(`http://localhost:3000/api/auth${path}`, {
				method: "POST",
				headers: {
					"content-type": "application/json",
					origin: "http://localhost:3001",
					"x-forwarded-for": ip,
					...(cookie ? { cookie } : {}),
				},
				body: JSON.stringify(body),
			}),
		);
	return { auth, post };
}
