import { signupSlug } from "@space-360/api/inputs";
import { message } from "@space-360/api/messages";
import { useSelector } from "@tanstack/react-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { showServerErrors, stableSchema, useAppForm } from "@/components/form";
import { bookingInTheWay } from "@/features/bookings/availability";
import { bookingQueries } from "@/features/bookings/queries";
import { spaceQueries } from "@/features/spaces/queries";
import { i18n } from "@/i18n";
import { say } from "@/i18n/say";
import {
	formatLibyaTime,
	formatSlot,
	libyaDate,
	libyaDateTime,
} from "@/lib/libya-time";

import { AttendeeList } from "./attendee-list";
import {
	apiFieldNames,
	emptyEvent,
	eventFormSchema,
	toCreateEventInput,
} from "./form-values";
import { useCreateEvent } from "./mutations";
import { eventQueries } from "./queries";

// How long typing has to pause before a check asks the server.
export const CHECK_PAUSE_MS = 400;

const isDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date);

// The event form's logic, with no markup: the values and rules, the two
// checks that ask the server while the organizer types, and the submit.
export function useEventForm(date: string) {
	const queryClient = useQueryClient();
	const spaces = useQuery(spaceQueries.list());
	const halls = useMemo(
		() => spaces.data?.filter((space) => space.kind === "hall"),
		[spaces.data],
	);
	const schema = useMemo(
		() =>
			stableSchema(
				eventFormSchema((id) =>
					halls
						?.flatMap((hall) => hall.layouts)
						.find((layout) => layout.id === id),
				),
			),
		[halls],
	);
	const create = useCreateEvent();

	const form = useAppForm({
		defaultValues: emptyEvent(date),
		validators: { onChange: schema },
		onSubmit: async ({ value, formApi }) => {
			try {
				const event = await create.mutateAsync(toCreateEventInput(value));
				const hall = halls?.find((h) => h.id === event.spaceId);
				toast.success(
					i18n.t("events.held", {
						hall: hall?.name ?? "",
						slot: formatSlot(event.startsAt, event.endsAt),
					}),
				);
				formApi.reset();
			} catch (error) {
				showServerErrors(formApi, error, apiFieldNames);
			}
		},
	});

	// Is the hall free then? Asked of the day's board, the cache the booking
	// page uses too. If the board can't be loaded, the server decides on
	// submit.
	const hallIsFree = async () => {
		const { hall, when } = form.state.values;
		if (!hall.spaceId || !isDate(when.date) || when.to <= when.from) return;
		const slot = {
			startsAt: libyaDateTime(when.date, when.from),
			endsAt: libyaDateTime(when.date, when.to),
		};
		const day = await queryClient
			.fetchQuery(bookingQueries.day(when.date))
			.catch(() => undefined);
		const taken = day && bookingInTheWay(day, hall.spaceId, slot);
		if (!taken) return;
		// A key and its params, worded where it's shown.
		return {
			message: "events.hallBusy",
			params: {
				time: `${formatLibyaTime(taken.startsAt)}–${formatLibyaTime(taken.endsAt)}`,
			},
		};
	};

	// Is the sign-up link free? Only a link that passes the rules is asked
	// about; the schema already says what's wrong with the others.
	const linkIsFree = async ({ value }: { value: string }) => {
		const slug = signupSlug.safeParse(value);
		if (!slug.success) return;
		const answer = await queryClient
			.fetchQuery(eventQueries.slugFree(slug.data))
			.catch(() => undefined);
		if (answer && !answer.free) return message("linkTaken");
	};

	return { form, halls, hallIsFree, linkIsFree };
}

type EventFormApi = ReturnType<typeof useEventForm>["form"];

