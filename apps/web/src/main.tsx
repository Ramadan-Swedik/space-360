// First: the language and the page direction are set before anything renders.
import "./i18n";

import { QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import ReactDOM from "react-dom/client";

import Loader from "./components/loader";
import { onSignedOut } from "./lib/query-client";
import { routeTree } from "./routeTree.gen";
import { orpc, queryClient } from "./utils/orpc";

const router = createRouter({
	routeTree,
	defaultPreload: "intent",
	scrollRestoration: true,
	defaultPendingComponent: () => <Loader />,
	context: { orpc, queryClient },
	Wrap: function WrapComponent({ children }: { children: React.ReactNode }) {
		return (
			<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
		);
	},
});

// Any 401 sends the person to sign in, and back here afterwards. The cache
// is emptied, so the next person on a shared desk laptop sees nothing of
// this one's.
onSignedOut(() => {
	const { pathname, href } = router.state.location;
	if (pathname === "/login") return;
	void router
		.navigate({ to: "/login", search: { redirect: href } })
		.then(() => queryClient.clear());
});

declare module "@tanstack/react-router" {
	interface Register {
		router: typeof router;
	}
}

const rootElement = document.getElementById("app");

if (!rootElement) {
	throw new Error("Root element not found");
}

if (!rootElement.innerHTML) {
	const root = ReactDOM.createRoot(rootElement);
	root.render(<RouterProvider router={router} />);
}
