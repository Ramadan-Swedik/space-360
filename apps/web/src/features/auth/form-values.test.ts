import { expect, test } from "bun:test";

import { setLanguage } from "@/i18n";
import { sayIssue } from "@/i18n/say";

import { authErrorMessage, signInSchema, signUpSchema } from "./form-values";

const problems = (schema: typeof signUpSchema, values: object) =>
	(schema.safeParse(values).error?.issues ?? []).map(
		(issue) => `${issue.path.join(".")}: ${sayIssue(issue)}`,
	);

test("signing up needs a name, an email and a password of 8 to 128", () => {
	expect(
		problems(signUpSchema, { name: " A ", email: "a@", password: "1234567" }),
	).toEqual([
		"name: At least 2 characters",
		"email: An email address, like name@example.com",
		"password: At least 8 characters",
	]);
	expect(
		problems(signUpSchema, {
			name: "Salma",
			email: "salma@example.com",
			password: "x".repeat(129),
		}),
	).toEqual(["password: At most 128 characters"]);
	expect(
		problems(signUpSchema, {
			name: "Salma",
			email: "salma@example.com",
			password: "12345678",
		}),
	).toEqual([]);
});

test("signing in asks for the password, whatever its length", () => {
	expect(
		problems(signInSchema as never, {
			email: "salma@example.com",
			password: "",
		}),
	).toEqual(["password: Write your password"]);
	expect(
		problems(signInSchema as never, {
			email: "salma@example.com",
			password: "x",
		}),
	).toEqual([]);
});

test("Better Auth's refusals are worded by code, then by status", async () => {
	const said = (error: { code?: string; status?: number }) =>
		sayIssue(authErrorMessage(error));
	expect(said({ code: "INVALID_EMAIL_OR_PASSWORD", status: 401 })).toBe(
		"The email or password isn't right",
	);
	expect(
		said({ code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL", status: 422 }),
	).toBe("An account with this email already exists. Sign in instead.");
	expect(said({ status: 429 })).toBe(
		"Too many tries. Wait a minute and try again.",
	);
	expect(said({ status: 0 })).toBe(
		"Can't reach the server. Check the connection and try again.",
	);
	await setLanguage("ar");
	expect(said({ code: "INVALID_EMAIL_OR_PASSWORD", status: 401 })).toBe(
		"البريد الإلكتروني أو كلمة المرور غير صحيحة",
	);
});
