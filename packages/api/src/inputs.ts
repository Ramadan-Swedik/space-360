// Input rules the API and the web forms share, so a form says no to exactly
// what the server would. Only zod here: the browser imports this file.
import z from "zod";

import { message } from "./messages";

// Digits as 0-9. An Arabic keyboard types Arabic-Indic digits (٠١٢…٩)
// and a Persian one Eastern Arabic-Indic (۰۱۲…۹); both mean the same.
export function latinDigits(text: string): string {
	return text.replace(/[٠-٩۰-۹]/g, (digit) =>
		String((digit.codePointAt(0) as number) & 0xf),
	);
}

// A Libyan mobile number typed any of the usual ways, as +2189XXXXXXXX:
// "091 234 5678", "0912345678", "912345678", "+218 91 234 5678",
// "00218912345678", "٠٩١ ٢٣٤ ٥٦٧٨". Anything else is undefined.
export function libyanMobile(typed: string): string | undefined {
	const digits = latinDigits(typed).replace(/[\s\-().]/g, "");
	const match = /^(?:\+218|00218|0)?(9\d{8})$/.exec(digits);
	return match ? `+218${match[1]}` : undefined;
}

export const mobilePhone = z
	.string()
	.trim()
	.min(1, message("phoneRequired"))
	.transform((typed, ctx) => {
		const phone = libyanMobile(typed);
		if (!phone) {
			ctx.addIssue({
				code: "custom",
				message: message("phoneNotLibyan"),
			});
			return z.NEVER;
		}
		return phone;
	});

// The end of an open event's public page, /e/<slug>. A link that's too
// short or too long gets that one message (abort), not also the next.
export const signupSlug = z
	.string()
	.trim()
	.toLowerCase()
	.min(3, { message: message("slugTooShort"), abort: true })
	.max(40, { message: message("slugTooLong"), abort: true })
	.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, message("slugShape"));

export const attendeeInput = z.object({
	fullName: z
		.string()
		.trim()
		.min(2, message("fullNameRequired"))
		.max(100, message("fullNameTooLong")),
	phone: mobilePhone,
});

// An organizer's list. One person per number, compared after the numbers
// are put in one form, so "091…" and "+21891…" are the same person.
export const attendeeList = z
	.array(attendeeInput)
	.max(500, message("listTooLong"))
	.superRefine(
		(list, ctx) => {
			const firstRow = new Map<string, number>();
			// Also runs while other people on the list have errors (see when),
			// so a person whose number didn't parse is skipped here.
			(list as unknown[]).forEach((person, row) => {
				const typed = (person as { phone?: unknown } | undefined)?.phone;
				const phone =
					typeof typed === "string" ? libyanMobile(typed) : undefined;
				if (!phone) return;
				const first = firstRow.get(phone);
				if (first === undefined) {
					firstRow.set(phone, row);
					return;
				}
				ctx.addIssue({
					code: "custom",
					message: message("listRepeats"),
					params: { person: first + 1 },
					path: [row, "phone"],
				});
			});
		},
		// Every problem with a pasted list at once, not one round at a time.
		{ when: (payload) => Array.isArray(payload.value) },
	);

// What a person adds to an application ("I'd like a desk by the window").
// Blank is no note.
export const applicationNote = z
	.string()
	.trim()
	.max(500, message("noteTooLong"))
	.transform((note) => note || undefined)
	.optional();

export const applyInput = z.object({
	planId: z.uuid(),
	note: applicationNote,
});

// A sentence to draft a booking from (POST /api/bookings/draft). Shared
// with the web's "Type your booking" box.
export const DRAFT_TEXT_MAX = 300;
export const draftBookingInput = z.object({
	text: z
		.string()
		.trim()
		.min(1, message("draftEmpty"))
		.max(DRAFT_TEXT_MAX, message("draftTooLong")),
});