// Book a hall for an event: the hall and layout, when, how many, an
// optional public sign-up page, and the list of who's coming.
export function EventForm({ date }: { date: string }) {
	const { form, halls, hallIsFree, linkIsFree } = useEventForm(date);
	const { t } = useTranslation();

	return (
		<form.AppForm>
			<form.Form aria-label={t("events.title")} className="grid gap-6">
				<form.ErrorSummary />

				<fieldset className="grid gap-3 sm:grid-cols-2">
					<legend className="mb-1 text-sm font-medium">
						{t("events.hallLegend")}
					</legend>
					<form.AppField
						name="hall.spaceId"
						listeners={{
							// A hall with one layout has it picked already.
							onChange: ({ value }) => {
								const layouts = halls?.find(
									(hall) => hall.id === value,
								)?.layouts;
								form.setFieldValue(
									"hall.layoutId",
									layouts?.length === 1 ? (layouts[0]?.id ?? "") : "",
								);
							},
						}}
					>
						{(field) => (
							<field.SpaceField
								label={t("events.hall")}
								spaces={halls}
								placeholder={t("events.pickHall")}
							/>
						)}
					</form.AppField>
					<LayoutPicker form={form} halls={halls} />
				</fieldset>

				<fieldset className="grid gap-3 sm:grid-cols-3">
					<legend className="mb-1 text-sm font-medium">
						{t("events.whenLegend")}
					</legend>
					<form.AppField name="when.date">
						{(field) => (
							<field.DayField label={t("events.day")} min={libyaDate()} />
						)}
					</form.AppField>
					<form.AppField
						name="when.from"
						validators={{
							onChangeListenTo: ["hall.spaceId", "when.date", "when.to"],
							onChangeAsyncDebounceMs: CHECK_PAUSE_MS,
							onChangeAsync: hallIsFree,
						}}
					>
						{(field) => <field.TimeField label={t("events.from")} />}
					</form.AppField>
					<form.AppField name="when.to">
						{(field) => <field.TimeField label={t("events.to")} />}
					</form.AppField>
					<HallDay form={form} className="sm:col-span-3" />
				</fieldset>

				<Headcount form={form} halls={halls} />

				<fieldset className="grid gap-3">
					<legend className="mb-1 text-sm font-medium">
						{t("events.signupLegend")}
					</legend>
					<form.AppField name="signup.open">
						{(field) => (
							<field.CheckboxField
								label={t("events.open")}
								hint={t("events.openHint")}
							/>
						)}
					</form.AppField>
					<SignupLink form={form} linkIsFree={linkIsFree} />
				</fieldset>

				<AttendeeList form={form} fields={{ attendees: "attendees" }} />

				<div>
					<form.SubmitButton busy={t("events.booking")}>
						{t("events.submit")}
					</form.SubmitButton>
				</div>
			</form.Form>
		</form.AppForm>
	);
}

type Halls = ReturnType<typeof useEventForm>["halls"];

// The chosen hall's layouts. Subscribes to the hall alone.
function LayoutPicker({ form, halls }: { form: EventFormApi; halls: Halls }) {
	const spaceId = useSelector(form.store, (state) => state.values.hall.spaceId);
	const layouts = halls?.find((hall) => hall.id === spaceId)?.layouts;
	const { t } = useTranslation();
	return (
		<form.AppField
			name="hall.layoutId"
			// A refusal about the layout is about this hall's layouts.
			validators={{ onChangeListenTo: ["hall.spaceId"] }}
		>
			{(field) => (
				<field.LayoutField
					label={t("events.layout")}
					layouts={layouts}
					placeholder={
						spaceId ? t("events.pickLayout") : t("events.pickHallFirst")
					}
				/>
			)}
		</form.AppField>
	);
}

// What the hall already has that day, so the organizer can pick a free
// time instead of guessing. Subscribes to the hall and the day alone.
function HallDay({
	form,
	className,
}: {
	form: EventFormApi;
	className?: string;
}) {
	const spaceId = useSelector(form.store, (state) => state.values.hall.spaceId);
	const date = useSelector(form.store, (state) => state.values.when.date);
	const ready = Boolean(spaceId) && isDate(date);
	const day = useQuery({ ...bookingQueries.day(date), enabled: ready });
	const { t } = useTranslation();
	if (!ready) return null;
	const taken = day.data?.filter((booking) => booking.spaceId === spaceId);
	return (
		<p className={`text-muted-foreground text-xs ${className ?? ""}`}>
			{!taken
				? t("events.hallDayLoading")
				: taken.length === 0
					? t("events.hallDayFree")
					: t("events.hallDayBooked", {
							times: taken
								.map(
									(b) =>
										`${formatLibyaTime(b.startsAt)}–${formatLibyaTime(b.endsAt)}`,
								)
								.join(t("form.listSeparator")),
						})}
		</p>
	);
}

// How many people, up to what the chosen layout seats.
function Headcount({ form, halls }: { form: EventFormApi; halls: Halls }) {
	const layoutId = useSelector(
		form.store,
		(state) => state.values.hall.layoutId,
	);
	const layout = halls
		?.flatMap((hall) => hall.layouts)
		.find((l) => l.id === layoutId);
	const { t } = useTranslation();
	return (
		<form.AppField name="headcount">
			{(field) => (
				<field.HeadcountField
					label={t("events.headcount")}
					max={layout?.capacity}
					hint={
						layout
							? say("hallSeats", {
									layout: layout.name,
									count: layout.capacity,
								})
							: undefined
					}
				/>
			)}
		</form.AppField>
	);
}

// The public page's link, while the event is open. Closing it unmounts the
// field, which drops its errors too.
function SignupLink({
	form,
	linkIsFree,
}: {
	form: EventFormApi;
	linkIsFree: ReturnType<typeof useEventForm>["linkIsFree"];
}) {
	const open = useSelector(form.store, (state) => state.values.signup.open);
	const { t } = useTranslation();
	if (!open) return null;
	return (
		<form.AppField
			name="signup.slug"
			validators={{
				onChangeAsyncDebounceMs: CHECK_PAUSE_MS,
				onChangeAsync: linkIsFree,
			}}
		>
			{(field) => (
				<field.TextField
					label={t("events.link")}
					hint={t("events.linkHint")}
					autoComplete="off"
					autoCapitalize="none"
					spellCheck={false}
					dir="ltr"
					className="sm:max-w-sm"
				/>
			)}
		</form.AppField>
	);
}
