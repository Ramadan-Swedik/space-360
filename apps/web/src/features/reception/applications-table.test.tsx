import { beforeEach, expect, mock, test } from "bun:test";
import { refusal } from "@space-360/api/field-error";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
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

const { ApplicationsTable } = await import("./applications-table");
const { createQueryClient } = await import("@/lib/query-client");

const row = (
	id: string,
	name: string,
	status: string,
	note: string | null = null,
) => ({
	id,
	status,
	note,
	createdAt: new Date("2026-12-09T08:30:00Z"),
	decidedAt: status === "pending" ? null : new Date("2026-12-09T09:00:00Z"),
	plan: { id: "plan-pro", name: "Pro" },
	applicant: { id: `user-${id}`, name, email: `${id}@example.test` },
});

type DecideInput = { id: string; status: string };
let decide: (input: DecideInput) => unknown;
let api: ReturnType<typeof fakeServer>;

beforeEach(() => {
	toasts.length = 0;
	decide = (input) => ({ ...row(input.id, "x", input.status) });
	api = fakeServer({
		applications: { decide: (input: DecideInput) => decide(input) },
	});
	globalThis.fetch = api.fetch;
});

function renderTable(items: ReturnType<typeof row>[]) {
	const user = userEvent.setup();
	render(
		<QueryClientProvider client={createQueryClient()}>
			<ApplicationsTable items={items as never} />
		</QueryClientProvider>,
	);
	return user;
}

test("waiting rows take three answers, waitlisted two, decided none", () => {
	renderTable([
		row("a1", "Salma Ali", "pending"),
		row("a2", "Omar Saleh", "waitlisted"),
		row("a3", "Huda Naji", "accepted"),
	]);
	const buttonsOf = (name: string) =>
		within(screen.getByText(name).closest("tr") as HTMLElement)
			.queryAllByRole("button")
			.map((button) => button.textContent);
	expect(buttonsOf("Salma Ali")).toEqual(["Accept", "Waitlist", "Reject"]);
	expect(buttonsOf("Omar Saleh")).toEqual(["Accept", "Reject"]);
	expect(buttonsOf("Huda Naji")).toEqual([]);
});

test("accept: the answer is sent and confirmed", async () => {
	const user = renderTable([row("a1", "Salma Ali", "pending")]);
	await user.click(
		screen.getByRole("button", { name: "Accept: Salma Ali, Pro" }),
	);
	await waitFor(() => expect(toasts).toEqual(["Salma Ali: Accepted"]));
	expect(api.inputsTo("applications.decide")).toEqual([
		{ id: "a1", status: "accepted" },
	]);
});

test("someone answered first: the 409 shows on that row, in Arabic too", async () => {
	decide = () => {
		throw refusal("CONFLICT", "alreadyDecided");
	};
	const user = renderTable([
		row("a1", "Salma Ali", "pending"),
		row("a2", "Omar Saleh", "pending"),
	]);
	await user.click(
		screen.getByRole("button", { name: "Reject: Salma Ali, Pro" }),
	);
	const salma = screen.getByText("Salma Ali").closest("tr") as HTMLElement;
	expect((await within(salma).findByRole("alert")).textContent).toBe(
		"Not saved: Someone already answered this application. Refresh to see the answer.",
	);
	const omar = screen.getByText("Omar Saleh").closest("tr") as HTMLElement;
	expect(within(omar).queryByRole("alert")).toBeNull();

	await setLanguage("ar");
	await within(salma).findByText(
		"لم يُحفظ: ردّ أحدهم على هذا الطلب من قبل. حدّث الصفحة لترى الرد.",
	);
});

test("a note with markup is shown as text (XSS)", () => {
	const note =
		'<script>window.hacked=1</script><img src=x onerror="window.hacked=2">';
	const { container } = render(
		<QueryClientProvider client={createQueryClient()}>
			<ApplicationsTable
				items={[row("a1", "Salma Ali", "pending", note)] as never}
			/>
		</QueryClientProvider>,
	);
	expect(screen.getByText(note)).toBeTruthy();
	expect(container.querySelector("script, img")).toBeNull();
	expect((window as { hacked?: number }).hacked).toBeUndefined();
});
