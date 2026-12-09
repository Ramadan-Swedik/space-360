import type { Database } from "@space-360/db";
import { user } from "@space-360/db/schema/auth";
import { eq } from "drizzle-orm";

import type { Auth } from "./index";
import type { Role } from "./roles";

export type StaffInput = {
	email: string;
	name: string;
	role: Role;
	// Only for a new account; an existing one keeps its password.
	password?: string;
};

// Makes someone staff, or a subscriber again. Run by the venue's own
// people on the server (apps/server: bun run staff:set), never reachable
// from the web: no one can sign up as staff. A new account is made through
// Better Auth, so its password is hashed like everyone's.
export async function setStaff(
	auth: Auth,
	db: Database,
	{ email, name, role, password }: StaffInput,
): Promise<"created" | "updated"> {
	const address = email.trim().toLowerCase();
	const [existing] = await db
		.select({ id: user.id })
		.from(user)
		.where(eq(user.email, address));
	if (!existing) {
		if (!password) throw new Error(`${address} is new: give it a password`);
		await auth.api.signUpEmail({ body: { email: address, name, password } });
	}
	await db.update(user).set({ role }).where(eq(user.email, address));
	return existing ? "updated" : "created";
}
