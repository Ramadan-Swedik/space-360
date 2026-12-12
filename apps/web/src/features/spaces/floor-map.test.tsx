import { beforeEach, expect, mock, test } from "bun:test";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { setLanguage } from "@/i18n";
import { fakeServer } from "@/test/fake-server";

mock.module("@/env", () => ({
	ENV: { VITE_SERVER_URL: "http://localhost:3000" },
}));
mock.module("sonner", () => ({
	toast: { success: () => {}, error: () => {} },
}));

const { BookingForm } = await import("@/features/bookings/booking-form");
const { PLAN_SIZES } = await import("./floor-map");
const { createQueryClient } = await import("@/lib/query-client");

// The floor map on the booking form, against the real oRPC wire.

const DATE = "2026-12-09";
const second = { name: "2nd floor", level: 2, mapSvgKey: "maps/floor-2.svg" };
const roof = { name: "Roof", level: 3, mapSvgKey: null };
const place = (n: number, change: Record<string, unknown> = {}) => ({
	id: `0193b5c0-0000-7000-8000-0000000000${10 + n}`,
	code: `S-0${n}`,
	kind: "seat",
	name: `Seat 0${n}`,
	capacity: 1,
	status: "available",
	mapX: 83 + 12 * n,
	mapY: 61,
	mapW: 12,
	mapH: 16,
	floor: second,
	layouts: [],
	...change,
});
const free = place(1);
const taken = place(2);
const closed = place(3, { status: "out_of_service" });
const room = place(4, {
	code: "M-02",
	kind: "meeting_room",
	name: "2nd floor meeting room",
	capacity: 8,
	mapX: 199,
	mapY: 37,
	mapW: 46,
	mapH: 47,
});
const roofRoom = place(5, {
	code: "M-01",
	kind: "meeting_room",
	name: "Roof meeting room",
	floor: roof,
	mapX: null,
	mapY: null,
	mapW: null,
	mapH: null,
});
const at = (time: string) => new Date(`${DATE}T${time}:00+02:00`);

beforeEach(() => {
	globalThis.fetch = fakeServer({
		spaces: { list: () => [free, taken, closed, room, roofRoom] },
		bookings: {
			day: () => [
				{
					id: "0193b5c0-0000-7000-8000-0000000000d1",
					spaceId: taken.id,
					startsAt: at("09:00"),
					endsAt: at("12:00"),
					status: "held",
					mine: false,
				},
			],
			mine: () => [],
		},
	}).fetch;
});

function renderForm() {
	const user = userEvent.setup();
	render(
		<QueryClientProvider client={createQueryClient()}>
			<BookingForm date={DATE} />
		</QueryClientProvider>,
	);
	return user;
}

const plan = () =>
	screen.findByRole("group", { name: "Plan of the 2nd floor" });

test("each place says its state in words, for the hours in the form", async () => {
	renderForm();
	const map = within(await plan());

	// The form starts at 09:00 to 10:00: S-02 is taken then.
	expect(map.getByRole("button", { name: "S-01, Seat 01, Free" })).toBeTruthy();
	expect(
		map.getByRole("button", { name: "S-02, Seat 02, Taken" }),
	).toBeTruthy();
	expect(
		map.getByRole("button", { name: "S-03, Seat 03, Out of service" }),
	).toHaveProperty("disabled", true);
	expect(
		map.getByRole("button", { name: "M-02, 2nd floor meeting room, Free" }),
	).toBeTruthy();
});

test("changing the hours changes the map", async () => {
	const user = renderForm();
	const map = within(await plan());
	await user.selectOptions(screen.getByLabelText("From"), "13:00");
	await user.selectOptions(screen.getByLabelText("To"), "14:00");

	expect(map.getByRole("button", { name: "S-02, Seat 02, Free" })).toBeTruthy();
});

test("a tap chooses the place in the form and keeps the hours", async () => {
	const user = renderForm();
	const map = within(await plan());
	await user.selectOptions(screen.getByLabelText("From"), "13:00");
	await user.selectOptions(screen.getByLabelText("To"), "15:30");

	await user.click(map.getByRole("button", { name: /^M-02/ }));

	expect(screen.getByLabelText("Space")).toHaveProperty("value", room.id);
	expect(screen.getByLabelText("From")).toHaveProperty("value", "13:00");
	expect(screen.getByLabelText("To")).toHaveProperty("value", "15:30");
	expect(
		map.getByRole("button", { name: /^M-02/, pressed: true }),
	).toBeTruthy();
	// A room asks how many people, as when it's chosen from the list.
	expect(screen.getByLabelText("People")).toBeTruthy();
	expect(
		screen.getByText("M-02 · 2nd floor meeting room is chosen in the form."),
	).toBeTruthy();
});

test("a taken place can be chosen, and says when it's taken", async () => {
	const user = renderForm();
	const map = within(await plan());
	await user.click(map.getByRole("button", { name: /^S-02/ }));

	expect(screen.getByText(/Taken on this day: 09:00–12:00/)).toBeTruthy();
});

test("your own hours on the chosen place read as yours, not taken", async () => {
	globalThis.fetch = fakeServer({
		spaces: { list: () => [free, taken, closed, room, roofRoom] },
		bookings: {
			day: () => [
				{
					id: "0193b5c0-0000-7000-8000-0000000000d2",
					spaceId: free.id,
					startsAt: at("09:00"),
					endsAt: at("10:00"),
					status: "held",
					mine: true,
				},
			],
			mine: () => [],
		},
	}).fetch;
	const user = renderForm();
	const map = within(await plan());
	await user.click(map.getByRole("button", { name: "S-01, Seat 01, Yours" }));

	const picked = screen.getByText(/Your booking: 09:00–10:00/).textContent;
	// A string, not the element: Bun hangs printing a DOM node in a failure.
	expect(picked).not.toContain("Taken on this day");
});

test("floors without a plan are named, to choose from the list", async () => {
	renderForm();
	await plan();
	expect(
		screen.getByText(
			"Not on the map yet: Roof. Choose them in the Space list.",
		),
	).toBeTruthy();
});

test("in Arabic the words change and the plan stays left to right", async () => {
	await setLanguage("ar");
	renderForm();
	const map = await screen.findByRole("group", { name: "مخطط 2nd floor" });

	expect(
		within(map).getByRole("button", { name: "S-01، Seat 01، متاح" }),
	).toBeTruthy();
	expect(map.closest("[dir]")?.getAttribute("dir")).toBe("ltr");
});

test("each plan's size matches its drawing's viewBox", async () => {
	for (const [key, size] of Object.entries(PLAN_SIZES)) {
		const svg = await Bun.file(
			new URL(`../../../public/${key}`, import.meta.url),
		).text();
		expect({ key, viewBox: svg.match(/viewBox="([^"]+)"/)?.[1] }).toEqual({
			key,
			viewBox: `0 0 ${size.width} ${size.height}`,
		});
	}
});
