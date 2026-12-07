import { Button } from "@space-360/ui/components/button";
import { Input } from "@space-360/ui/components/input";
import { Label } from "@space-360/ui/components/label";
import {
	NativeSelect,
	NativeSelectOptGroup,
	NativeSelectOption,
} from "@space-360/ui/components/native-select";
import { revalidateLogic, useForm, useStore } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { toast } from "sonner";
import z from "zod";

import { groupByFloor } from "@/features/spaces/floors";
import { spaceQueries } from "@/features/spaces/queries";
import { formatLibyaTime, libyaDateTime } from "@/lib/libya-time";
import { describeError } from "@/lib/query-client";

import { useCreateBooking } from "./mutations";

const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/;

const bookingForm = z
	.object({
		spaceId: z.string().min(1, "Pick a space"),
		from: z.string().regex(HH_MM, "Pick a start time"),
		to: z.string().regex(HH_MM, "Pick an end time"),
		headcount: z.string().regex(/^\d*$/, "A whole number"),
		layoutId: z.string(),
	})
	.refine((form) => form.to > form.from, {
		message: "It has to end after it starts",
		path: ["to"],
	});

// Books a slot on the board's day. The page remounts it when the day
// changes (key={date}), so an answer about one day never shows on another.
export function BookingForm({ date }: { date: string }) {
	const spaces = useQuery(spaceQueries.list());
	const create = useCreateBooking();

	const form = useForm({
		defaultValues: {
			spaceId: "",
			from: "09:00",
			to: "10:00",
			headcount: "",
			layoutId: "",
		},
		// Checked on submit, then on every change, so a message goes away as
		// soon as it's fixed. (An onSubmit-only check kept a fixed field's
		// message and blocked the next submit.)
		validationLogic: revalidateLogic(),
		validators: { onDynamic: bookingForm },
		onSubmit: async ({ value, formApi }) => {
			const booking = await create
				.mutateAsync({
					spaceId: value.spaceId,
					startsAt: libyaDateTime(date, value.from),
					endsAt: libyaDateTime(date, value.to),
					headcount: value.headcount ? Number(value.headcount) : undefined,
					layoutId: value.layoutId || undefined,
				})
				// The answer is shown under the form from create.error.
				.catch(() => undefined);
			if (!booking) return;
			const code = spaces.data?.find((s) => s.id === booking.spaceId)?.code;
			toast.success(
				`${code ?? "The space"} is held for you, ${formatLibyaTime(booking.startsAt)}–${formatLibyaTime(booking.endsAt)}`,
			);
			formApi.reset();
		},
	});

	const spaceId = useStore(form.store, (state) => state.values.spaceId);
	const space = spaces.data?.find((s) => s.id === spaceId);

	return (
		<form
			aria-label="Book a slot"
			className="grid gap-3 border p-3"
			onSubmit={(event) => {
				event.preventDefault();
				form.handleSubmit();
			}}
		>
			<div className="flex flex-wrap items-start gap-3">
				<form.Field
					name="spaceId"
					listeners={{
						onChange: () => form.setFieldValue("layoutId", ""),
					}}
				>
					{(field) => (
						<Field
							label="Space"
							name={field.name}
							errors={field.state.meta.errors}
						>
							<NativeSelect
								id={field.name}
								className="w-56"
								value={field.state.value}
								disabled={!spaces.data}
								onChange={(event) => field.handleChange(event.target.value)}
							>
								<NativeSelectOption value="">
									{spaces.data ? "Pick a space" : "Loading spaces…"}
								</NativeSelectOption>
								{groupByFloor(spaces.data ?? []).map(([floor, floorSpaces]) => (
									<NativeSelectOptGroup key={floor} label={floor}>
										{floorSpaces.map((s) => (
											<NativeSelectOption
												key={s.id}
												value={s.id}
												disabled={s.status === "out_of_service"}
											>
												{s.code} · {s.name}
											</NativeSelectOption>
										))}
									</NativeSelectOptGroup>
								))}
							</NativeSelect>
						</Field>
					)}
				</form.Field>

				{(["from", "to"] as const).map((name) => (
					<form.Field key={name} name={name}>
						{(field) => (
							<Field
								label={name === "from" ? "From" : "To"}
								name={field.name}
								errors={field.state.meta.errors}
							>
								<Input
									id={field.name}
									type="time"
									step={900}
									className="w-28"
									value={field.state.value}
									onChange={(event) => field.handleChange(event.target.value)}
								/>
							</Field>
						)}
					</form.Field>
				))}

				{space && space.kind !== "seat" && (
					<form.Field name="headcount">
						{(field) => (
							<Field
								label="People"
								name={field.name}
								errors={field.state.meta.errors}
							>
								<Input
									id={field.name}
									type="number"
									min={1}
									max={space.capacity}
									placeholder={`up to ${space.capacity}`}
									className="w-28"
									value={field.state.value}
									onChange={(event) => field.handleChange(event.target.value)}
								/>
							</Field>
						)}
					</form.Field>
				)}

				{space && space.layouts.length > 0 && (
					<form.Field name="layoutId">
						{(field) => (
							<Field
								label="Layout"
								name={field.name}
								errors={field.state.meta.errors}
							>
								<NativeSelect
									id={field.name}
									className="w-40"
									value={field.state.value}
									onChange={(event) => field.handleChange(event.target.value)}
								>
									<NativeSelectOption value="">Any</NativeSelectOption>
									{space.layouts.map((layout) => (
										<NativeSelectOption key={layout.id} value={layout.id}>
											{layout.name} ({layout.capacity})
										</NativeSelectOption>
									))}
								</NativeSelect>
							</Field>
						)}
					</form.Field>
				)}

				<form.Subscribe selector={(state) => state.isSubmitting}>
					{(isSubmitting) => (
						<Button type="submit" className="mt-5" disabled={isSubmitting}>
							{isSubmitting ? "Booking…" : "Book"}
						</Button>
					)}
				</form.Subscribe>
			</div>

			{create.error && (
				<p role="alert" className="text-destructive text-sm">
					{describeError(create.error)}
				</p>
			)}
		</form>
	);
}

function Field({
	label,
	name,
	errors,
	children,
}: {
	label: string;
	name: string;
	errors: ({ message?: string } | undefined)[];
	children: ReactNode;
}) {
	return (
		<div className="grid gap-1">
			<Label htmlFor={name}>{label}</Label>
			{children}
			{errors.map((error) => (
				<p key={error?.message} className="text-destructive text-xs">
					{error?.message}
				</p>
			))}
		</div>
	);
}
