import { useSelector } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { showServerErrors, stableSchema, useAppForm } from "@/components/form";
import { FloorMap } from "@/features/spaces/floor-map";
import { slotOf } from "@/features/spaces/map-state";
import { type Space, spaceQueries } from "@/features/spaces/queries";
import { i18n } from "@/i18n";
import { formatLibyaTime } from "@/lib/libya-time";

import {
	type BookingFormValues,
	bookingFormSchema,
	capacityOf,
	emptyBooking,
	takesHeadcount,
	toCreateBookingInput,
} from "./form-values";
import { useCreateBooking } from "./mutations";
import { bookingQueries } from "./queries";

// The booking form's logic, with no markup. The server decides whether the
// slot is free; its 409 shows in the form's error summary.
export function useBookingForm(
	date: string,
	{
		initial,
		onBooked,
	}: { initial?: BookingFormValues; onBooked?: () => void } = {},
) {
	const spaces = useQuery(spaceQueries.list());
	const create = useCreateBooking();
	const schema = useMemo(
		() =>
			stableSchema(
				bookingFormSchema((id) =>
					spaces.data?.find((space) => space.id === id),
				),
			),
		[spaces.data],
	);

	const form = useAppForm({
		defaultValues: initial ?? emptyBooking(),
		validators: { onChange: schema },
		onSubmit: async ({ value, formApi }) => {
			const space = spaces.data?.find((s) => s.id === value.spaceId);
			try {
				const booking = await create.mutateAsync(
					toCreateBookingInput(value, date, space),
				);
				toast.success(
					i18n.t("book.held", {
						space: space?.code ?? "",
						time: `${formatLibyaTime(booking.startsAt)}–${formatLibyaTime(booking.endsAt)}`,
					}),
				);
				formApi.reset();
				onBooked?.();
			} catch (error) {
				showServerErrors(formApi, error);
			}
		},
	});

	return { form, spaces: spaces.data };
}

type BookingFormApi = ReturnType<typeof useBookingForm>["form"];

// Books a slot on the board's day. The page remounts it when the day
// changes (key={date}), so an answer about one day never shows on another.
// initial starts it from a typed booking's draft.
export function BookingForm({
	date,
	initial,
	onBooked,
}: {
	date: string;
	initial?: BookingFormValues;
	onBooked?: () => void;
}) {
	const { form, spaces } = useBookingForm(date, { initial, onBooked });
	const { t } = useTranslation();

	return (
		<form.AppForm>
			<form.Form
				aria-label={t("book.formLabel")}
				className="grid gap-3 border p-3"
			>
				<form.ErrorSummary />
				<MapPicker form={form} spaces={spaces} date={date} />
				<div className="flex flex-wrap items-start gap-3">
					<form.AppField
						name="spaceId"
						// The layouts are the space's.
						listeners={{ onChange: () => form.setFieldValue("layoutId", "") }}
					>
						{(field) => (
							<field.SpaceField
								label={t("book.space")}
								spaces={spaces}
								placeholder={t("book.pickSpace")}
								className="w-56"
							/>
						)}
					</form.AppField>
					<form.AppField name="from">
						{(field) => (
							<field.TimeField label={t("book.from")} className="w-28" />
						)}
					</form.AppField>
					<form.AppField name="to">
						{(field) => (
							<field.TimeField label={t("book.to")} className="w-28" />
						)}
					</form.AppField>
					<SpaceDetails form={form} spaces={spaces} />
					<form.SubmitButton busy={t("book.booking")} className="mt-5">
						{t("book.submit")}
					</form.SubmitButton>
				</div>
			</form.Form>
		</form.AppForm>
	);
}

// The chosen space's own fields: how many people (not for a seat) and its
// layouts. Subscribes to the space and the layout alone.
function SpaceDetails({
	form,
	spaces,
}: {
	form: BookingFormApi;
	spaces: Space[] | undefined;
}) {
	const spaceId = useSelector(form.store, (state) => state.values.spaceId);
	const layoutId = useSelector(form.store, (state) => state.values.layoutId);
	const { t } = useTranslation();
	const space = spaces?.find((s) => s.id === spaceId);
	if (!space) return null;
	const capacity = capacityOf(space, layoutId);
	return (
		<>
			{takesHeadcount(space) && (
				<form.AppField name="headcount">
					{(field) => (
						<field.HeadcountField
							label={t("book.people")}
							max={capacity}
							hint={t("book.upTo", { max: capacity })}
						/>
					)}
				</form.AppField>
			)}
			{space.layouts.length > 0 && (
				<form.AppField name="layoutId">
					{(field) => (
						<field.LayoutField
							label={t("book.layout")}
							layouts={space.layouts}
							placeholder={t("book.anyLayout")}
							className="w-40"
						/>
					)}
				</form.AppField>
			)}
		</>
	);
}

// The floor map, for choosing the space. It shows the places free or taken
// for the hours in the form (the whole day while they're missing), and a
// tap chooses the place in the form, keeping the hours already typed.
function MapPicker({
	form,
	spaces,
	date,
}: {
	form: BookingFormApi;
	spaces: Space[] | undefined;
	date: string;
}) {
	const spaceId = useSelector(form.store, (state) => state.values.spaceId);
	const from = useSelector(form.store, (state) => state.values.from);
	const to = useSelector(form.store, (state) => state.values.to);
	const day = useQuery(bookingQueries.day(date));
	if (!spaces || !day.data) return null;
	return (
		<FloorMap
			spaces={spaces}
			day={day.data}
			slot={slotOf(date, from, to)}
			selectedId={spaceId}
			onPick={(space) => {
				if (space.id === spaceId) return;
				form.setFieldValue("spaceId", space.id);
				// The layouts are the space's, as when the list is used.
				form.setFieldValue("layoutId", "");
			}}
		/>
	);
}
