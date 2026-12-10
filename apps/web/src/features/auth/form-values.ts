import z from "zod";

import type { Message } from "@/lib/query-client";

// The sign-in and sign-up rules. Messages are i18n keys, worded where the
// error is shown. The server checks the same (Better Auth: a password of 8
// to 128 characters).

const email = z.email("auth.emailInvalid");

export const signInSchema = z.object({
	email,
	password: z.string().min(1, "auth.passwordRequired"),
});

export const signUpSchema = z.object({
	name: z.string().trim().min(2, "auth.nameTooShort"),
	email,
	password: z
		.string()
		.min(8, "auth.passwordTooShort")
		.max(128, "auth.passwordTooLong"),
});

// Better Auth's refusals by code, as the app's words. Anything else is
// worded by status, like an API refusal.
const BY_CODE: Record<string, string> = {
	INVALID_EMAIL_OR_PASSWORD: "auth.wrongCredentials",
	USER_ALREADY_EXISTS: "auth.emailTaken",
	USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "auth.emailTaken",
	INVALID_EMAIL: "auth.emailInvalid",
	PASSWORD_TOO_SHORT: "auth.passwordTooShort",
	PASSWORD_TOO_LONG: "auth.passwordTooLong",
	EMAIL_NOT_VERIFIED: "auth.emailNotVerified",
};

export function authErrorMessage(error: {
	code?: string;
	status?: number;
}): Message {
	const byCode = error.code && BY_CODE[error.code];
	if (byCode) return { message: byCode };
	if (error.status === 429) return { message: "auth.tooMany" };
	if (!error.status) return { message: "errors.network" };
	if (error.status >= 500) return { message: "errors.server" };
	return { message: "errors.badInput" };
}
