import { useSelector } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { toast } from "sonner";

import { showServerErrors, stableSchema, useAppForm } from "@/components/form";
import { type Space, spaceQueries } from "@/features/spaces/queries";
import { formatLibyaTime } from "@/lib/libya-time";

import {
	bookingFormSchema,
	capacityOf,
	emptyBooking,
	takesHeadcount,
	toCreateBookingInput,
} from "./form-values";
import { useCreateBooking } from "./mutations";

// The booking form's logic, with no markup. The server decides whether the
// slot is free; its 409 shows in the form's error summary.
export function useBookingForm(date: string) {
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
		defaultValues: emptyBooking(),
		validators: { onChange: schema },
		onSubmit: async ({ value, formApi }) => {
			const space = spaces.data?.find((s) => s.id === value.spaceId);
			try {
				const booking = await create.mutateAsync(
					toCreateBookingInput(value, date, space),
				);
				toast.success(
					`${space?.code ?? "The space"} is held for you, ${formatLibyaTime(booking.startsAt)}–${formatLibyaTime(booking.endsAt)}`,
				);
				formApi.reset();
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
export function BookingForm({ date }: { date: string }) {
	const { form, spaces } = useBookingForm(date);

	return (
		<form.AppForm>
			<form.Form aria-label="Book a slot" className="grid gap-3 border p-3">
				<form.ErrorSummary />
				<div className="flex flex-wrap items-start gap-3">
					<form.AppField
						name="spaceId"
						// The layouts are the space's.
						listeners={{ onChange: () => form.setFieldValue("layoutId", "") }}
					>
						{(field) => (
							<field.SpaceField
								label="Space"
								spaces={spaces}
								placeholder="Pick a space"
								className="w-56"
							/>
						)}
					</form.AppField>
					<form.AppField name="from">
						{(field) => <field.TimeField label="From" className="w-28" />}
					</form.AppField>
					<form.AppField name="to">
						{(field) => <field.TimeField label="To" className="w-28" />}
					</form.AppField>
					<SpaceDetails form={form} spaces={spaces} />
					<form.SubmitButton busy="Booking…" className="mt-5">
						Book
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
	const space = spaces?.find((s) => s.id === spaceId);
	if (!space) return null;
	const capacity = capacityOf(space, layoutId);
	return (
		<>
			{takesHeadcount(space) && (
				<form.AppField name="headcount">
					{(field) => (
						<field.HeadcountField
							label="People"
							max={capacity}
							hint={`Optional, up to ${capacity}`}
						/>
					)}
				</form.AppField>
			)}
			{space.layouts.length > 0 && (
				<form.AppField name="layoutId">
					{(field) => (
						<field.LayoutField
							label="Layout"
							layouts={space.layouts}
							placeholder="Any"
							className="w-40"
						/>
					)}
				</form.AppField>
			)}
		</>
	);
}
