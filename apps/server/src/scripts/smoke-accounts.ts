// The three accounts for a smoke test on a laptop: one per role, with
// passwords anyone on the team can type. Real staff are made later with
// staff:set, by the venue's own people.
export const SMOKE_ACCOUNTS = [
	{
		email: "member@360space.local",
		name: "Smoke member",
		role: "subscriber",
		password: "smoke-member",
	},
	{
		email: "reception@360space.local",
		name: "Smoke reception",
		role: "reception",
		password: "smoke-reception",
	},
	{
		email: "admin@360space.local",
		name: "Smoke admin",
		role: "admin",
		password: "smoke-admin",
	},
] as const;

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

// The passwords above are in the repo, so these accounts must never reach
// a real server: only outside production, and only on a local database.
export function smokeSeedRefusal(
	nodeEnv: string | undefined,
	databaseUrl: string,
): string | undefined {
	if (nodeEnv === "production") return "NODE_ENV is production";
	let host: string;
	try {
		host = new URL(databaseUrl).hostname;
	} catch {
		return "DATABASE_URL is not a URL";
	}
	if (!LOCAL_HOSTS.has(host))
		return `the database is on ${host}, not this computer`;
	return undefined;
}
