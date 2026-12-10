import { latinDigits } from "@space-360/api/inputs";
import { Button } from "@space-360/ui/components/button";
import { Checkbox } from "@space-360/ui/components/checkbox";
import { Input } from "@space-360/ui/components/input";
import {
	NativeSelect,
	NativeSelectOptGroup,
	NativeSelectOption,
} from "@space-360/ui/components/native-select";
import { Textarea } from "@space-360/ui/components/textarea";
import { cn } from "@space-360/ui/lib/utils";
import { Minus, Plus } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { groupByFloor } from "@/features/spaces/floors";
import type { Space } from "@/features/spaces/queries";
import { formatLibyanMobile } from "@/lib/phone";

import { FieldErrors, FieldShell, type ShellProps } from "./field-shell";
import { useFieldControl } from "./use-field-control";

// The controls a form renders with field.<Control>: each one is a native
// element with its label, hint and errors wired by FieldShell, and a value
// shape that fits the venue (quarter hours, spaces by floor, Libyan
// mobiles). They know nothing about which form they're in.

type InputProps = Omit<
	ComponentProps<"input">,
	"id" | "name" | "value" | "onChange" | "onBlur" | "className"
>;

export function TextField({
	label,
	hint,
	className,
	...input
}: ShellProps & InputProps) {
	const control = useFieldControl<string>();
	return (
		<FieldShell
			control={control}
			label={label}
			hint={hint}
			className={className}
		>
			<Input
				{...input}
				{...control.controlProps(Boolean(hint))}
				value={control.value}
				onChange={(event) => control.change(event.target.value)}
			/>
		</FieldShell>
	);
}

// Longer text, such as a note. With maxLength it counts down the
// characters left, and stops there.
export function TextAreaField({
	label,
	hint,
	className,
	maxLength,
	...textarea
}: ShellProps &
	Omit<
		ComponentProps<"textarea">,
		"id" | "name" | "value" | "onChange" | "onBlur" | "className"
	>) {
	const control = useFieldControl<string>();
	const { t } = useTranslation();
	return (
		<FieldShell
			control={control}
			label={label}
			hint={
				maxLength === undefined ? (
					hint
				) : (
					<>
						{hint}
						{hint && " "}
						{t("form.charactersLeft", {
							count: maxLength - control.value.length,
						})}
					</>
				)
			}
			className={className}
		>
			<Textarea
				{...textarea}
				{...control.controlProps(Boolean(hint) || maxLength !== undefined)}
				maxLength={maxLength}
				value={control.value}
				onChange={(event) => control.change(event.target.value)}
			/>
		</FieldShell>
	);
}

export type Choice = { value: string; label: string; disabled?: boolean };

// One of a short list. Until the list loads it says so and can't be used.
export function SelectField({
	label,
	hint,
	className,
	choices,
	placeholder,
	loading,
}: ShellProps & {
	choices: Choice[] | undefined;
	placeholder: string;
	loading: string;
}) {
	const control = useFieldControl<string>();
	return (
		<FieldShell
			control={control}
			label={label}
			hint={hint}
			className={className}
		>
			<NativeSelect
				{...control.controlProps(Boolean(hint))}
				className="w-full"
				value={control.value}
				disabled={!choices}
				onChange={(event) => control.change(event.target.value)}
			>
				<NativeSelectOption value="" disabled>
					{choices ? placeholder : loading}
				</NativeSelectOption>
				{choices?.map((choice) => (
					<NativeSelectOption
						key={choice.value}
						value={choice.value}
						disabled={choice.disabled}
					>
						{choice.label}
					</NativeSelectOption>
				))}
			</NativeSelect>
		</FieldShell>
	);
}

