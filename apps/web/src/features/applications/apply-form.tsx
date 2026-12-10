import { useQuery } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import {
	type Choice,
	showServerErrors,
	stableSchema,
	useAppForm,
} from "@/components/form";
import { i18n } from "@/i18n";

import {
	applySchema,
	emptyApplication,
	formatLyd,
	NOTE_MAX,
	toApplyInput,
} from "./form-values";
import { useApply } from "./mutations";
import { applicationQueries, type Plan } from "./queries";

const schema = stableSchema(applySchema);

// "Pro · 500 LYD for 30 days", worded with the t it's given, so a
// component re-words it on a language change.
export function planLabel(plan: Plan, t: TFunction = i18n.t) {
	return t(plan.billingUnit === "day" ? "apply.planDay" : "apply.planMonth", {
		name: plan.name,
		price: formatLyd(plan.priceLyd),
	});
}

export function ApplyForm() {
	const plans = useQuery(applicationQueries.plans());
	const apply = useApply();
	const { t } = useTranslation();
	const choices = useMemo<Choice[] | undefined>(
		() =>
			plans.data?.map((plan) => ({
				value: plan.id,
				label: planLabel(plan, t),
			})),
		[plans.data, t],
	);

	const form = useAppForm({
		defaultValues: emptyApplication,
		validators: { onChange: schema },
		onSubmit: async ({ value, formApi }) => {
			try {
				await apply.mutateAsync(toApplyInput(value));
				toast.success(i18n.t("apply.sent"));
				formApi.reset();
			} catch (error) {
				// 409 "applicationOpen", 404 "noSuchPlan" land on the form,
				// a note the server refuses on the note.
				showServerErrors(formApi, error);
			}
		},
	});

	return (
		<form.AppForm>
			<form.Form aria-label={t("apply.title")} className="grid max-w-xl gap-4">
				<form.ErrorSummary />
				<form.AppField name="planId">
					{(field) => (
						<field.SelectField
							label={t("apply.plan")}
							choices={choices}
							placeholder={t("apply.pickPlan")}
							loading={t("apply.loadingPlans")}
						/>
					)}
				</form.AppField>
				<form.AppField name="note">
					{(field) => (
						<field.TextAreaField
							label={t("apply.note")}
							maxLength={NOTE_MAX}
							rows={3}
						/>
					)}
				</form.AppField>
				<form.SubmitButton
					busy={t("apply.sending")}
					className="justify-self-start"
				>
					{t("apply.send")}
				</form.SubmitButton>
			</form.Form>
		</form.AppForm>
	);
}
