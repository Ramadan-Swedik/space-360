import { createFormHookContexts } from "@tanstack/react-form";

// The contexts every form control and form part reads its field or form
// from. index.ts binds them to the controls in createFormHook.
export const { fieldContext, formContext, useFieldContext, useFormContext } =
	createFormHookContexts();
