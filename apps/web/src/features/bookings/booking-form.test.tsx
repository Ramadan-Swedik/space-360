import { beforeEach, expect, mock, test } from "bun:test";
import { refusal } from "@space-360/api/field-error";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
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

const { BookingForm } = await import("./booking-form");
const { createQueryClient } = await import("@/lib/query-client");

const floor = { name: "Ground floor", level: 0 };
const seat = {
	id: "0193b5c0-0000-7000-8000-000000000020",
	code: "S-20",
	kind: "seat",
	name: "Seat 20",
	capacity: 1,
	status: "available",
	floor,
	layouts: [],
};
const room = {
	...seat,
	id: "0193b5c0-0000-7000-8000-000000000031",
	code: "M-01",
	kind: "meeting_room",
	name: "Meeting room",
	capacity: 8,
};

type CreateInput = {
	spaceId: string;
	startsAt: Date;
	endsAt: Date;
	headcount?: number;
};
let create: (input: CreateInput) => unknown;
let api: ReturnType<typeof fakeServer>;

beforeEach(() => {
	toasts.length = 0;
	create = (input) => ({
		id: "0193b5c0-0000-7000-8000-0000000000b2",
		status: "held",
		...input,
	});
	api = fakeServer({
		spaces: { list: () => [seat, room] },
		bookings: {
			create: (input: CreateInput) => create(input),
			day: () => [],
			mine: () => [],
		},
	});
	globalThis.fetch = api.fetch;
});

function renderForm() {
	const user = userEvent.setup();
	render(
		<QueryClientProvider client={createQueryClient()}>
			<BookingForm date="2026-12-09" />
		</QueryClientProvider>,
	);
	return user;
}

function errorsOf(control: HTMLElement) {
	const box = document.getElementById(`${control.id}-errors`);
	return box ? [...box.children].map((line) => line.textContent) : [];
}

async function pick(
	user: ReturnType<typeof renderForm>,
	space: { id: string; code: string },
) {
	await screen.findByRole("option", { name: new RegExp(`^${space.code}`) });
	await user.selectOptions(screen.getByLabelText("Space"), space.id);
}

test("a seat: booked in quarter hours, one person, then the form starts over", async () => {
	const user = renderForm();
	await pick(user, seat);
	expect(screen.queryByLabelText("People")).toBeNull();
	await user.selectOptions(screen.getByLabelText("From"), "13:00");
	await user.selectOptions(screen.getByLabelText("To"), "17:30");
	await user.click(screen.getByRole("button", { name: "Book" }));

	await waitFor(() =>
		expect(toasts).toEqual(["S-20 is held for you, 13:00–17:30"]),
	);
	expect(api.inputsTo("bookings.create")).toEqual([
		{
			spaceId: seat.id,
			startsAt: new Date("2026-12-09T11:00:00Z"),
			endsAt: new Date("2026-12-09T15:30:00Z"),
		},
	]);
	expect((screen.getByLabelText("Space") as HTMLSelectElement).value).toBe("");
});

test("a room asks how many people, up to what it holds", async () => {
	const user = renderForm();
	await pick(user, room);
	const people = screen.getByLabelText("People");
	await user.type(people, "9");
	await user.tab();
	expect(errorsOf(people)).toEqual(["M-01 holds at most 8 people"]);

	await user.click(screen.getByRole("button", { name: "One fewer" }));
	expect(errorsOf(people)).toEqual([]);
	await user.click(screen.getByRole("button", { name: "Book" }));
	await waitFor(() => expect(api.inputsTo("bookings.create")).toHaveLength(1));
	expect(api.inputsTo("bookings.create")[0]).toMatchObject({
		spaceId: room.id,
		headcount: 8,
	});
});

test("a refusal on screen is worded again when the language changes", async () => {
	create = () => {
		throw refusal("CONFLICT", "spaceTaken");
	};
	const user = renderForm();
	await pick(user, seat);
	await user.click(screen.getByRole("button", { name: "Book" }));
	await screen.findByRole("region", { name: "Fix these to continue" });

	await act(() => setLanguage("ar"));
	const summary = await screen.findByRole("region", {
		name: "صحّح ما يلي للمتابعة",
	});
	expect(summary.textContent).toContain("هذه المساحة محجوزة في ذلك الوقت");
});

test("a slot someone else took: the server's answer is in the summary, which takes focus", async () => {
	create = () => {
		throw refusal("CONFLICT", "spaceTaken");
	};
	const user = renderForm();
	await pick(user, seat);
	await user.click(screen.getByRole("button", { name: "Book" }));

	const summary = await screen.findByRole("region", {
		name: "Fix these to continue",
	});
	expect(summary.textContent).toContain(
		"This space is already booked for that time",
	);
	await waitFor(() => expect(document.activeElement).toBe(summary));
	expect(toasts).toEqual([]);

	// Another time might be free: the next submit asks again.
	await user.selectOptions(screen.getByLabelText("From"), "10:00");
	await user.selectOptions(screen.getByLabelText("To"), "11:00");
	create = (input) => ({
		id: "0193b5c0-0000-7000-8000-0000000000b3",
		status: "held",
		...input,
	});
	await user.click(screen.getByRole("button", { name: "Book" }));
	await waitFor(() =>
		expect(toasts).toEqual(["S-20 is held for you, 10:00–11:00"]),
	);
	expect(
		screen.queryByRole("region", { name: "Fix these to continue" }),
	).toBeNull();
});
