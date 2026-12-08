import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { orpc } from "@/utils/orpc";

export const Route = createFileRoute("/_auth/dashboard")({
	component: RouteComponent,
});

function RouteComponent() {
	const { session } = Route.useRouteContext();
	const { t } = useTranslation();

	const privateData = useQuery(orpc.privateData.queryOptions());

	return (
		<div>
			<h1>{t("dashboard.title")}</h1>
			<p>{t("dashboard.welcome", { name: session.data?.user.name })}</p>
			<p>API: {privateData.data?.message}</p>
		</div>
	);
}
