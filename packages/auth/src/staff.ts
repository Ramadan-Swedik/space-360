import type { Database } from "@space-360/db";
import { account, session, user } from "@space-360/db/schema/auth";
import { and, eq } from "drizzle-orm";

import type { Auth } from "./index";
import { type Role, STAFF_ROLES } from "./roles";

export type StaffInput = {
	email: string;
	name: string;
	role: Role;
	// Needed for a new account, and to make an existing one staff.
	password?: string;
};

// Makes someone staff, or a subscriber again. Run by the venue's own
// people on the server (apps/server: bun run staff:set), never reachable
// from the web: no one can sign up as staff. A new account is made through
// Better Auth, so its password is hashed like everyone's.
//
// An existing account made staff gets a new password and loses every
// login. Sign-up checks no email, so anyone could have signed up with
// desk@… first: without this, they would keep their password and their
// login, and become reception the day the address is made staff.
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
		await db.update(user).set({ role }).where(eq(user.email, address));
		return "created";
	}

	const makingStaff = (STAFF_ROLES as readonly Role[]).includes(role);
	if (makingStaff && !password) {
		throw new Error(
			`${address} already has an account, and anyone may have made it: give it a new password to make it staff`,
		);
	}
	const context = await auth.$context;
	const { minPasswordLength } = context.password.config;
	if (password && password.length < minPasswordLength) {
		throw new Error(
			`The password needs at least ${minPasswordLength} characters`,
		);
	}
	const hash = password ? await context.password.hash(password) : undefined;

	await db.transaction(async (tx) => {
		await tx.update(user).set({ role }).where(eq(user.id, existing.id));
		if (hash) {
			const changed = await tx
				.update(account)
				.set({ password: hash })
				.where(
					and(
						eq(account.userId, existing.id),
						eq(account.providerId, "credential"),
					),
				)
				.returning({ id: account.id });
			if (changed.length === 0)
				throw new Error(`${address} has no password login`);
		}
		// Every login ends: whoever had one signs in again with the new role,
		// and with the new password if there is one.
		await tx.delete(session).where(eq(session.userId, existing.id));
	});
	return "updated";
}
