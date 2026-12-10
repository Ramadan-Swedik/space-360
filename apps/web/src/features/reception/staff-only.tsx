import { buttonVariants } from "@space-360/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@space-360/ui/components/empty";
import { Link } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { useTranslation } from "react-i18next";

// The fourth state of a staff screen: signed in, but not staff (the
// server would answer 403). A signed-out person never sees it: they're
// sent to sign in first.
export function StaffOnly() {
	const { t } = useTranslation();
	return (
		<main className="grid place-items-center p-6">
			<Empty className="max-w-md border">
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<ShieldAlert />
					</EmptyMedia>
					<EmptyTitle>
						<h1>{t("reception.staffOnlyTitle")}</h1>
					</EmptyTitle>
					<EmptyDescription>{t("reception.staffOnlyHint")}</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Link to="/book" className={buttonVariants({ variant: "outline" })}>
						{t("reception.toBooking")}
					</Link>
				</EmptyContent>
			</Empty>
		</main>
	);
}
