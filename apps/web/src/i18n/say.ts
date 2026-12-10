import { i18n } from ".";

type Params = Record<string, unknown>;

// A message as the person reads it, in the current language. Messages are
// keys: the app's own (i18n/en.ts) or the server's (packages/api's
// messages.ts), with their params ({ count: 14 }). Anything that isn't a
// key (a library's own text) is shown as it came.
export function say(message: string, params?: Params): string {
	return i18n.exists(message, params)
		? String(i18n.t(message as never, params as never))
		: message;
}

// A form error as the person reads it: a string, or an issue from a schema
// or the server ({ message, params }).
export function sayIssue(error: unknown): string | undefined {
	if (typeof error === "string") return error ? say(error) : undefined;
	if (error && typeof error === "object" && "message" in error) {
		const params =
			"params" in error && error.params && typeof error.params === "object"
				? (error.params as Params)
				: undefined;
		return say(String(error.message), params);
	}
	return undefined;
}
