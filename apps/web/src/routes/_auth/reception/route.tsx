import {
	Sidebar,
	SidebarContent,
	SidebarGroup,
	SidebarGroupLabel,
	SidebarInset,
	SidebarMenu,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarProvider,
} from "@space-360/ui/components/sidebar";
import {
	createFileRoute,
	Link,
	Outlet,
	useMatchRoute,
} from "@tanstack/react-router";
import { Inbox } from "lucide-react";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import { isStaff } from "@/features/reception/staff";
import { StaffOnly } from "@/features/reception/staff-only";

// The staff area. The role comes with the session the _auth guard read;
// the server checks it again on every request (staffProcedure).
export const Route = createFileRoute("/_auth/reception")({
	beforeLoad: ({ context }) => ({
		isStaff: isStaff(context.session.data?.user.role),
	}),
	component: ReceptionLayout,
});

function ReceptionLayout() {
	const { isStaff } = Route.useRouteContext();
	const { t } = useTranslation();
	const matchRoute = useMatchRoute();
	if (!isStaff) return <StaffOnly />;

	// shadcn's dashboard-01 layout: a sidebar beside the page. It sits in the
	// page under the app's header (collapsible="none"), so it doesn't cover
	// it; in Arabic it's on the right, like the start of a line.
	return (
		<SidebarProvider
			className="min-h-0"
			style={{ "--sidebar-width": "14rem" } as CSSProperties}
		>
			<Sidebar collapsible="none" className="hidden border-e md:flex">
				<SidebarContent>
					<SidebarGroup>
						<SidebarGroupLabel>{t("reception.title")}</SidebarGroupLabel>
						<SidebarMenu>
							<SidebarMenuItem>
								<SidebarMenuButton
									isActive={Boolean(
										matchRoute({ to: "/reception/applications" }),
									)}
									render={<Link to="/reception/applications" />}
								>
									<Inbox />
									<span>{t("reception.applications")}</span>
								</SidebarMenuButton>
							</SidebarMenuItem>
						</SidebarMenu>
					</SidebarGroup>
				</SidebarContent>
			</Sidebar>
			<SidebarInset className="min-w-0">
				<Outlet />
			</SidebarInset>
		</SidebarProvider>
	);
}
