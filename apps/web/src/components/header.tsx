import { Button } from "@space-360/ui/components/button";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { setLanguage } from "@/i18n";

import { ModeToggle } from "./mode-toggle";
import UserMenu from "./user-menu";

export default function Header() {
	const { t } = useTranslation();
	const links = [
		{ to: "/", label: t("nav.home") },
		{ to: "/book", label: t("nav.book") },
		{ to: "/org", label: t("nav.events") },
		{ to: "/apply", label: t("nav.apply") },
		{ to: "/dashboard", label: t("nav.dashboard") },
	] as const;

	return (
		<div>
			<div className="flex flex-row items-center justify-between px-2 py-1">
				<nav aria-label={t("nav.label")} className="flex gap-4 text-lg">
					{links.map(({ to, label }) => {
						return (
							<Link key={to} to={to}>
								{label}
							</Link>
						);
					})}
				</nav>
				<div className="flex items-center gap-2">
					<LanguageSwitch />
					<ModeToggle />
					<UserMenu />
				</div>
			</div>
			<hr />
		</div>
	);
}

// One button to the other language, named in that language ("English" on
// the Arabic page, "العربية" on the English one) and marked with its lang.
function LanguageSwitch() {
	const { t } = useTranslation();
	const other = t("language.otherCode") as "ar" | "en";
	return (
		<Button variant="ghost" lang={other} onClick={() => setLanguage(other)}>
			{t("language.other")}
		</Button>
	);
}
