import { Button } from "@space-360/ui/components/button";
import { Textarea } from "@space-360/ui/components/textarea";
import { Plus, X } from "lucide-react";
import { useId, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";

import { withFieldGroup } from "@/components/form";
import { fieldId } from "@/components/form/errors";

import type { AttendeeValues } from "./form-values";
import { parseAttendees } from "./parse-attendees";

const nobody: AttendeeValues = { fullName: "", phone: "" };

// One person on the list. A field group, so it works at any path that
// holds a name and a phone: attendees[3] here.
export const AttendeeRow = withFieldGroup({
	defaultValues: nobody,
	props: { index: 0, onRemove: () => {} },
	render: function AttendeeRow({ group, index, onRemove }) {
		const { t } = useTranslation();
		return (
			<fieldset className="grid grid-cols-[1.5rem_1fr_1fr_auto] items-start gap-2">
				<legend className="sr-only">
					{t("attendees.person", { number: index + 1 })}
				</legend>
				<span
					aria-hidden
					className="text-muted-foreground pt-6 text-end text-xs"
				>
					{index + 1}
				</span>
				<group.AppField name="fullName">
					{(field) => (
						<field.TextField
							label={t("attendees.fullName")}
							autoComplete="off"
						/>
					)}
				</group.AppField>
				<group.AppField name="phone">
					{(field) => <field.PhoneField label={t("attendees.phone")} />}
				</group.AppField>
				<Button
					type="button"
					variant="ghost"
					size="icon"
					className="mt-5"
					aria-label={t("attendees.remove", { number: index + 1 })}
					onClick={onRemove}
				>
					<X />
				</Button>
			</fieldset>
		);
	},
});

// The organizer's list: add people one by one or paste a list from a
// spreadsheet. The list re-renders only when people are added or removed;
// typing in a row re-renders that row's field alone.
export const AttendeeList = withFieldGroup({
	defaultValues: { attendees: [] as AttendeeValues[] },
	render: function AttendeeList({ group }) {
		const [said, say] = useState("");
		const [pasting, setPasting] = useState(false);
		const [pasted, setPasted] = useState("");
		const pasteId = useId();
		const { t } = useTranslation();
		const formId = group.form.formId;
		const focusPerson = (index: number) =>
			document
				.getElementById(fieldId(formId, `attendees[${index}].fullName`))
				?.focus();

		return (
			<group.AppField name="attendees" mode="array">
				{(list) => {
					const people = list.state.value;
					const listId = fieldId(formId, list.name);

					const add = () => {
						// Rendered now, so the new row's name box can take focus.
						flushSync(() => list.pushValue({ ...nobody }));
						focusPerson(people.length);
					};
					const remove = (index: number) => {
						flushSync(() => list.removeValue(index));
						const left = list.state.value.length;
						if (left === 0) document.getElementById(`${listId}-add`)?.focus();
						else focusPerson(Math.min(index, left - 1));
						say(t("attendees.removed", { number: index + 1, left }));
					};
					const addPasted = () => {
						const found = parseAttendees(pasted);
						if (found.length === 0) {
							say(t("attendees.noneFound"));
							return;
						}
						const first = people.length;
						flushSync(() => {
							// One validation for the whole paste, not one per person.
							for (const [index, person] of found.entries()) {
								list.pushValue(person, {
									dontValidate: index < found.length - 1,
								});
							}
						});
						// Pasted rows count as filled in: their problems show now,
						// not after the organizer visits each one.
						for (let index = first; index < first + found.length; index++) {
							for (const part of ["fullName", "phone"]) {
								const name = `attendees[${index}].${part}` as const;
								group.form.setFieldMeta(name, (meta) =>
									meta ? { ...meta, isBlurred: true } : meta,
								);
							}
						}
						setPasted("");
						setPasting(false);
						focusPerson(first);
						say(t("attendees.added", { count: found.length }));
					};

					return (
						<list.ListField
							legend={t("attendees.legend")}
							hint={t("attendees.hint")}
						>
							{people.length > 0 && (
								<div className="grid gap-2">
									{people.map((_, index) => (
										<AttendeeRow
											// Rows are positions in the list; a removed row's
											// values and errors shift up with it.
											key={index}
											form={group}
											fields={`attendees[${index}]`}
											index={index}
											onRemove={() => remove(index)}
										/>
									))}
								</div>
							)}

							<div className="flex flex-wrap gap-2">
								<Button
									id={`${listId}-add`}
									type="button"
									variant="outline"
									size="sm"
									onClick={add}
								>
									<Plus /> {t("attendees.add")}
								</Button>
								<Button
									type="button"
									variant="outline"
									size="sm"
									aria-expanded={pasting}
									aria-controls={pasteId}
									onClick={() => setPasting((open) => !open)}
								>
									{t("attendees.paste")}
								</Button>
							</div>

							{pasting && (
								<div id={pasteId} className="grid gap-2">
									<label
										htmlFor={`${pasteId}-text`}
										className="text-xs font-medium"
									>
										{t("attendees.pasteLabel")}
									</label>
									<Textarea
										id={`${pasteId}-text`}
										rows={5}
										value={pasted}
										placeholder={t("attendees.pasteExample")}
										onChange={(event) => setPasted(event.target.value)}
									/>
									<div>
										<Button type="button" size="sm" onClick={addPasted}>
											{t("attendees.addPasted")}
										</Button>
									</div>
								</div>
							)}

							<p role="status" className="sr-only">
								{said}
							</p>
						</list.ListField>
					);
				}}
			</group.AppField>
		);
	},
});
