import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import { fieldError } from "@space-360/api/field-error";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { setLanguage } from "@/i18n";
import { fakeServer } from "@/test/fake-server";

mock.module("@/env", () => ({
	ENV: { VITE_SERVER_URL: "http://localhost:3000" },
}));

// What the form tells the organizer in a toast.
const toasts: string[] = [];
mock.module("sonner", () => ({
	toast: {
		success: (message: string) => toasts.push(message),
		error: (message: string) => toasts.push(message),
	},
}));

// Renders per field: every control reads its field with useFieldContext
// as it renders. Mocked as a live binding, so it counts even if another
// test file loaded the form kit first.
const renders = new Map<string, number>();
const formContext = { ...(await import("@/components/form/context")) };
mock.module("@/components/form/context", () => ({
	...formContext,
	useFieldContext: () => {
		const field = formContext.useFieldContext();
		renders.set(field.name, (renders.get(field.name) ?? 0) + 1);
		return field;
	},
}));

const { CHECK_PAUSE_MS, EventForm } = await import("./event-form");
const { createQueryClient } = await import("@/lib/query-client");

// The venue as the fake API serves it: one hall with two layouts.
const theatre = {
	id: "0193b5c0-0000-7000-8000-000000000002",
	name: "theatre",
	capacity: 64,
};
const classroom = {
	id: "0193b5c0-0000-7000-8000-000000000003",
	name: "classroom",
	capacity: 30,
};
const mainHall = {
	id: "0193b5c0-0000-7000-8000-000000000001",
	code: "H-01",
	name: "Main hall",
	kind: "hall",
	status: "available",
	floor: { name: "Ground floor", level: 0 },
	layouts: [theatre, classroom],
};
const at = (time: string) => new Date(`2026-12-09T${time}:00+02:00`);

type CreateInput = {
	hall: { spaceId: string };
	when: { startsAt: Date; endsAt: Date };
	headcount: number;
	signup: { slug: string } | null;
	attendees: unknown[];
};

// What the fake API answers; each test can change it. The day's board is
// sent once `boardSent` resolves.
let board: unknown[];
let boardSent: Promise<void>;
let create: (input: CreateInput) => unknown;
let api: ReturnType<typeof fakeServer>;

const realFetch = globalThis.fetch;
afterAll(() => {
	globalThis.fetch = realFetch;
});

beforeEach(() => {
	board = [];
	boardSent = Promise.resolve();
	create = (input) => ({
		id: "0193b5c0-0000-7000-8000-00000000000e",
		spaceId: input.hall.spaceId,
		status: "held",
		startsAt: input.when.startsAt,
		endsAt: input.when.endsAt,
		headcount: input.headcount,
		signupSlug: input.signup?.slug ?? null,
		attendees: input.attendees.length,
	});
	api = fakeServer({
		spaces: { list: () => [mainHall] },
		bookings: {
			day: async () => {
				await boardSent;
				return board;
			},
			mine: () => [],
		},
		events: {
			slugFree: ({ slug }: { slug: string }) => ({
				slug,
				free: slug !== "tanmia-open-day",
			}),
			create: (input: CreateInput) => create(input),
		},
	});
	globalThis.fetch = api.fetch;
	renders.clear();
	toasts.length = 0;
});

function renderForm() {
	const user = userEvent.setup();
	render(
		<QueryClientProvider client={createQueryClient()}>
			<EventForm date="2026-12-09" />
		</QueryClientProvider>,
	);
	return user;
}

type User = ReturnType<typeof renderForm>;

// The messages under a control, as a person sees them.
function errorsOf(control: HTMLElement) {
	const box = document.getElementById(`${control.id}-errors`);
	return box ? [...box.children].map((line) => line.textContent) : [];
}

const person = (n: number) =>
	screen.getByRole("group", { name: `Person ${n}` });

async function pickHall(user: User, layout?: { id: string }) {
	await screen.findByRole("option", { name: "H-01 · Main hall" });
	await user.selectOptions(screen.getByLabelText("Hall"), mainHall.id);
	if (layout)
		await user.selectOptions(screen.getByLabelText("Layout"), layout.id);
}

async function pasteList(user: User, lines: string[]) {
	await user.click(screen.getByRole("button", { name: "Paste a list" }));
	await user.click(screen.getByLabelText(/One person per line/));
	await user.paste(lines.join("\n"));
	await user.click(screen.getByRole("button", { name: "Add to the list" }));
}

const takenTenToNoon = {
	id: "0193b5c0-0000-7000-8000-0000000000b1",
	spaceId: mainHall.id,
	startsAt: at("10:00"),
	endsAt: at("12:00"),
	status: "held",
	mine: false,
};

