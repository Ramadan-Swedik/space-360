import { DRAFT_TIMEOUT_MS, DraftError, type DraftUsage } from "./draft";
import {
	type BookingDraft,
	bookingDraftSchema,
	type DraftSpace,
	draftJsonSchema,
} from "./draft-schema";
import { draftPrompt } from "./prompt";

// The comparison for Day 11's stretch: the same draft, the same prompt and
// the same schema, through OpenRouter with an API key (what a public version
// would use) instead of a Claude subscription. Only the evaluation calls it.

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

// Chosen on vals.ai (Vals Index, rank 9 of 47 on 2026-12-08), from another
// company than Anthropic, and listed by OpenRouter with structured outputs.
export const OPENROUTER_MODEL = "openai/gpt-6.2-sol";

// A draft is a few hundred tokens. Without a cap OpenRouter reserves the
// model's whole output (65,536 tokens) against the credit, so a small balance
// refuses every call with 402. The room above a draft is for reasoning.
export const OPENROUTER_MAX_TOKENS = 2000;

export type OpenRouterOptions = {
	// OPENROUTER_API_KEY, read on the server. Never logged, never in an error.
	apiKey: string | undefined;
	today: string;
	spaces: readonly DraftSpace[];
	model?: string;
	timeoutMs?: number;
	// Tests pass a fake, so they never call OpenRouter.
	fetch?: typeof fetch;
};

type Completion = {
	model?: string;
	choices?: { message?: { content?: string | null } }[];
	usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
	error?: { message?: string };
};

export async function draftViaOpenRouter(
	text: string,
	{
		apiKey,
		today,
		spaces,
		model = OPENROUTER_MODEL,
		timeoutMs = DRAFT_TIMEOUT_MS,
		fetch: send = fetch,
	}: OpenRouterOptions,
): Promise<{ draft: BookingDraft; usage: DraftUsage }> {
	if (!apiKey) {
		throw new DraftError(
			"noToken",
			"No OpenRouter key. Put it in apps/server/.env as OPENROUTER_API_KEY.",
		);
	}
	const schema = bookingDraftSchema(spaces);
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	const started = performance.now();
	try {
		const response = await send(OPENROUTER_URL, {
			method: "POST",
			signal: controller.signal,
			headers: {
				Authorization: `Bearer ${apiKey}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				model,
				messages: [
					{ role: "user", content: draftPrompt({ today, spaces, text }) },
				],
				response_format: {
					type: "json_schema",
					json_schema: {
						name: "booking_draft",
						strict: true,
						schema: draftJsonSchema(spaces),
					},
				},
				// Only providers that keep to the schema, and the cost in the answer.
				provider: { require_parameters: true },
				usage: { include: true },
				max_tokens: OPENROUTER_MAX_TOKENS,
			}),
		});
		const body = (await response.json()) as Completion;
		if (!response.ok || body.error) {
			throw new Error(
				`OpenRouter answered ${response.status}: ${body.error?.message ?? "no message"}`,
			);
		}
		const content = body.choices?.[0]?.message?.content;
		let output: unknown;
		try {
			output = JSON.parse(content ?? "");
		} catch {
			throw new DraftError("invalidDraft", "The model's answer wasn't JSON.");
		}
		// Never trust what the model returns: it's checked like any input.
		const checked = schema.safeParse(output);
		if (!checked.success) {
			throw new DraftError(
				"invalidDraft",
				`The model's draft didn't fit the form: ${checked.error.issues
					.map((issue) => `${issue.path.join(".")} ${issue.message}`)
					.join("; ")}`,
			);
		}
		return {
			draft: checked.data,
			usage: {
				model: body.model ?? model,
				inputTokens: body.usage?.prompt_tokens ?? 0,
				outputTokens: body.usage?.completion_tokens ?? 0,
				costUsd: body.usage?.cost ?? 0,
				ms: Math.round(performance.now() - started),
			},
		};
	} catch (error) {
		if (controller.signal.aborted) {
			throw new DraftError(
				"timeout",
				`The draft took longer than ${Math.round(timeoutMs / 1000)} seconds.`,
			);
		}
		const failure =
			error instanceof DraftError
				? error
				: new DraftError("failed", String(error));
		const clean = new DraftError(
			failure.reason,
			failure.message.replaceAll(apiKey, "[key]"),
		);
		clean.stack = failure.stack?.replaceAll(apiKey, "[key]");
		throw clean;
	} finally {
		clearTimeout(timer);
	}
}
