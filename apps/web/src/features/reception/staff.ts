import { STAFF_ROLES } from "@space-360/auth/roles";

// Whether to show staff pages. Only a hint for the screen: every staff
// route on the server checks the role itself (staffProcedure).
export const isStaff = (role: unknown) =>
	(STAFF_ROLES as readonly unknown[]).includes(role);
