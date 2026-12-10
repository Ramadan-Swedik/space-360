// Makes someone staff, or a subscriber again:
//
//   bun run staff:set -- --email desk@example.ly --name "Huda" --role reception
//
// A new account asks for its password on the terminal, so it never sits in
// a file, an argument or the shell's history. Roles: subscriber, reception,
// admin.
import { parseArgs } from "node:util";
import { isRole } from "@space-360/auth";
import { setStaff } from "@space-360/auth/staff";

import { auth, db } from "../services";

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
	prompt(
		"Password for a new account (Enter to keep the current one):",
	)?.trim() || undefined;
const result = await setStaff(auth, db, {
	email,
	name: name || email,
	role,
	password,
});
console.log(`${email}: ${result}, role ${role}.`);
await db.$client.end();