test("a hall taken at that time says so on From, without leaving the field", async () => {
	board = [takenTenToNoon];
	const user = renderForm();
	await pickHall(user);

	const from = screen.getByLabelText("From");
	await waitFor(() =>
		expect(errorsOf(from)).toEqual(["The hall is booked 10:00–12:00 that day"]),
	);
	expect(from.getAttribute("aria-invalid")).toBe("true");
	expect(screen.getByText("Booked that day: 10:00–12:00")).toBeTruthy();

	await user.selectOptions(from, "12:00");
	await user.selectOptions(screen.getByLabelText("To"), "14:00");
	// Once the pause is over, the check of 12:00–14:00 answers: free.
	await new Promise((resolve) => setTimeout(resolve, CHECK_PAUSE_MS + 100));
	const status = document.getElementById(`${from.id}-status`);
	await waitFor(() => expect(status?.textContent).toBe(""));
	expect(errorsOf(from)).toEqual([]);
	expect(from.getAttribute("aria-invalid")).toBeNull();
	// The checks and the hall's day share one fetch of the board.
	expect(api.inputsTo("bookings.day")).toEqual([{ date: "2026-12-09" }]);
});

test("the sign-up link is checked once, when the typing pauses", async () => {
	const user = renderForm();
	await user.click(screen.getByRole("checkbox", { name: /Open event/ }));
	const link = screen.getByLabelText("Page link");
	await user.type(link, "tanmia-open-day");

	const status = document.getElementById(`${link.id}-status`);
	expect(status?.textContent).toBe("Checking…");
	await waitFor(() =>
		expect(errorsOf(link)).toEqual(["Another event has this link"]),
	);
	expect(status?.textContent).toBe("Another event has this link");
	expect(api.inputsTo("events.slugFree")).toEqual([
		{ slug: "tanmia-open-day" },
	]);
});

test("a submit with problems lists them, takes focus, and each links to its field", async () => {
	const user = renderForm();
	await screen.findByRole("option", { name: "H-01 · Main hall" });
	await user.click(screen.getByRole("button", { name: "Book the hall" }));

	const summary = await screen.findByRole("region", {
		name: "Fix these to continue",
	});
	expect(document.activeElement).toBe(summary);
	expect(
		within(summary)
			.getAllByRole("link")
			.map((link) => link.textContent),
	).toEqual([
		"Hall: Pick a hall",
		"How many people: How many people are coming?",
	]);

	// By keyboard: Tab to the first problem, Enter goes to its field.
	await user.tab();
	await user.keyboard("{Enter}");
	expect(document.activeElement).toBe(screen.getByLabelText("Hall"));
	expect(api.inputsTo("events.create")).toEqual([]);
});

test("a submit pressed while a check is still out waits for its answer", async () => {
	board = [takenTenToNoon];
	const sendBoard = Promise.withResolvers<void>();
	boardSent = sendBoard.promise;
	const user = renderForm();
	await pickHall(user, theatre);
	await user.type(screen.getByLabelText("How many people"), "40");

	// From's check is waiting for the hall's day.
	await user.click(screen.getByRole("button", { name: "Book the hall" }));
	sendBoard.resolve();

	const from = screen.getByLabelText("From");
	await waitFor(() =>
		expect(errorsOf(from)).toEqual(["The hall is booked 10:00–12:00 that day"]),
	);
	await waitFor(() =>
		expect(document.activeElement?.textContent).toStartWith(
			"Fix these to continue",
		),
	);
	expect(api.inputsTo("events.create")).toEqual([]);
});

test("the server's refusal lands on From and stays until something it's about changes", async () => {
	create = () => {
		throw fieldError("CONFLICT", ["when", "startsAt"], "hallTaken");
	};
	const user = renderForm();
	await pickHall(user, theatre);
	await user.type(screen.getByLabelText("How many people"), "40");
	await user.click(screen.getByRole("button", { name: "Book the hall" }));

	const from = screen.getByLabelText("From");
	await waitFor(() =>
		expect(errorsOf(from)).toEqual([
			"The hall is booked for part of that time",
		]),
	);
	expect(document.activeElement).toBe(
		screen.getByRole("region", { name: "Fix these to continue" }),
	);

	// The headcount has nothing to do with whether the hall is free then.
	await user.type(screen.getByLabelText("How many people"), "5");
	expect(errorsOf(from)).toEqual(["The hall is booked for part of that time"]);

	// A new end time might fit, so the refusal goes.
	await user.selectOptions(screen.getByLabelText("To"), "11:00");
	expect(errorsOf(from)).toEqual([]);
	expect(api.inputsTo("events.create")).toHaveLength(1);
});

