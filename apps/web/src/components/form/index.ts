import { createFormHook } from "@tanstack/react-form";

import { fieldContext, formContext } from "./context";
import {
	CheckboxField,
	DayField,
	HeadcountField,
	LayoutField,
	ListField,
	PhoneField,
	SelectField,
	SpaceField,
	TextAreaField,
	TextField,
	TimeField,
} from "./controls";
import { ErrorSummary, Form, SubmitButton } from "./form-parts";

// The app's forms. useAppForm gives a typed form whose fields render the
// controls below as <form.AppField name="…">{(field) => <field.TextField />}
// and whose parts render inside <form.AppForm>. withFieldGroup makes a
// piece of a form (an attendee row) that works at any path of its shape.
const kit = createFormHook({
	fieldContext,
	formContext,
	fieldComponents: {
		CheckboxField,
		DayField,
		HeadcountField,
		LayoutField,
		ListField,
		PhoneField,
		SelectField,
		SpaceField,
		TextAreaField,
		TextField,
		TimeField,
	},
	formComponents: { ErrorSummary, Form, SubmitButton },
});

export const { withForm, withFieldGroup } = kit;

// Every press of submit runs every check, waiting for any async one still
// in its pause, and submits only if all pass. TanStack Form's default would
// drop a first press made while a check is pending (canSubmit is false
// then), with nothing on screen to say so.
export const useAppForm: typeof kit.useAppForm = (options) =>
	kit.useAppForm({ canSubmitWhenInvalid: true, ...options });

export type { Choice } from "./controls";
export { showFormError, showServerErrors } from "./errors";
export { stableSchema } from "./stable-schema";
