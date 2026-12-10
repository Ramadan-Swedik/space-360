import { Label } from "@space-360/ui/components/label";
import { cn } from "@space-360/ui/lib/utils";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { FieldControl } from "./use-field-control";

export type ShellProps = {
	label: ReactNode;
	hint?: ReactNode;
	className?: string;
};

type ShellControl = Pick<
	FieldControl<unknown>,
	"id" | "ids" | "errors" | "invalid" | "hasCheck" | "checking" | "checkAnswers"
>;

// The label, hint and messages around one control, tied to it by id: the
// label names it, and the control's aria-describedby (controlProps) reads
// the hint and the errors with it.
export function FieldShell({
	control,
	label,
	hint,
	className,
	children,
}: ShellProps & { control: ShellControl; children: ReactNode }) {
	return (
		<div className={cn("grid content-start gap-1", className)}>
			<div className="flex items-baseline justify-between gap-2">
				<Label htmlFor={control.id}>{label}</Label>
				{control.hasCheck && <CheckStatus control={control} />}
			</div>
			{children}
			{hint && (
				<p id={control.ids.hint} className="text-muted-foreground text-xs">
					{hint}
				</p>
			)}
			<FieldErrors control={control} />
		</div>
	);
}

export function FieldErrors({ control }: { control: ShellControl }) {
	if (!control.invalid) return null;
	return (
		<p id={control.ids.errors} className="text-destructive grid text-xs">
			{control.errors.map((message) => (
				<span key={message}>{message}</span>
			))}
		</p>
	);
}

// An async check answers while the person is already elsewhere in the
// form, so its progress and its answer are announced. On screen it says
// "Checking…"; the answer itself shows as the field's error.
function CheckStatus({ control }: { control: ShellControl }) {
	const { t } = useTranslation();
	return (
		<span
			id={control.ids.status}
			role="status"
			className="text-muted-foreground text-xs"
		>
			{control.checking ? (
				t("form.checking")
			) : (
				<span className="sr-only">{control.checkAnswers.join(". ")}</span>
			)}
		</span>
	);
}