test("a pasted list shows each person's problem on their own row, at once", async () => {
	const user = renderForm();
	await pasteList(user, [
		"Salma Ali, 091 234 5678",
		"Omar Saleh\t0923456789",
		"Huda Mansour; +218 93 456 7890",
		"Mona Fathi, 081 234 5678",
	]);

	expect(errorsOf(within(person(4)).getByLabelText("Phone"))).toEqual([
		"A Libyan mobile number, like 091 234 5678",
	]);
	for (const n of [1, 2, 3]) {
		expect(errorsOf(within(person(n)).getByLabelText("Phone"))).toEqual([]);
	}
	expect(
		(within(person(2)).getByLabelText("Phone") as HTMLInputElement).value,
	).toBe("092 345 6789");
	expect(document.activeElement).toBe(
		within(person(1)).getByLabelText("Full name"),
	);
	expect(screen.getByText("Added 4 people from the pasted list.")).toBeTruthy();
});

test("in Arabic, the form and a pasted list's problems read in Arabic", async () => {
	await setLanguage("ar");
	const user = renderForm();
	await user.click(screen.getByRole("button", { name: "الصق قائمة" }));
	await user.click(screen.getByLabelText(/شخص في كل سطر/));
	await user.paste("سلمى علي، ٠٩١ ٢٣٤ ٥٦٧٨\nمنى فتحي، 081 234 5678");
	await user.click(screen.getByRole("button", { name: "أضف إلى القائمة" }));

	// Two is its own form in Arabic.
	expect(screen.getByText("أُضيف شخصان من القائمة الملصقة.")).toBeTruthy();
	const second = screen.getByRole("group", { name: "الشخص 2" });
	expect(errorsOf(within(second).getByLabelText("الهاتف"))).toEqual([
		"رقم محمول ليبي، مثل ⁦091 234 5678⁩",
	]);
	const first = screen.getByRole("group", { name: "الشخص 1" });
	expect(errorsOf(within(first).getByLabelText("الهاتف"))).toEqual([]);
});

test("after a failed submit, a pasted row's problem is listed as a link to it", async () => {
	const user = renderForm();
	await screen.findByRole("option", { name: "H-01 · Main hall" });
	await user.click(screen.getByRole("button", { name: "Book the hall" }));
	await screen.findByRole("region", { name: "Fix these to continue" });

	await pasteList(user, [
		"Salma Ali, 091 234 5678",
		"Mona Fathi, 081 234 5678",
	]);

	const summary = screen.getByRole("region", { name: "Fix these to continue" });
	const links = within(summary).getAllByRole("link");
	expect(links.map((link) => link.textContent)).toEqual([
		"Hall: Pick a hall",
		"How many people: How many people are coming?",
		"Person 2, Phone: A Libyan mobile number, like 091 234 5678",
	]);
	await user.click(links[2] as HTMLElement);
	expect(document.activeElement).toBe(
		within(person(2)).getByLabelText("Phone"),
	);
});

test("typing in one person's name re-renders that field alone", async () => {
	const user = renderForm();
	await screen.findByRole("option", { name: "H-01 · Main hall" });
	await pasteList(user, [
		"Salma Ali, 091 234 5678",
		"Omar Saleh, 092 345 6789",
		"Huda Mansour, 093 456 7890",
	]);
	// The hall and the headcount have errors by now, and keep them.
	const name = within(person(2)).getByLabelText("Full name");
	await user.click(name);
	renders.clear();

	await user.keyboard("x");

	expect([...renders.keys()]).toEqual(["attendees[1].fullName"]);
});

test("closing the sign-up page drops its link's problem, so the event can be booked", async () => {
	const user = renderForm();
	await pickHall(user, theatre);
	await user.type(screen.getByLabelText("How many people"), "40");
	const open = screen.getByRole("checkbox", { name: /Open event/ });
	await user.click(open);
	const link = screen.getByLabelText("Page link");
	await user.type(link, "tanmia-open-day");
	await waitFor(() =>
		expect(errorsOf(link)).toEqual(["Another event has this link"]),
	);

	await user.click(open);
	await user.click(screen.getByRole("button", { name: "Book the hall" }));

	await waitFor(() => expect(api.inputsTo("events.create")).toHaveLength(1));
	expect(api.inputsTo("events.create")[0]).toMatchObject({
		hall: { spaceId: mainHall.id, layoutId: theatre.id },
		when: { startsAt: at("10:00"), endsAt: at("12:00") },
		headcount: 40,
		signup: null,
		attendees: [],
	});
	// Booked: the organizer is told, and the form starts over.
	await waitFor(() =>
		expect((screen.getByLabelText("Hall") as HTMLSelectElement).value).toBe(""),
	);
	expect(toasts).toEqual([
		expect.stringMatching(/^Main hall is held for your event, /),
	]);
});

test("a count typed in Arabic-Indic digits is read as a number", async () => {
	const user = renderForm();
	await pickHall(user, theatre);
	const count = screen.getByLabelText("How many people");
	await user.type(count, "٤٠");
	expect(count).toHaveProperty("value", "40");
	await user.click(screen.getByRole("button", { name: "One more" }));
	expect(count).toHaveProperty("value", "41");
});
