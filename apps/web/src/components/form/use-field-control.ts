import { useSelector } from "@tanstack/react-form";
import { useTranslation } from "react-i18next";

import { useFieldContext } from "./context";
import {
	checkAnswers,
	clearServerErrorsAfterChange,
	fieldId,
	visibleErrors,
} from "./errors";

// The headless half of every control: what to show and how to change the
// value, with nothing about markup. A control renders it; FieldShell wires
// the label and messages to it.
//
// It reads only its own field's store, plus one boolean from the form, so
// typing in one field re-renders that field and nothing else.
export function useFieldControl<TValue>() {
	const field = useFieldContext<TValue>();
	// Errors are kept as keys and worded here, so a language change words
	// them again.
	useTranslation();
	const submitted = useSelector(
		field.form.store,
		(state) => state.submissionAttempts > 0,
	);
	const { meta } = field.state;
	const id = fieldId(field.form.formId, field.name);
	const errors = visibleErrors(meta, submitted);
	const invalid = errors.length > 0;
	const validators = field.options.validators;
	const ids = {
		hint: `${id}-hint`,
		errors: `${id}-errors`,
		status: `${id}-status`,
	};

	return {
		id,
		ids,
		name: field.name,
		value: field.state.value,
		errors,
		invalid,
		// What this field's own async check answered, for the live status.
		checkAnswers: checkAnswers(meta),
		hasCheck: Boolean(validators?.onChangeAsync || validators?.onBlurAsync),
		checking: meta.isValidating,
		change(value: TValue) {
			field.handleChange(value as never);
			clearServerErrorsAfterChange(field.form, field.name);
		},
		blur: field.handleBlur,
		// Spread on the element the label points at.
		controlProps(hint: boolean) {
			const describedBy = [hint && ids.hint, invalid && ids.errors]
				.filter(Boolean)
				.join(" ");
			return {
				id,
				name: field.name,
				"aria-invalid": invalid || undefined,
				"aria-describedby": describedBy || undefined,
				onBlur: field.handleBlur,
			};
		},
	};
}

export type FieldControl<TValue> = ReturnType<typeof useFieldControl<TValue>>;
