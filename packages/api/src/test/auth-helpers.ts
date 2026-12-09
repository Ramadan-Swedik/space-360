import { createAuth } from "@space-360/auth";
import type { Database } from "@space-360/db";
import type { TestDb } from "@space-360/db/test/helpers";

let instances = 0;

// A real Better Auth on the test database, answering requests the way the
// server mounts it at /api/auth. Its requests come from an address of its
// own: Better Auth counts tries per address (sign-up: 3 in 10 seconds), and
// the count outlives an instance.
export function realAuth(db: TestDb) {
	instances += 1;
	const address = `10.0.${instances}.1`;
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
		{ ip = address, cookie }: { ip?: string; cookie?: string } = {},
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
