// Makes someone staff, or a subscriber again:
//
//   bun run staff:set -- --email desk@example.ly --name "Huda" --role reception
//
// The password is typed on the terminal, unseen, so it never sits in a file,
// an argument, the shell's history or the screen. A new account needs one,
// and so does an existing account made staff: anyone could have signed up
// with the address first, so it gets a password only the venue knows, and
// every login on it ends. Roles: subscriber, reception, admin.
import { parseArgs } from "node:util";
import { isRole } from "@space-360/auth";
import { setStaff } from "@space-360/auth/staff";
import { auth, db } from "../services";
import { readSecret } from "./read-secret";

const { values } = parseArgs({
	options: {
		email: { type: "string" },
		name: { type: "string" },
		role: { type: "string" },
	},
});
const { email, name = "", role } = values;
if (!email || !isRole(role)) {
	console.error(
		'Usage: bun run staff:set -- --email <email> --name "<name>" --role subscriber|reception|admin',
	);
	process.exit(1);
}

const password =
	(await readSecret(
		"Password (for a new account or a new staff member; Enter to keep it):",
	)) || undefined;
const result = await setStaff(auth, db, {
	email,
	name: name || email,
	role,
	password,
});
console.log(`${email}: ${result}, role ${role}.`);
await db.$client.end();
