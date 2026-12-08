import { expect, test } from "bun:test";
import { ORPCError } from "@orpc/client";
import { type AnyFormApi, FieldApi, FormApi } from "@tanstack/react-form";
import z from "zod";

import { sayIssue } from "@/i18n/say";

import {
	clearServerErrors,
	clearServerErrorsAfterChange,
	fieldNameOf,
	showServerErrors,
	visibleErrors,
} from "./errors";

const meta = (fields: {
	errorMap: Record<string, unknown>;
	errorSourceMap?: Record<string, "form" | "field">;
	isBlurred?: boolean;
}) => ({ errorSourceMap: {}, isBlurred: false, ...fields });

test("a rule about typing waits for the person to leave the field or submit", () => {
	const typo = meta({
		errorMap: { onChange: [{ message: "Write the full name" }] },
		errorSourceMap: { onChange: "form" },
	});
	expect(visibleErrors(typo, false)).toEqual([]);
	expect(visibleErrors({ ...typo, isBlurred: true }, false)).toEqual([
		"Write the full name",
	]);
	expect(visibleErrors(typo, true)).toEqual(["Write the full name"]);
});

test("an answer from the server shows as soon as it arrives", () => {
	const checked = meta({
		errorMap: { onChange: "Another event has this link" },
		errorSourceMap: { onChange: "field" },
	});
	const refused = meta({
		errorMap: { onServer: "The hall is booked for part of that time" },
	});
	expect(visibleErrors(checked, false)).toEqual([
		"Another event has this link",
	]);
	expect(visibleErrors(refused, false)).toEqual([
		"The hall is booked for part of that time",
	]);
});

test("each message once, in the order the checks ran", () => {
	const both = meta({
		errorMap: {
			onChange: [
				{ message: "At least 3 characters" },
				{ message: "At least 3 characters" },
			],
			onServer: "Another event has this link",
		},
		isBlurred: true,
	});
	expect(visibleErrors(both, false)).toEqual([
		"At least 3 characters",
		"Another event has this link",
	]);
});

test("an API path names the form's field", () => {
	expect(fieldNameOf(["attendees", 3, "phone"])).toBe("attendees[3].phone");
	expect(fieldNameOf(["when", "startsAt"])).toBe("when.startsAt");
	expect(fieldNameOf(["headcount"])).toBe("headcount");
	expect(fieldNameOf([])).toBe("");
});

// A small event form, with a schema that runs on every change like the
// real one, and when.from listening to the hall and the end time.
function eventForm() {
	const typed = new FormApi({
		defaultValues: {
			hall: { spaceId: "h-1" },
			when: { from: "10:00", to: "12:00" },
			attendees: [
				{ fullName: "Salma Ali", phone: "0912345678" },
				{ fullName: "Omar Saleh", phone: "0923456789" },
			],
		},
		validators: {
			onChange: z.object({
				hall: z.object({ spaceId: z.string() }),
				when: z.object({ from: z.string(), to: z.string() }),
				attendees: z.array(
					z.object({ fullName: z.string().min(2), phone: z.string() }),
				),
			}),
		},
	});
	typed.mount();
	// What the kit's helpers take: any form.
	const form = typed as unknown as AnyFormApi;
	const field = (name: string, listensTo?: string[]) => {
		const api = new FieldApi({
			form,
			name,
			validators: listensTo ? { onChangeListenTo: listensTo } : undefined,
		});
		api.mount();
		return api;
	};
	const fields = {
		spaceId: field("hall.spaceId"),
		from: field("when.from", ["hall.spaceId", "when.to"]),
		to: field("when.to"),
		attendees: field("attendees"),
		name0: field("attendees[0].fullName"),
		phone0: field("attendees[0].phone"),
		name1: field("attendees[1].fullName"),
		phone1: field("attendees[1].phone"),
	};
	return { form, ...fields };
}

const refusal = (issues: { message: string; path: PropertyKey[] }[]) =>
	new ORPCError("CONFLICT", { message: "Refused", data: { issues } });

// The server's answer on a field, as the person reads it.
const serverError = (form: AnyFormApi, name: string) =>
	sayIssue(form.getFieldMeta(name)?.errorMap.onServer);

test("a refusal lands on the field it names, renamed to the form's own", () => {
	const { form } = eventForm();
	showServerErrors(
		form,
		refusal([
			{
				message: "The hall is booked for part of that time",
				path: ["when", "startsAt"],
			},
			{
				message: "Already on the list (person 1)",
				path: ["attendees", 1, "phone"],
			},
		]),
		{ "when.startsAt": "when.from" },
	);
	expect(serverError(form, "when.from")).toBe(
		"The hall is booked for part of that time",
	);
	expect(serverError(form, "attendees[1].phone")).toBe(
		"Already on the list (person 1)",
	);
	expect(form.state.errorMap.onServer).toBeUndefined();
	expect(form.state.isValid).toBe(false);
});

test("what names no field here, or a failure without issues, goes on the form", () => {
	const { form } = eventForm();
	showServerErrors(
		form,
		refusal([{ message: "Pick a plan first", path: ["plan"] }]),
	);
	expect(sayIssue(form.state.errorMap.onServer)).toBe("Pick a plan first");

	const offline = eventForm().form;
	showServerErrors(offline, new TypeError("Failed to fetch"));
	expect(sayIssue(offline.state.errorMap.onServer)).toBe(
		"Can't reach the server. Check the connection and try again.",
	);
});

test("a refusal stays while other fields change", () => {
	const { form, name0, spaceId } = eventForm();
	showServerErrors(
		form,
		refusal([
			{
				message: "The hall is booked for part of that time",
				path: ["when", "startsAt"],
			},
		]),
		{ "when.startsAt": "when.from" },
	);
	// Fixing a name on the list says nothing about whether the hall is free.
	// (The schema runs on this change and clears every "form" error.)
	name0.handleChange("Salma Ali Ben Omar");
	clearServerErrorsAfterChange(form, name0.name);
	expect(serverError(form, "when.from")).toBe(
		"The hall is booked for part of that time",
	);

	// Another hall might be free: when.from listens to the hall.
	spaceId.handleChange("h-2");
	clearServerErrorsAfterChange(form, spaceId.name);
	expect(serverError(form, "when.from")).toBeUndefined();
});

test("a change clears the answers about it: its own, its list's, and its listeners'", () => {
	const { form, to, name1 } = eventForm();
	showServerErrors(
		form,
		refusal([
			{ message: "Booked", path: ["when", "startsAt"] },
			{ message: "Too many people", path: ["attendees"] },
			{ message: "Write the full name", path: ["attendees", 1, "fullName"] },
			{
				message: "Already on the list (person 1)",
				path: ["attendees", 1, "phone"],
			},
		]),
		{ "when.startsAt": "when.from" },
	);

	clearServerErrorsAfterChange(form, to.name);
	expect(serverError(form, "when.from")).toBeUndefined();

	clearServerErrorsAfterChange(form, name1.name);
	expect(serverError(form, "attendees[1].fullName")).toBeUndefined();
	expect(serverError(form, "attendees")).toBeUndefined();
	// The same person's phone is another answer, about another value.
	expect(serverError(form, "attendees[1].phone")).toBe(
		"Already on the list (person 1)",
	);

	clearServerErrors(form);
	expect(serverError(form, "attendees[1].phone")).toBeUndefined();
	expect(form.state.isValid).toBe(true);
});
