import type { InferRouterInputs } from "@orpc/server";
import { attendeeList, signupSlug } from "@space-360/api/inputs";
import { message } from "@space-360/api/messages";
import type { AppRouter } from "@space-360/api/routers/index";
import z from "zod";

import { libyaDateTime } from "@/lib/libya-time";

// Messages are i18n keys, the API's ("hallSeats") or the app's
// ("events.pickHall"), worded where the error is shown.

// What the organizer fills in. Everything is kept as typed (the headcount
// too), so the schema can say what's wrong with it; toCreateEventInput
// turns it into what the API takes.
export type AttendeeValues = { fullName: string; phone: string };

export type EventFormValues = {
	hall: { spaceId: string; layoutId: string };
	when: { date: string; from: string; to: string };
	headcount: string;
	signup: { open: boolean; slug: string };
	attendees: AttendeeValues[];
};

export function emptyEvent(date: string): EventFormValues {
	return {
		hall: { spaceId: "", layoutId: "" },
		when: { date, from: "10:00", to: "12:00" },
		headcount: "",
		signup: { open: false, slug: "" },
		attendees: [],
	};
}

type Layout = { name: string; capacity: number };

// The form's rules: the API's own (signupSlug and attendeeList, shared from
// @space-360/api/inputs), plus the one that needs the venue's data: what
// the chosen layout seats. Cross-field rules run even while other fields
// have errors (`when`), so a submit shows every problem at once.
export function eventFormSchema(layoutOf: (id: string) => Layout | undefined) {
	return z
		.object({
			// The layouts are the hall's, so a layout is asked for once a
			// hall is picked.
			hall: z
				.object({
					spaceId: z.string().min(1, "events.pickHall"),
					layoutId: z.string(),
				})
				.refine((hall) => hall.spaceId === "" || hall.layoutId !== "", {
					message: "events.pickLayout",
					path: ["layoutId"],
				}),
			when: z
				.object({
					date: z.iso.date("events.pickDay"),
					from: z.string(),
					to: z.string(),
				})
				.refine((when) => when.to > when.from, {
					message: message("endBeforeStart"),
					path: ["to"],
					when: ({ value }) => isObject(value),
				}),
			// One message at a time (abort): an empty box isn't also "not a
			// whole number".
			headcount: z
				.string()
				.trim()
				.min(1, { message: "events.howMany", abort: true })
				.regex(/^\d+$/, { message: "events.wholeNumber", abort: true })
				.refine((count) => Number(count) >= 1, "events.atLeastOne"),
			signup: z
				.object({ open: z.boolean(), slug: z.string() })
				.superRefine((signup, ctx) => {
					if (!signup.open) return;
					const slug = signupSlug.safeParse(signup.slug);
					for (const issue of slug.error?.issues ?? []) {
						ctx.addIssue({
							code: "custom",
							message: issue.message,
							path: ["slug"],
						});
					}
				}),
			attendees: attendeeList,
		})
		.superRefine(
			(event, ctx) => {
				const values = event as unknown as Partial<EventFormValues>;
				const count = /^\d+$/.test(values.headcount?.trim() ?? "")
					? Number(values.headcount)
					: undefined;
				const layout = layoutOf(values.hall?.layoutId ?? "");
				if (layout && count !== undefined && count > layout.capacity) {
					ctx.addIssue({
						code: "custom",
						message: message("hallSeats"),
						params: { layout: layout.name, count: layout.capacity },
						path: ["headcount"],
					});
				}
				const listed = Array.isArray(values.attendees)
					? values.attendees.length
					: 0;
				if (count !== undefined && listed > count) {
					ctx.addIssue({
						code: "custom",
						message: "events.listOverHeadcount",
						params: { listed, headcount: count },
						path: ["attendees"],
					});
				}
			},
			{ when: ({ value }) => isObject(value) },
		);
}

const isObject = (value: unknown) =>
	typeof value === "object" && value !== null;

type CreateEventInput = InferRouterInputs<AppRouter>["events"]["create"];

export function toCreateEventInput(values: EventFormValues): CreateEventInput {
	const { date, from, to } = values.when;
	return {
		hall: values.hall,
		when: {
			startsAt: libyaDateTime(date, from),
			endsAt: libyaDateTime(date, to),
		},
		headcount: Number(values.headcount),
		signup: values.signup.open ? { slug: values.signup.slug } : null,
		attendees: values.attendees,
	};
}

// The API's names for this form's fields, for showServerErrors.
export const apiFieldNames = {
	when: "when.from",
	"when.startsAt": "when.from",
	"when.endsAt": "when.to",
	signup: "signup.slug",
};
