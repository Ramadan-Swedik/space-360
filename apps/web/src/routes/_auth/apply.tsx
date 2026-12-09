import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { ApplyForm } from "@/features/applications/apply-form";
import { MyApplications } from "@/features/applications/my-applications";
import { applicationQueries } from "@/features/applications/queries";

export const Route = createFileRoute("/_auth/apply")({
	loader: ({ context: { queryClient } }) => {
		void queryClient.prefetchQuery(applicationQueries.plans());
		void queryClient.prefetchQuery(applicationQueries.mine());
	},
	component: ApplyPage,
});

function ApplyPage() {
	const { t } = useTranslation();
	return (
		<main className="container mx-auto grid max-w-4xl content-start gap-8 px-4 py-6">
			<header>
				<h1 className="text-2xl font-semibold">{t("apply.title")}</h1>
				<p className="text-muted-foreground max-w-xl text-sm">
					{t("apply.intro")}
				</p>
			</header>
			<ApplyForm />
			<section aria-labelledby="mine-title">
				<h2 id="mine-title" className="mb-2 font-medium">
					{t("apply.mineHeading")}
				</h2>
				<MyApplications />
			</section>
		</main>
	);
}
