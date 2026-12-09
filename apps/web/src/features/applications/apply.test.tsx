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

const { ApplyForm } = await import("./apply-form");
const { MyApplications } = await import("./my-applications");
const { createQueryClient } = await import("@/lib/query-client");

const plan = (name: string, price: string, billingUnit = "month") => ({
	id: `0193b5c0-0000-7000-8000-00000000${name.length}${price.length}a${billingUnit.length}`,
	name,
	billingUnit,
	durationDays: billingUnit === "day" ? 1 : 30,
	priceLyd: price,
	freeMeetingMinutes: 0,
	freePrintPages: 15,
	printPagePriceLyd: "0.50",
	deviceLimit: 2,
	internetMbps: 8,
	lockerIncluded: false,
});
const daily = plan("Daily", "50.00", "day");
const pro = plan("Pro", "500.00");

type ApplyInput = { planId: string; note?: string };
let apply: (input: ApplyInput) => unknown;
let mine: () => unknown[];
let api: ReturnType<typeof fakeServer>;

beforeEach(() => {
	toasts.length = 0;
	apply = (input) => ({ id: "a-1", status: "pending", ...input });
	mine = () => [];
	api = fakeServer({
		plans: { list: () => [daily, pro] },
		applications: {
			apply: (input: ApplyInput) => apply(input),
			mine: () => mine(),
		},
	});
	globalThis.fetch = api.fetch;
});

function renderPage() {
	const user = userEvent.setup();
	render(
		<QueryClientProvider client={createQueryClient()}>
			<ApplyForm />
			<MyApplications />
		</QueryClientProvider>,
	);
	return user;
}

test("pick a plan, add a note, send: the note goes trimmed and the form starts over", async () => {
	const user = renderPage();
	await screen.findByRole("option", { name: "Pro · 500 LYD for 30 days" });
	expect(screen.getByRole("option", { name: "Daily · 50 LYD for a day" }));
	await user.selectOptions(screen.getByLabelText("Plan"), pro.id);
	await user.type(
		screen.getByLabelText("Note for reception (optional)"),
		"  By the window  ",
	);
	expect(screen.getByText("483 characters left")).toBeTruthy();
	await user.click(
		screen.getByRole("button", { name: "Send the application" }),
	);

	await waitFor(() =>
		expect(toasts).toEqual(["Application sent. Reception will answer it."]),
	);
	expect(api.inputsTo("applications.apply")).toEqual([
		{ planId: pro.id, note: "By the window" },
	]);
	expect((screen.getByLabelText("Plan") as HTMLSelectElement).value).toBe("");
});

test("no plan picked: the form says so and sends nothing", async () => {
	const user = renderPage();
	await screen.findByRole("option", { name: /^Pro/ });
	await user.click(
		screen.getByRole("button", { name: "Send the application" }),
	);
	const summary = await screen.findByRole("region", {
		name: "Fix these to continue",
	});
	expect(within(summary).getByText(/Pick a plan/)).toBeTruthy();
	expect(api.inputsTo("applications.apply")).toEqual([]);
});

test("one already waiting: the server's 409 shows on the form, in Arabic too", async () => {
	apply = () => {
		throw refusal("CONFLICT", "applicationOpen");
	};
	const user = renderPage();
	await screen.findByRole("option", { name: /^Pro/ });
	await user.selectOptions(screen.getByLabelText("Plan"), pro.id);
	await user.click(
		screen.getByRole("button", { name: "Send the application" }),
	);
	await screen.findByText(
		"You already have an application waiting. Staff will answer it first.",
	);

	await setLanguage("ar");
	await screen.findByText("لديك طلب ينتظر الرد. سيرد عليه الموظفون أولًا.");
	expect(
		screen.getByRole("option", { name: "Pro · 500 د.ل لمدة 30 يومًا" }),
	).toBeTruthy();
});

test("my applications: the status in words; a note with markup stays text (XSS)", async () => {
	mine = () => [
		{
			id: "a-1",
			status: "accepted",
			note: '<img src=x onerror="window.hacked=1"><b>bold</b>',
			createdAt: new Date("2026-12-08T10:00:00Z"),
			decidedAt: new Date("2026-12-09T10:00:00Z"),
			plan: { id: pro.id, name: "Pro" },
		},
	];
	const { container } = render(
		<QueryClientProvider client={createQueryClient()}>
			<MyApplications />
		</QueryClientProvider>,
	);
	await screen.findByText("Accepted: come and sign the contract");
	expect(
		screen.getByText('<img src=x onerror="window.hacked=1"><b>bold</b>'),
	).toBeTruthy();
	expect(container.querySelector("img")).toBeNull();
	expect(container.querySelector("b")).toBeNull();
	expect((window as { hacked?: number }).hacked).toBeUndefined();
});
