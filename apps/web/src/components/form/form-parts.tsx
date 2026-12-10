import { Button } from "@space-360/ui/components/button";
import { cn } from "@space-360/ui/lib/utils";
import type { AnyFieldMeta } from "@tanstack/react-form";
import { useSelector } from "@tanstack/react-form";
import {
	type ComponentProps,
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";

import { useTranslation } from "react-i18next";

import { i18n } from "@/i18n";
import { sayIssue } from "@/i18n/say";

import { useFormContext } from "./context";
import { clearServerErrors, fieldId, visibleErrors } from "./errors";

// Counts submits that ended with errors, so the summary takes focus after
// each one, including when the server's refusal arrives later.
const FailedSubmits = createContext(0);

// The <form> element. Each submit clears the server's earlier answers and
// asks again; a submit pressed while one is running is ignored.
export function Form({
	children,
	...props
}: Omit<ComponentProps<"form">, "onSubmit" | "noValidate">) {
	const form = useFormContext();
	const [failed, setFailed] = useState(0);
	return (
		<FailedSubmits.Provider value={failed}>
			<form
				{...props}
				// The schema checks; the browser's own bubbles would say it
				// differently and in another place.
				noValidate
				onSubmit={async (event) => {
					event.preventDefault();
					event.stopPropagation();
					if (form.state.isSubmitting) return;
					clearServerErrors(form);
					await form.handleSubmit();
					if (!form.state.isValid) setFailed((count) => count + 1);
				}}
			>
				{children}
			</form>
		</FailedSubmits.Provider>
	);
}

// Stays focusable while the form is busy (aria-disabled, not disabled), so
// focus isn't dropped to the page.
export function SubmitButton({
	children,
	busy,
	className,
}: {
	children: ReactNode;
	busy: ReactNode;
	className?: string;
}) {
	const form = useFormContext();
	const submitting = useSelector(form.store, (state) => state.isSubmitting);
	return (
		<Button
			type="submit"
			aria-disabled={submitting || undefined}
			className={cn(submitting && "opacity-70", className)}
		>
			{submitting ? busy : children}
		</Button>
	);
}

const sameList = (a: string[], b: string[]) =>
	a.length === b.length && a.every((item, index) => item === b[index]);

// Every error after a failed submit, each a link to its field, in the
// order of the page. It takes focus, so a screen reader hears the problems
// and a keyboard user is one Tab from the first. A named region, so it can
// be found again from the landmarks list.
export function ErrorSummary({ title }: { title?: string }) {
	const form = useFormContext();
	// Re-render on a language change, so the problems are worded again.
	const { t } = useTranslation();
	const failed = useContext(FailedSubmits);
	const titleId = useId();
	const box = useRef<HTMLElement>(null);
	// "name\0message" strings: a new list of equal strings doesn't re-render.
	const entries = useSelector(
		form.store,
		(state) => {
			if (state.submissionAttempts === 0) return [];
			const list: string[] = [];
			for (const [name, meta] of Object.entries(state.fieldMeta)) {
				for (const message of visibleErrors(meta as AnyFieldMeta, true)) {
					list.push(`${name}\0${message}`);
				}
			}
			for (const error of state.errors) {
				// The server's refusals about the form as a whole.
				const text = sayIssue(error);
				if (text) list.push(`\0${text}`);
			}
			return list;
		},
		{ compare: sameList },
	);

	// An error can arrive in the same render that adds its field (a pasted
	// row), before the field is on the page. Once it is, look again.
	const [, lookAgain] = useState(entries);
	useLayoutEffect(() => lookAgain(entries), [entries]);

	useEffect(() => {
		if (failed > 0) box.current?.focus();
	}, [failed]);

	if (entries.length === 0) return null;

	const items = entries
		.map((entry) => {
			const [name = "", message = ""] = entry.split("\0");
			const id = name ? fieldId(form.formId, name) : "";
			return {
				entry,
				id,
				message,
				element: id ? document.getElementById(id) : null,
			};
		})
		.sort((a, b) => pageOrder(a.element, b.element));

	return (
		<section
			ref={box}
			tabIndex={-1}
			aria-labelledby={titleId}
			className="border-destructive grid gap-2 border p-3 outline-none focus-visible:ring-2"
		>
			<p id={titleId} className="text-destructive text-sm font-medium">
				{title ?? t("form.fixThese")}
			</p>
			<ul className="grid gap-1 text-sm">
				{items.map(({ entry, id, message, element }) => (
					<li key={entry}>
						{element ? (
							<a
								href={`#${id}`}
								className="underline underline-offset-2"
								onClick={(event) => {
									event.preventDefault();
									element.scrollIntoView?.({ block: "center" });
									element.focus();
								}}
							>
								{describeField(element, message)}
							</a>
						) : (
							message
						)}
					</li>
				))}
			</ul>
		</section>
	);
}

// Fields first in page order; messages about the whole form last.
function pageOrder(a: Element | null, b: Element | null) {
	if (!a || !b) return a ? -1 : b ? 1 : 0;
	return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
		? -1
		: 1;
}

// "Person 4, Phone: <problem>" from the field's label and the group it sits
// in ("Hall: " once, when the group and the field share a name).
function describeField(element: HTMLElement, problem: string) {
	const label =
		(element as HTMLInputElement).labels?.[0]?.textContent ??
		element.getAttribute("aria-label");
	const group = element
		.closest("fieldset")
		?.querySelector("legend")?.textContent;
	const parts = [...new Set([group, label].filter(Boolean))];
	if (parts.length === 0) return problem;
	return i18n.t("form.fieldAndProblem", {
		field: parts.join(i18n.t("form.listSeparator")),
		problem,
	});
}
