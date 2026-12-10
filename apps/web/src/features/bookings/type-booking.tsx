import { DRAFT_TEXT_MAX, draftBookingInput } from "@space-360/api/inputs";
import { Button } from "@space-360/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { showServerErrors, stableSchema, useAppForm } from "@/components/form";
import { spaceQueries } from "@/features/spaces/queries";
import { formatDay } from "@/lib/libya-time";

import { BookingForm } from "./booking-form";
import { formFromDraft, type StillToFill } from "./draft";
import type { BookingFormValues } from "./form-values";
import { useDraftBooking } from "./mutations";

const schema = stableSchema(draftBookingInput);

type Draft = {
	id: number;
	values: BookingFormValues;
	still: StillToFill[];
};

// Book by typing (Day 11): a sentence fills the booking form below it.
// The AI only drafts. The person checks the form and presses Book, and
// POST /api/bookings checks the space, the time and the headcount as
// always. A draft for another day moves the page to that day (onDay).
export function BookByTyping({
	date,
	onDay,
}: {
	date: string;
	onDay: (date: string) => void;
}) {
	const [draft, setDraft] = useState<Draft>();
	const { t } = useTranslation();

	return (
		<div className="grid gap-3">
			<TypeYourBooking
				onDraft={({ date: day, values, still }) => {
					setDraft((last) => ({ id: (last?.id ?? 0) + 1, values, still }));
					if (day && day !== date) onDay(day);
				}}
			/>
			{draft && (
				<div
					role="status"
					className="bg-muted/50 grid gap-1 border p-3 text-sm"
				>
					<p className="font-medium">{t("book.typed.check")}</p>
					{draft.still.length > 0 && (
						<>
							<p>{t("book.typed.stillTitle")}</p>
							<ul className="list-disc ps-5">
								{draft.still.map((item) => (
									<li key={item}>
										{t(`book.typed.still.${item}`, { day: formatDay(date) })}
									</li>
								))}
							</ul>
						</>
					)}
					<Button
						variant="link"
						className="justify-self-start px-0"
						onClick={() => setDraft(undefined)}
					>
						{t("book.typed.clear")}
					</Button>
				</div>
			)}
			{/* A new draft remounts the form with it as the starting values. */}
			<BookingForm
				key={`${date}:${draft?.id ?? 0}`}
				date={date}
				initial={draft?.values}
				onBooked={() => setDraft(undefined)}
			/>
		</div>
	);
}

function TypeYourBooking({
	onDraft,
}: {
	onDraft: (draft: ReturnType<typeof formFromDraft>) => void;
}) {
	const spaces = useQuery(spaceQueries.list());
	const read = useDraftBooking();
	const { t } = useTranslation();

	const form = useAppForm({
		defaultValues: { text: "" },
		validators: { onChange: schema },
		onSubmit: async ({ value, formApi }) => {
			try {
				const answer = await read.mutateAsync({ text: value.text });
				onDraft(formFromDraft(answer, spaces.data ?? []));
			} catch (error) {
				// Off on this server, too slow, unreadable: on the form, with
				// the booking form still there to fill by hand.
				showServerErrors(formApi, error);
			}
		},
	});

	return (
		<form.AppForm>
			<form.Form
				aria-label={t("book.typed.title")}
				className="grid gap-2 border border-dashed p-3"
			>
				<form.ErrorSummary />
				<form.AppField name="text">
					{(field) => (
						<field.TextAreaField
							label={t("book.typed.label")}
							hint={t("book.typed.hint")}
							maxLength={DRAFT_TEXT_MAX}
							rows={2}
						/>
					)}
				</form.AppField>
				<div className="flex flex-wrap items-center gap-3">
					<form.SubmitButton busy={t("book.typed.reading")}>
						<Sparkles />
						{t("book.typed.fill")}
					</form.SubmitButton>
					<p className="text-muted-foreground text-xs">
						{t("book.typed.byAi")}
					</p>
				</div>
			</form.Form>
		</form.AppForm>
	);
}
