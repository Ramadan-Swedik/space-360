import { expect, test } from "bun:test";

import { sayIssue } from "@/i18n/say";

import {
	type EventFormValues,
	emptyEvent,
	eventFormSchema,
	toCreateEventInput,
} from "./form-values";

const theatre = { name: "theatre", capacity: 64 };
const schema = eventFormSchema((id) =>
	id === "theatre" ? theatre : undefined,
);

const event = (change: Partial<EventFormValues> = {}): EventFormValues => ({
	...emptyEvent("2026-12-09"),
	hall: { spaceId: "hall", layoutId: "theatre" },
	headcount: "40",
	...change,
});

// "path: message" for each problem, the way the form puts them on fields.
function problems(values: EventFormValues) {
	const result = schema.safeParse(values);
	return (result.error?.issues ?? []).map(
		(issue) => `${issue.path.join(".")}: ${sayIssue(issue)}`,
	);
}

test("a complete event has no problems", () => {
	expect(problems(event())).toEqual([]);
	expect(
		problems(
			event({
				signup: { open: true, slug: "Tanmia-Open-Day" },
				attendees: [{ fullName: "Salma Ali", phone: "091 234 5678" }],
			}),
		),
	).toEqual([]);
});

test("an empty form says what each field needs", () => {
	expect(problems(emptyEvent("2026-12-09"))).toEqual([
		"hall.spaceId: Pick a hall",
		"headcount: How many people are coming?",
	]);
});

test("the layout is asked for once there's a hall to have one", () => {
	expect(problems(event({ hall: { spaceId: "hall", layoutId: "" } }))).toEqual([
		"hall.layoutId: Pick a layout",
	]);
});

test("every problem at once, nested and on the list's rows", () => {
	expect(
		problems(
			event({
				when: { date: "2026-12-09", from: "12:00", to: "10:00" },
				headcount: "2",
				signup: { open: true, slug: "no" },
				attendees: [
					{ fullName: "Salma Ali", phone: "091 234 5678" },
					{ fullName: "O", phone: "0912345678" },
					{ fullName: "Huda Mansour", phone: "081 234" },
				],
			}),
		),
	).toEqual([
		"when.to: It has to end after it starts",
		"signup.slug: At least 3 characters",
		"attendees.1.fullName: Write the full name",
		"attendees.2.phone: A Libyan mobile number, like 091 234 5678",
		"attendees.1.phone: Already on the list (person 1)",
		"attendees: More people on the list (3) than the headcount (2)",
	]);
});

test("the headcount fits what the chosen layout seats", () => {
	expect(problems(event({ headcount: "65" }))).toEqual([
		"headcount: Set as theatre, the hall seats 64",
	]);
	expect(problems(event({ headcount: "64" }))).toEqual([]);
	expect(problems(event({ headcount: "forty" }))).toEqual([
		"headcount: A whole number of people",
	]);
});

test("a closed event's link isn't checked", () => {
	expect(problems(event({ signup: { open: false, slug: "x" } }))).toEqual([]);
});

test("what the API gets: Libya times, a number, a link only when open", () => {
	const input = toCreateEventInput(
		event({
			when: { date: "2026-12-09", from: "18:00", to: "21:30" },
			signup: { open: false, slug: "left-over" },
		}),
	);
	expect(input.when).toEqual({
		startsAt: new Date("2026-12-09T16:00:00Z"),
		endsAt: new Date("2026-12-09T19:30:00Z"),
	});
	expect(input.headcount).toBe(40);
	expect(input.signup).toBeNull();
	expect(
		toCreateEventInput(
			event({ signup: { open: true, slug: "tanmia-open-day" } }),
		).signup,
	).toEqual({ slug: "tanmia-open-day" });
});
