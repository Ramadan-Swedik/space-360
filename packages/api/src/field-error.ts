import { ORPCError } from "@orpc/server";

export type FieldIssue = { message: string; path: (string | number)[] };

// A refusal about one field, in the same shape as oRPC's input validation
// errors (data.issues: [{ message, path }]), so a form shows both kinds on
// the field they're about. path follows the procedure's input, e.g.
// ["when", "startsAt"] or ["attendees", 3, "phone"].
export function fieldError(
	code: "BAD_REQUEST" | "CONFLICT" | "NOT_FOUND",
	path: FieldIssue["path"],
	message: string,
) {
	return new ORPCError(code, {
		message,
		data: { issues: [{ message, path }] satisfies FieldIssue[] },
	});
}
