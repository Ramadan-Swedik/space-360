import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import z from "zod";

import SignInForm from "@/components/sign-in-form";
import SignUpForm from "@/components/sign-up-form";
import { returnPath } from "@/lib/return-path";

// /login?redirect=/reception/applications: where the person was when the
// server said 401. Only a path on this site is kept (returnPath).
const loginSearch = z.object({
	redirect: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/login")({
	validateSearch: (search) => loginSearch.parse(search),
	component: RouteComponent,
});

function RouteComponent() {
	const back = returnPath(Route.useSearch().redirect);
	// Someone sent here from a page has an account: sign in comes first.
	const [showSignIn, setShowSignIn] = useState(back !== undefined);
	const { t } = useTranslation();

	return (
		<>
			{back && (
				<p role="status" className="mx-auto mt-6 max-w-md px-6 text-center">
					{t("auth.signInToContinue")}
				</p>
			)}
			{showSignIn ? (
				<SignInForm
					returnTo={back}
					onSwitchToSignUp={() => setShowSignIn(false)}
				/>
			) : (
				<SignUpForm
					returnTo={back}
					onSwitchToSignIn={() => setShowSignIn(true)}
				/>
			)}
		</>
	);
}
