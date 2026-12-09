import { applicationNote } from "@space-360/api/inputs";
import z from "zod";

// What the person fills in, as typed.
export type ApplyFormValues = { planId: string; note: string };

export const emptyApplication: ApplyFormValues = { planId: "", note: "" };

export const NOTE_MAX = 500;

// The note's rule is the API's own, so the form refuses what it would.
export const applySchema = z.object({
	planId: z.string().min(1, "apply.pickPlan"),
	note: applicationNote,
});

export const toApplyInput = (values: ApplyFormValues) => ({
	planId: values.planId,
	note: values.note.trim() || undefined,
});

// "500.00" → "500", "0.50" → "0.5": digits 0-9 in both languages.
export const formatLyd = (price: string) => String(Number(price));
