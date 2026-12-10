// The smoke-test accounts, one per role (smoke-accounts.ts):
//
//   bun run seed:smoke
//
// Safe to re-run: an existing account gets its role and password back.
// Refuses production and any database not on this computer.
import { setStaff } from "@space-360/auth/staff";
import { ENV } from "../env.server";
import { auth, db } from "../services";
import { SMOKE_ACCOUNTS, smokeSeedRefusal } from "./smoke-accounts";

const refusal = smokeSeedRefusal(ENV.NODE_ENV, ENV.DATABASE_URL);
if (refusal) {
	console.error(`Not seeding the smoke accounts: ${refusal}.`);
	await db.$client.end();
	process.exit(1);
}

for (const account of SMOKE_ACCOUNTS) {
	const result = await setStaff(auth, db, account);
	console.log(
		`${account.email} (${account.role}): ${result}, password ${account.password}`,
	);
}
await db.$client.end();
