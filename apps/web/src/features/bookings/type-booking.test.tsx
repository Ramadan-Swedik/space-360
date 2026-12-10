import { beforeEach, expect, mock, test } from "bun:test";
import { refusal } from "@space-360/api/field-error";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { setLanguage } from "@/i18n";
import { fakeServer } from "@/test/fake-server";

mock.module("@/env", () => ({
	ENV: { VITE_SERVER_URL: "http://localhost:3000" },
}));
const toasts: string[] = [];
mock.module("sonner", () => ({
	toast: {
		success: (message: string) => toasts.push(message),
		error: (message: string) => toasts.push(message),
	},
}));

const { BookByTyping } = await import("./type-booking");
const { createQueryClient } = await import("@/lib/query-client");

// Book by typing: a sentence fills the form, the person books. The model
// is the fake server's bookings.draft: these tests never call one.

const floor = { name: "Roof", level: 3 };
const room = {
	id: "0193b5c0-0000-7000-8000-000000000031",
	code: "M-01",
	kind: "meeting_room",
	name: "Roof meeting room",
	capacity: 14,
	status: "available",
	floor,
	layouts: [],
};
const seat = {
	...room,
	id: "0193b5c0-0000-7000-8000-000000000020",
	code: "S-20",
	kind: "seat",
	name: "Seat 20",
	capacity: 1,
};

type Answer = {
	spaceId: string | null;
	openArea: boolean;
	date: string | null;
	start: string | null;
	end: string | null;
	people: number | null;
};
const answer = (fields: Partial<Answer>): Answer => ({
	spaceId: null,
	openArea: false,
	date: null,
	start: null,
	end: null,
	people: null,
	...fields,
});

let reads: () => Answer;
let api: ReturnType<typeof fakeServer>;
let days: string[];

beforeEach(() => {
	toasts.length = 0;
	days = [];
	reads = () => answer({});
	api = fakeServer({
		spaces: { list: () => [seat, room] },
		bookings: {
			draft: () => reads(),
			create: (input: Record<string, unknown>) => ({
				id: "0193b5c0-0000-7000-8000-0000000000b2",
				status: "held",
				...input,
			}),
			day: () => [],
			mine: () => [],
		},
	});
	globalThis.fetch = api.fetch;
});

function renderBox(date = "2026-12-09") {
	const user = userEvent.setup();
	render(
		<QueryClientProvider client={createQueryClient()}>
			<BookByTyping date={date} onDay={(day) => days.push(day)} />
		</QueryClientProvider>,
	);
	return user;
}

// The errors shown under a field.
function errorsOf(label: string) {
	const control = screen.getByLabelText(label);
	const box = document.getElementById(`${control.id}-errors`);
	return box ? [...box.children].map((line) => line.textContent) : [];
}

const shown = (label: string) =>
	(screen.getByLabelText(label) as HTMLInputElement | HTMLSelectElement).value;

async function type(user: ReturnType<typeof renderBox>, sentence: string) {
	await screen.findByRole("option", { name: /^M-01/ });
	await user.type(screen.getByLabelText("Type your booking"), sentence);
	await user.click(screen.getByRole("button", { name: "Fill the form" }));
}

test("a sentence fills the form, and nothing is booked until Book is pressed", async () => {
	reads = () =>
		answer({
			spaceId: room.id,
			date: "2026-12-09",
			start: "10:00",
			end: "12:00",
			people: 8,
		});
	const user = renderBox();
	await type(user, "Roof room for 8 today 10 to 12");

	await screen.findByText(
		"Check the form below, then press Book. Nothing is booked yet.",
	);
	expect(shown("Space")).toBe(room.id);
	expect(shown("From")).toBe("10:00");
	expect(shown("To")).toBe("12:00");
	expect(shown("People")).toBe("8");
	expect(api.inputsTo("bookings.draft")).toEqual([
		{ text: "Roof room for 8 today 10 to 12" },
	]);
	expect(api.inputsTo("bookings.create")).toEqual([]);
	expect(days).toEqual([]);

	await user.click(screen.getByRole("button", { name: "Book" }));
	await waitFor(() => expect(api.inputsTo("bookings.create")).toHaveLength(1));
	expect(api.inputsTo("bookings.create")[0]).toMatchObject({
		spaceId: room.id,
		startsAt: new Date("2026-12-09T08:00:00Z"),
		endsAt: new Date("2026-12-09T10:00:00Z"),
		headcount: 8,
	});
	// Booked: the draft is gone and the form starts over.
	await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
	expect(shown("Space")).toBe("");
});

test("a draft for another day moves the page to that day", async () => {
	reads = () =>
		answer({
			spaceId: room.id,
			date: "2026-12-15",
			start: "10:00",
			end: "12:00",
		});
	const user = renderBox();
	await type(user, "Room next Tuesday 10 to 12");
	await waitFor(() => expect(days).toEqual(["2026-12-15"]));
});

test("what the sentence left out stays empty, is listed, and must be chosen", async () => {
	reads = () =>
		answer({ openArea: true, date: null, start: "14:00", people: 2 });
	const user = renderBox();
	await type(user, "Hot desk for two, 2pm till closing");

	const status = await screen.findByRole("status");
	expect(
		[...status.querySelectorAll("li")].map((item) => item.textContent),
	).toEqual([
		"which desk: pick a free one on the board",
		"the day: the form is for Wednesday 9 December",
		"the end time",
		"a desk for each person: each one is booked on its own",
	]);
	expect(shown("Space")).toBe("");
	expect(shown("From")).toBe("14:00");
	expect(shown("To")).toBe("");

	await user.selectOptions(screen.getByLabelText("Space"), seat.id);
	await user.click(screen.getByRole("button", { name: "Book" }));
	await waitFor(() => expect(errorsOf("To")).toEqual(["Pick an end time"]));
	expect(api.inputsTo("bookings.create")).toEqual([]);
});

test("drafting off on the server: said on the box, in Arabic too, and the form still works", async () => {
	reads = () => {
		throw refusal("SERVICE_UNAVAILABLE", "draftingOff");
	};
	const user = renderBox();
	await type(user, "Room tomorrow");
	await screen.findByText(
		"Typing a booking is off on this server. Fill in the form instead.",
		{ selector: "a, p, li" },
	);
	await setLanguage("ar");
	await screen.findByText(
		"كتابة الحجز متوقفة على هذا الخادم. املأ النموذج بدلًا منها.",
		{ selector: "a, p, li" },
	);
	// The booking form is still there to fill by hand.
	expect(screen.getByRole("form", { name: "احجز موعدًا" })).toBeTruthy();
});

test("too slow: its own message, and the sentence stays to try again", async () => {
	reads = () => {
		throw refusal("SERVICE_UNAVAILABLE", "draftTooSlow");
	};
	const user = renderBox();
	await type(user, "Room tomorrow");
	await screen.findByText(
		"That took too long. Try again, or fill in the form.",
		{
			selector: "a, p, li",
		},
	);
	expect(shown("Type your booking")).toBe("Room tomorrow");
});

test("an empty sentence isn't sent", async () => {
	const user = renderBox();
	await screen.findByRole("option", { name: /^M-01/ });
	await user.type(screen.getByLabelText("Type your booking"), "   ");
	await user.click(screen.getByRole("button", { name: "Fill the form" }));
	await waitFor(() =>
		expect(errorsOf("Type your booking")).toEqual([
			"Type what you'd like to book",
		]),
	);
	expect(api.inputsTo("bookings.draft")).toEqual([]);
});
