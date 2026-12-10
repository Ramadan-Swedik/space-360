import type { DraftSpace } from "./draft-schema";

// What the model is told along with the sentence. The model has no clock:
// without today's date, "next Tuesday" has no answer.
// Each change here is measured on the ten test sentences first
// (bun run ai:eval; docs/ai-eval.md): fewer errors, keep it; more, undo.
export function draftPrompt({
	today,
	spaces,
	text,
}: {
	today: string; // 2026-12-09, in Libya
	spaces: readonly DraftSpace[];
	text: string;
}) {
	const list = spaces
		.map((space) => `${space.name} (${space.seats} seats)`)
		.join(", ");
	return [
		`Today is ${today}.`,
		`Spaces: ${list}.`,
		"Fill only what the sentence says. Leave everything else null and list it in missing.",
		"",
		text,
	].join("\n");
}
