import { Button } from "@space-360/ui/components/button";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { showFormError, stableSchema, useAppForm } from "@/components/form";
import { authErrorMessage, signUpSchema } from "@/features/auth/form-values";
import { i18n } from "@/i18n";
import { authClient } from "@/lib/auth-client";

import Loader from "./loader";

export default function SignUpForm({
	onSwitchToSignIn,
	returnTo = "/dashboard",
}: {
	onSwitchToSignIn: () => void;
	// A path on this site to go back to (checked by returnPath).
	returnTo?: string;
}) {
	const navigate = useNavigate({ from: "/" });
	const { isPending } = authClient.useSession();
	const { t } = useTranslation();

	const form = useAppForm({
		defaultValues: { name: "", email: "", password: "" },
		validators: { onChange: stableSchema(signUpSchema) },
		onSubmit: async ({ value, formApi }) => {
			const { error } = await authClient.signUp.email({
				...value,
				name: value.name.trim(),
			});
			if (error) {
				showFormError(formApi, authErrorMessage(error));
				return;
			}
			toast.success(i18n.t("auth.signedUp"));
			navigate({ href: returnTo });
		},
	});

	if (isPending) return <Loader />;

	return (
		<div className="mx-auto mt-10 w-full max-w-md p-6">
			<h1 className="mb-6 text-center text-3xl font-bold">
				{t("auth.signUpTitle")}
			</h1>
			<form.AppForm>
				<form.Form aria-label={t("auth.signUpTitle")} className="grid gap-4">
					<form.ErrorSummary />
					<form.AppField name="name">
						{(field) => (
							<field.TextField label={t("auth.name")} autoComplete="name" />
						)}
					</form.AppField>
					<form.AppField name="email">
						{(field) => (
							<field.TextField
								label={t("auth.email")}
								type="email"
								autoComplete="email"
								dir="ltr"
							/>
						)}
					</form.AppField>
					<form.AppField name="password">
						{(field) => (
							<field.TextField
								label={t("auth.password")}
								type="password"
								autoComplete="new-password"
								dir="ltr"
							/>
						)}
					</form.AppField>
					<form.SubmitButton busy={t("auth.signingUp")} className="w-full">
						{t("auth.signUp")}
					</form.SubmitButton>
				</form.Form>
			</form.AppForm>
			<div className="mt-4 text-center">
				<Button variant="link" onClick={onSwitchToSignIn}>
					{t("auth.haveAccount")}
				</Button>
			</div>
		</div>
	);
}
