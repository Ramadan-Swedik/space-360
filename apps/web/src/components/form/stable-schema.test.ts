import { expect, test } from "bun:test";
import { FieldApi, FormApi } from "@tanstack/react-form";
import z from "zod";

import { stableSchema } from "./stable-schema";

const person = z.object({
	fullName: z.string().trim().min(2, "Write the full name"),
	phone: z.string().trim().min(1, "Write a phone number"),
});

// A form whose schema runs on every change, with both fields mounted.
function personForm() {
	const form = new FormApi({
		defaultValues: { fullName: "", phone: "" },
		validators: { onChange: stableSchema(person) },
	});
	form.mount();
	const field = (name: "fullName" | "phone") => {
		const api = new FieldApi({ form, name });
		api.mount();
		return api;
	};
	return { form, fullName: field("fullName"), phone: field("phone") };
}

// A field re-renders when its errorMap is a new object (react-form's
// useField compares it with ===).
test("typing in one field leaves another field's unchanged errors alone", () => {
	const { form, fullName } = personForm();
	fullName.handleChange("S");
	const phoneErrors = form.getFieldMeta("phone")?.errorMap;
	expect(phoneErrors?.onChange).toEqual([
		expect.objectContaining({ message: "Write a phone number" }),
	]);

	fullName.handleChange("Sa");
	fullName.handleChange("Sal");

	expect(form.getFieldMeta("phone")?.errorMap).toBe(phoneErrors);
});

test("errors still come and go with the values", () => {
	const { form, fullName, phone } = personForm();
	const messages = (name: "fullName" | "phone") =>
		(form.getFieldMeta(name)?.errors ?? []).map(
			(error) => (error as { message: string }).message,
		);

	fullName.handleChange("S");
	expect(messages("fullName")).toEqual(["Write the full name"]);
	expect(messages("phone")).toEqual(["Write a phone number"]);

	fullName.handleChange("Salma");
	phone.handleChange("091 234 5678");
	expect(messages("fullName")).toEqual([]);
	expect(messages("phone")).toEqual([]);
	expect(form.state.isValid).toBe(true);

	fullName.handleChange("");
	expect(messages("fullName")).toEqual(["Write the full name"]);
	expect(form.state.isValid).toBe(false);
});
