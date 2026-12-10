import { ORPCError } from "@orpc/client";
import type { AnyFieldMeta, AnyFormApi } from "@tanstack/react-form";

import { sayIssue } from "@/i18n/say";
import { errorMessage, type Message } from "@/lib/query-client";

// A field's errors come in three kinds, and the kit treats them differently:
//
//   the form's schema (sync, errorSourceMap "form")   what was typed is wrong
//   a field's own validator (async, "field")          the server's answer to a check
//   onServer (set by showServerErrors)                the server refused the submit
//
// Rules about typing wait until the person leaves the field or tries to
// submit, so nobody is told off mid-word. Answers from the server show as
// soon as they arrive. Field-level validators are therefore for async checks
// only; a sync rule goes in the form's schema.
export function visibleErrors(
	meta: Pick<AnyFieldMeta, "errorMap" | "errorSourceMap" | "isBlurred">,
	submitted: boolean,
): string[] {
	return messagesWhere(
		meta,
		(key) =>
			meta.isBlurred ||
			submitted ||
			key === "onServer" ||
			meta.errorSourceMap[key] === "field",
	);
}

// What the field's own async check answered, for its live status.
export function checkAnswers(
	meta: Pick<AnyFieldMeta, "errorMap" | "errorSourceMap">,
): string[] {
	return messagesWhere(
		meta,
		(key) => key !== "onServer" && meta.errorSourceMap[key] === "field",
	);
}

type ErrorKey = keyof AnyFieldMeta["errorMap"];

function messagesWhere(
	meta: Pick<AnyFieldMeta, "errorMap">,
	show: (key: ErrorKey) => boolean,
): string[] {
	const messages: string[] = [];
	for (const [key, error] of Object.entries(meta.errorMap)) {
		if (!show(key as ErrorKey)) continue;
		for (const one of Array.isArray(error) ? error : [error]) {
			const text = sayIssue(one);
			if (text && !messages.includes(text)) messages.push(text);
		}
	}
	return messages;
}

// The form's name for an API issue path: ["attendees", 3, "phone"] is
// "attendees[3].phone".
export function fieldNameOf(path: readonly PropertyKey[]): string {
	let name = "";
	for (const key of path) {
		if (typeof key === "number") name += `[${key}]`;
		else name += name ? `.${String(key)}` : String(key);
	}
	return name;
}

type Issue = {
	message: string;
	path: PropertyKey[];
	params?: Record<string, unknown>;
};

// The issues of a refused request: input validation and the API's
// fieldError() both send data.issues.
function issuesOf(error: unknown): Issue[] {
	if (!(error instanceof ORPCError)) return [];
	const issues = (error.data as { issues?: unknown } | undefined)?.issues;
	if (!Array.isArray(issues)) return [];
	return issues.filter(
		(issue): issue is Issue =>
			typeof issue?.message === "string" && Array.isArray(issue.path),
	);
}

function setServerError(
	form: AnyFormApi,
	name: string,
	message: Message | undefined,
) {
	form.setFieldMeta(name, (prev) => ({
		...prev,
		errorMap: { ...prev.errorMap, onServer: message },
		// "field", not the "form" that setErrorMap uses: the form's schema
		// clears "form" errors on every keystroke anywhere in the form, and a
		// name typed on another row says nothing about whether the hall is free.
		errorSourceMap: {
			...prev.errorSourceMap,
			onServer: message ? "field" : undefined,
		},
	}));
}

// Shows a refused submit on the fields it names. The API names its own
// paths; `rename` maps them to this form's fields (when.startsAt → when.from).
// What names no field on this form, or a failure with no issues (the network,
// a 500), goes on the form as a whole.
export function showServerErrors(
	form: AnyFormApi,
	error: unknown,
	rename: Record<string, string> = {},
) {
	let formMessage: Message | undefined;
	const onFields = new Map<string, Message>();
	for (const issue of issuesOf(error)) {
		const apiName = fieldNameOf(issue.path);
		const name = rename[apiName] ?? apiName;
		// Kept as the issue ({ message, params }), so it's worded when shown,
		// in whatever language is on screen then.
		const said = { message: issue.message, params: issue.params };
		if (name && form.getFieldMeta(name)) {
			if (!onFields.has(name)) onFields.set(name, said);
		} else {
			formMessage ??= said;
		}
	}
	if (onFields.size === 0) formMessage ??= errorMessage(error);

	for (const [name, message] of onFields) setServerError(form, name, message);
	if (formMessage) form.setErrorMap({ onServer: formMessage });
}

// A refusal about the form as a whole, from a server that isn't the API
// (Better Auth): shown in the error summary, worded when shown.
export function showFormError(form: AnyFormApi, message: Message) {
	form.setErrorMap({ onServer: message });
}

// Every submit asks the server again, so its earlier answers go first.
export function clearServerErrors(form: AnyFormApi) {
	for (const [name, meta] of Object.entries(form.state.fieldMeta)) {
		if ((meta as AnyFieldMeta | undefined)?.errorMap.onServer !== undefined) {
			setServerError(form, name, undefined);
		}
	}
	if (form.state.errorMap.onServer !== undefined) {
		form.setErrorMap({ onServer: undefined });
	}
}

// A server answer is about the values it was sent. It goes when they change:
// the field itself, a list or group holding it, or a field that listens to it
// (onChangeListenTo), as when.from listens to the hall for "the hall is
// booked".
export function clearServerErrorsAfterChange(form: AnyFormApi, name: string) {
	const stale = new Set([name]);
	for (const [index, char] of [...name].entries()) {
		if (char === "." || char === "[") stale.add(name.slice(0, index));
	}
	for (const [other, info] of Object.entries(form.fieldInfo)) {
		const listensTo = (info as { instance?: { options: AnyFieldOptions } })
			?.instance?.options.validators?.onChangeListenTo;
		if (listensTo?.includes(name)) stale.add(other);
	}
	for (const field of stale) {
		if (form.getFieldMeta(field)?.errorMap.onServer !== undefined) {
			setServerError(form, field, undefined);
		}
	}
}

type AnyFieldOptions = {
	validators?: { onChangeListenTo?: readonly string[] };
};

// A DOM id for a field, unique on the page: the error summary links to it.
export function fieldId(formId: string, name: string): string {
	return `${formId}-${name.replace(/[^\w-]/g, "-")}`;
}