// Typed any of the usual ways; on leaving the field it's rewritten as
// "091 234 5678", so the person sees the number was understood.
export function PhoneField({ label, hint, className }: ShellProps) {
	const control = useFieldControl<string>();
	return (
		<FieldShell
			control={control}
			label={label}
			hint={hint}
			className={className}
		>
			<Input
				{...control.controlProps(Boolean(hint))}
				type="tel"
				inputMode="tel"
				autoComplete="tel"
				dir="ltr"
				placeholder="091 234 5678"
				value={control.value}
				onChange={(event) => control.change(event.target.value)}
				onBlur={() => {
					const tidy = formatLibyanMobile(control.value);
					if (tidy && tidy !== control.value) control.change(tidy);
					control.blur();
				}}
			/>
		</FieldShell>
	);
}

// Spaces grouped by floor; one out of service is listed but can't be picked.
export function SpaceField({
	label,
	hint,
	className,
	spaces,
	placeholder,
}: ShellProps & { spaces: Space[] | undefined; placeholder: string }) {
	const control = useFieldControl<string>();
	const { t } = useTranslation();
	return (
		<FieldShell
			control={control}
			label={label}
			hint={hint}
			className={className}
		>
			<NativeSelect
				{...control.controlProps(Boolean(hint))}
				className="w-full"
				value={control.value}
				disabled={!spaces}
				onChange={(event) => control.change(event.target.value)}
			>
				<NativeSelectOption value="" disabled>
					{spaces ? placeholder : t("form.loadingSpaces")}
				</NativeSelectOption>
				{groupByFloor(spaces ?? []).map(([floor, floorSpaces]) => (
					<NativeSelectOptGroup key={floor} label={floor}>
						{floorSpaces.map((space) => {
							const closed = space.status === "out_of_service";
							return (
								<NativeSelectOption
									key={space.id}
									value={space.id}
									disabled={closed}
								>
									{closed
										? t("form.outOfService", {
												space: `${space.code} · ${space.name}`,
											})
										: `${space.code} · ${space.name}`}
								</NativeSelectOption>
							);
						})}
					</NativeSelectOptGroup>
				))}
			</NativeSelect>
		</FieldShell>
	);
}

type Layout = Space["layouts"][number];

// A space's layouts with what each seats. Empty until a space is picked.
export function LayoutField({
	label,
	hint,
	className,
	layouts,
	placeholder,
}: ShellProps & { layouts: Layout[] | undefined; placeholder?: string }) {
	const control = useFieldControl<string>();
	const { t } = useTranslation();
	return (
		<FieldShell
			control={control}
			label={label}
			hint={hint}
			className={className}
		>
			<NativeSelect
				{...control.controlProps(Boolean(hint))}
				className="w-full"
				value={control.value}
				disabled={!layouts?.length}
				onChange={(event) => control.change(event.target.value)}
			>
				<NativeSelectOption value="">
					{placeholder ?? t("form.pickLayout")}
				</NativeSelectOption>
				{layouts?.map((layout) => (
					<NativeSelectOption key={layout.id} value={layout.id}>
						{t("form.layoutSeats", {
							layout: layout.name,
							count: layout.capacity,
						})}
					</NativeSelectOption>
				))}
			</NativeSelect>
		</FieldShell>
	);
}

export function DayField({
	label,
	hint,
	className,
	min,
}: ShellProps & { min?: string }) {
	const control = useFieldControl<string>();
	return (
		<FieldShell
			control={control}
			label={label}
			hint={hint}
			className={className}
		>
			<Input
				{...control.controlProps(Boolean(hint))}
				type="date"
				min={min}
				value={control.value}
				onChange={(event) => control.change(event.target.value)}
			/>
		</FieldShell>
	);
}

// The venue books in quarter hours, so the choice is a list of them rather
// than a free time box that would take 09:07.
const QUARTER_HOURS = Array.from({ length: 96 }, (_, index) => {
	const hours = String(Math.floor(index / 4)).padStart(2, "0");
	const minutes = String((index % 4) * 15).padStart(2, "0");
	return `${hours}:${minutes}`;
});

