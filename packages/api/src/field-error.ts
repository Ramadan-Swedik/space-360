import { ORPCError } from "@orpc/server";

import type { ApiMessage } from "./messages";

type Params = Record<string, string | number>;

export type FieldIssue = {
	message: ApiMessage;
	path: (string | number)[];
	params?: Params;
};

type Code =
	| "BAD_REQUEST"
	| "UNAUTHORIZED"
	| "FORBIDDEN"
	| "NOT_FOUND"
	| "CONFLICT"
	| "SERVICE_UNAVAILABLE";

// A refusal: its message is a key from messages.ts, and params holds what
// goes in it ({ count: 14 }). The app words it in the person's language.
export function refusal(code: Code, message: ApiMessage, params?: Params) {
	return new ORPCError(code, {
		message,
		data: params ? { params } : undefined,
	});
}

// A refusal about one field, in the same shape as oRPC's input validation
// errors (data.issues: [{ message, path }]), so a form shows both kinds on
// the field they're about. path follows the procedure's input, e.g.
// ["when", "startsAt"] or ["attendees", 3, "phone"].
export function fieldError(
	code: Exclude<Code, "SERVICE_UNAVAILABLE">,
	path: FieldIssue["path"],
	message: ApiMessage,
	params?: Params,
) {
	return new ORPCError(code, {
		message,
		data: {
			params,
			issues: [{ message, path, params }] satisfies FieldIssue[],
		},
	});
}
