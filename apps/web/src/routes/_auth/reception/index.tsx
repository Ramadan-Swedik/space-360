import { createFileRoute, redirect } from "@tanstack/react-router";

// The staff area opens on the applications for now.
export const Route = createFileRoute("/_auth/reception/")({
	beforeLoad: () => {
		throw redirect({ to: "/reception/applications", replace: true });
	},
});