export function TimeField({ label, hint, className }: ShellProps) {
	const control = useFieldControl<string>();
	return (
		<FieldShell
			control={control}
			label={label}
			hint={hint}
			className={className}
		>
			<NativeSelect
				{...control.controlProps(Boolean(hint))}
				className="w-full"
				value={control.value}
				onChange={(event) => control.change(event.target.value)}
			>
				{/* Empty until a time is chosen; it can't be picked back. */}
				{control.value === "" && (
					<NativeSelectOption value="" disabled>
						--:--
					</NativeSelectOption>
				)}
				{QUARTER_HOURS.map((time) => (
					<NativeSelectOption key={time} value={time}>
						{time}
					</NativeSelectOption>
				))}
			</NativeSelect>
		</FieldShell>
	);
}

// A count typed or stepped, never past `max` (what the layout seats). The
// value stays the typed text, so the schema can say what's wrong with it.
// The buttons use aria-disabled, so focus stays on them at the ends.
export function HeadcountField({
	label,
	hint,
	className,
	max,
}: ShellProps & { max?: number }) {
	const control = useFieldControl<string>();
	const { t } = useTranslation();
	const count = /^\d+$/.test(control.value) ? Number(control.value) : 0;
	const atLeast = count <= 1;
	const atMost = max !== undefined && count >= max;
	const step = (by: number) => {
		const next = Math.max(
			1,
			Math.min(max ?? Number.POSITIVE_INFINITY, count + by),
		);
		control.change(String(next));
		// A step is a finished edit, so its answer shows straight away.
		control.blur();
	};
	return (
		<FieldShell
			control={control}
			label={label}
			hint={hint}
			className={className}
		>
			<div className="flex">
				<Button
					type="button"
					variant="outline"
					size="icon"
					aria-label={t("form.oneFewer")}
					aria-controls={control.id}
					aria-disabled={atLeast || undefined}
					className={cn(atLeast && "opacity-50")}
					onClick={() => !atLeast && step(-1)}
				>
					<Minus />
				</Button>
				<Input
					{...control.controlProps(Boolean(hint))}
					inputMode="numeric"
					autoComplete="off"
					className="w-16 text-center"
					value={control.value}
					// "٤٠" from an Arabic keyboard shows, and counts, as 40.
					onChange={(event) => control.change(latinDigits(event.target.value))}
				/>
				<Button
					type="button"
					variant="outline"
					size="icon"
					aria-label={t("form.oneMore")}
					aria-controls={control.id}
					aria-disabled={atMost || undefined}
					className={cn(atMost && "opacity-50")}
					onClick={() => !atMost && step(1)}
				>
					<Plus />
				</Button>
			</div>
		</FieldShell>
	);
}

// A list of things, such as the people at an event: a fieldset named by
// its legend, with the list's own errors ("More people on the list than the
// headcount") under it. The error summary can focus it.
export function ListField({
	legend,
	hint,
	className,
	children,
}: {
	legend: ReactNode;
	hint?: ReactNode;
	className?: string;
	children: ReactNode;
}) {
	const control = useFieldControl<unknown[]>();
	const describedBy = [
		hint && control.ids.hint,
		control.invalid && control.ids.errors,
	]
		.filter(Boolean)
		.join(" ");
	return (
		<fieldset
			id={control.id}
			tabIndex={-1}
			aria-describedby={describedBy || undefined}
			className={cn("grid gap-3 outline-none", className)}
		>
			<legend className="mb-1 text-sm font-medium">{legend}</legend>
			{hint && (
				<p id={control.ids.hint} className="text-muted-foreground text-xs">
					{hint}
				</p>
			)}
			{children}
			<FieldErrors control={control} />
		</fieldset>
	);
}

export function CheckboxField({ label, hint, className }: ShellProps) {
	const control = useFieldControl<boolean>();
	return (
		<div className={cn("grid gap-1", className)}>
			<label className="flex items-center gap-2 text-xs font-medium">
				<Checkbox
					{...control.controlProps(Boolean(hint))}
					checked={control.value}
					onCheckedChange={(checked) => control.change(checked)}
				/>
				{label}
			</label>
			{hint && (
				<p id={control.ids.hint} className="text-muted-foreground text-xs">
					{hint}
				</p>
			)}
			<FieldErrors control={control} />
		</div>
	);
}
