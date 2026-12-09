import { Badge } from "@space-360/ui/components/badge";
import { Button } from "@space-360/ui/components/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@space-360/ui/components/table";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { useDecide } from "@/features/applications/mutations";
import type {
	ApplicationStatus,
	StaffApplication,
} from "@/features/applications/queries";
import { i18n } from "@/i18n";
import { formatDay, formatLibyaTime, libyaDate } from "@/lib/libya-time";
import { describeError } from "@/lib/query-client";

type Answer = "accepted" | "waitlisted" | "rejected";

// The answers each status can still take (the API's DECIDES_FROM, turned
// around). Accepted and rejected are final.
const ANSWERS: Record<ApplicationStatus, Answer[]> = {
	pending: ["accepted", "waitlisted", "rejected"],
	waitlisted: ["accepted", "rejected"],
	accepted: [],
	rejected: [],
};

const BUTTON: Record<
	Answer,
	{
		word: "accept" | "waitlist" | "reject";
		variant: "default" | "outline" | "destructive";
	}
> = {
	accepted: { word: "accept", variant: "default" },
	waitlisted: { word: "waitlist", variant: "outline" },
	rejected: { word: "reject", variant: "destructive" },
};

const BADGE: Record<
	ApplicationStatus,
	"default" | "secondary" | "outline" | "destructive"
> = {
	pending: "outline",
	waitlisted: "secondary",
	accepted: "default",
	rejected: "destructive",
};

export function ApplicationsTable({ items }: { items: StaffApplication[] }) {
	const { t } = useTranslation();
	return (
		<Table>
			<TableHeader>
				<TableRow>
					<TableHead>{t("reception.applicant")}</TableHead>
					<TableHead>{t("reception.plan")}</TableHead>
					<TableHead>{t("reception.sent")}</TableHead>
					<TableHead>{t("reception.note")}</TableHead>
					<TableHead>{t("reception.answer")}</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{items.map((application) => (
					<ApplicationRow key={application.id} application={application} />
				))}
			</TableBody>
		</Table>
	);
}

// Each row has its own decide, so a refusal shows on the row it's about.
function ApplicationRow({ application }: { application: StaffApplication }) {
	const decide = useDecide();
	const { t } = useTranslation();
	const { applicant, plan } = application;
	const sent = new Date(application.createdAt);

	const answer = (status: Answer) =>
		decide.mutate(
			{ id: application.id, status },
			{
				onSuccess: () =>
					toast.success(
						i18n.t("reception.answered", {
							name: applicant.name,
							status: i18n.t(`reception.status.${status}`),
						}),
					),
			},
		);

	return (
		<TableRow aria-busy={decide.isPending}>
			<TableCell>
				<div className="font-medium">{applicant.name}</div>
				<div className="text-muted-foreground text-xs" dir="ltr">
					{applicant.email}
				</div>
			</TableCell>
			<TableCell>{plan.name}</TableCell>
			<TableCell className="text-xs">
				{formatDay(libyaDate(sent))} · {formatLibyaTime(sent)}
			</TableCell>
			{/* Text, never HTML: React escapes whatever the applicant wrote. */}
			<TableCell className="max-w-64 text-xs whitespace-normal">
				{application.note}
			</TableCell>
			<TableCell className="whitespace-normal">
				<div className="flex flex-wrap items-center gap-2">
					<Badge variant={BADGE[application.status]}>
						{t(`reception.status.${application.status}`)}
					</Badge>
					{ANSWERS[application.status].map((status) => (
						<Button
							key={status}
							size="sm"
							variant={BUTTON[status].variant}
							disabled={decide.isPending}
							aria-label={t("reception.answerLabel", {
								answer: t(`reception.${BUTTON[status].word}`),
								name: applicant.name,
								plan: plan.name,
							})}
							onClick={() => answer(status)}
						>
							{t(`reception.${BUTTON[status].word}`)}
						</Button>
					))}
				</div>
				{decide.error && (
					<p role="alert" className="text-destructive mt-1 text-xs">
						{t("reception.notSaved", { reason: describeError(decide.error) })}
					</p>
				)}
			</TableCell>
		</TableRow>
	);
}
