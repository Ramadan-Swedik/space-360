// Runs the ten test sentences through the model and counts the errors
// (Day 11, cycle 2). Calls the real model with your token, so it uses your
// Claude subscription: about ten short calls a run.
//
//   bun run ai:eval                      # from the repo root
//   bun run ai:eval -- --model claude-haiku-5-5 --save haiku-v1
//   bun run ai:eval -- --via openrouter --save openrouter-v1
//
// --via openrouter sends the same prompt and schema through OpenRouter with
// OPENROUTER_API_KEY (billed to that key), to compare quality, speed and
// cost; --model then takes an OpenRouter id (default openai/gpt-6.2-sol).
//
// --save writes the run to src/eval/results/<name>.json, so a change to the
// prompt can be compared with the run before it.
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { DraftError, draftFromText } from "../draft";
import type { DraftSpace } from "../draft-schema";
import { draftViaOpenRouter } from "../openrouter";
import cases from "./booking-requests-10.json";
import { type FieldError, scoreDraft } from "./score";

const { values } = parseArgs({
	options: {
		model: { type: "string" },
		save: { type: "string" },
		only: { type: "string" },
		via: { type: "string", default: "claude" },
	},
});
if (values.via !== "claude" && values.via !== "openrouter") {
	console.error("--via takes claude or openrouter");
	process.exit(1);
}

type Context = { today: string; spaces: DraftSpace[]; model?: string };
const draft =
	values.via === "openrouter"
		? (text: string, context: Context) =>
				draftViaOpenRouter(text, {
					...context,
					apiKey: process.env.OPENROUTER_API_KEY,
				})
		: (text: string, context: Context) =>
				draftFromText(text, {
					...context,
					token: process.env.CLAUDE_CODE_OAUTH_TOKEN,
				});
const EMPTY = { space: null, date: null, start: null, end: null, people: null };
const requests = cases.requests.filter(
	(request) => !values.only || values.only.split(",").includes(request.id),
);

type Row = {
	id: string;
	text: string;
	errors: FieldError[];
	failed?: string;
	draft?: unknown;
	ms?: number;
	inputTokens?: number;
	outputTokens?: number;
	costUsd?: number;
	model?: string;
};
const rows: Row[] = [];

for (const request of requests) {
	try {
		const { draft: answer, usage } = await draft(request.text, {
			today: cases.today,
			spaces: cases.spaces,
			model: values.model,
		});
		const errors = scoreDraft(request.right, answer);
		rows.push({
			id: request.id,
			text: request.text,
			errors,
			draft: answer,
			...usage,
		});
		const said = errors.length
			? errors
					.map(
						(e) =>
							`${e.field} ${e.kind} (${e.got ?? "null"}, right ${e.right ?? "null"})`,
					)
					.join("; ")
			: "right";
		console.log(
			`${request.id}  ${errors.length} errors  ${usage.ms} ms  ${said}`,
		);
	} catch (error) {
		if (error instanceof DraftError && error.reason === "noToken") {
			console.error(error.message);
			process.exit(1);
		}
		// A failed draft fills nothing: scored as an empty one, so every
		// field the sentence gave is missed.
		const message = error instanceof Error ? error.message : String(error);
		rows.push({
			id: request.id,
			text: request.text,
			failed: message,
			errors: scoreDraft(request.right, EMPTY),
		});
		console.log(`${request.id}  failed: ${message}`);
	}
}

const errors = rows.flatMap((row) => row.errors);
const failed = rows.filter((row) => row.failed).length;
const sum = (key: "ms" | "inputTokens" | "outputTokens" | "costUsd") =>
	rows.reduce((total, row) => total + (row[key] ?? 0), 0);
const summary = {
	at: new Date().toISOString(),
	via: values.via,
	// A draft can use more than one model (the SDK's own small calls too).
	model: [...new Set(rows.flatMap((row) => row.model?.split(", ") ?? []))].join(
		", ",
	),
	cases: rows.length,
	errors: errors.length,
	wrong: errors.filter((e) => e.kind === "wrong").length,
	missed: errors.filter((e) => e.kind === "missed").length,
	guesses: errors.filter((e) => e.kind === "guess").length,
	failed,
	ms: sum("ms"),
	inputTokens: sum("inputTokens"),
	outputTokens: sum("outputTokens"),
	costUsd: Number(sum("costUsd").toFixed(4)),
};
console.log(
	`\n${summary.errors} errors over ${summary.cases} sentences (${summary.wrong} wrong, ${summary.missed} missed, ${summary.guesses} guesses), ${failed} failed`,
);
console.log(
	`${summary.model}: ${summary.inputTokens} tokens in, ${summary.outputTokens} out, $${summary.costUsd}, ${(summary.ms / 1000).toFixed(1)} s`,
);

if (values.save) {
	const folder = join(import.meta.dir, "results");
	await mkdir(folder, { recursive: true });
	await writeFile(
		join(folder, `${values.save}.json`),
		`${JSON.stringify({ summary, rows }, null, "\t")}\n`,
	);
}
