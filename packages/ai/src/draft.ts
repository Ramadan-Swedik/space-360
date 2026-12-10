import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type ModelUsage, query } from "@anthropic-ai/claude-agent-sdk";

import {
	type BookingDraft,
	bookingDraftSchema,
	type DraftSpace,
	draftJsonSchema,
} from "./draft-schema";
import { draftPrompt } from "./prompt";

// Why a draft failed, as a code the app words in its own language.
export type DraftFailure = "noToken" | "timeout" | "invalidDraft" | "failed";

export class DraftError extends Error {
	constructor(
		readonly reason: DraftFailure,
		message: string,
	) {
		super(message);
		this.name = "DraftError";
	}
}

export type DraftUsage = {
	model: string;
	inputTokens: number;
	outputTokens: number;
	costUsd: number;
	ms: number;
};

export type DraftOptions = {
	// From `claude setup-token`, read on the server from .env. Never sent
	// to the browser.
	token: string | undefined;
	today: string;
	spaces: readonly DraftSpace[];
	timeoutMs?: number;
	model?: string;
	// The SDK's query(); tests pass a fake, so they never call a model.
	run?: typeof query;
};

export const DRAFT_TIMEOUT_MS = 60_000;

// Turns a typed sentence into a booking draft. It only drafts: the form
// shows the draft, the person presses Book, and POST /api/bookings still
// checks everything. Server only.
//
// Hardened: no token is a clear error before anything runs; the model runs
// in a throwaway home folder with an exact list of environment variables
// (none of the server's secrets), no tools, no settings files and no saved
// session; it's stopped after a timeout; and the token is scrubbed from
// every error.
export async function draftFromText(
	text: string,
	{
		token,
		today,
		spaces,
		timeoutMs = DRAFT_TIMEOUT_MS,
		model,
		run = query,
	}: DraftOptions,
): Promise<{ draft: BookingDraft; usage: DraftUsage }> {
	// First: an empty token would make the scrubbing below replace "" and
	// put "[token]" between every character.
	if (!token) {
		throw new DraftError(
			"noToken",
			"No Claude token. Run claude setup-token and put it in apps/server/.env as CLAUDE_CODE_OAUTH_TOKEN.",
		);
	}
	const schema = bookingDraftSchema(spaces);
	const home = await mkdtemp(join(tmpdir(), "draft-"));
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	const started = performance.now();
	try {
		for await (const message of run({
			prompt: draftPrompt({ today, spaces, text }),
			options: {
				outputFormat: { type: "json_schema", schema: draftJsonSchema(spaces) },
				abortController: controller,
				cwd: home,
				model,
				tools: [],
				settingSources: [],
				persistSession: false,
				env: isolatedEnv(home, token),
			},
		})) {
			if (message.type !== "result") continue;
			if (message.subtype !== "success" || message.is_error) {
				throw new Error(`The model stopped: ${message.subtype}`);
			}
			// Never trust what the model returns: it's checked like any input.
			const checked = schema.safeParse(message.structured_output);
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
				usage: usageOf(message.modelUsage, performance.now() - started),
			};
		}
		throw new DraftError("invalidDraft", "The model returned no draft.");
	} catch (error) {
		if (controller.signal.aborted) {
			throw new DraftError(
				"timeout",
				`The draft took longer than ${Math.round(timeoutMs / 1000)} seconds.`,
			);
		}
		if (error instanceof DraftError) throw scrub(error, token);
		throw scrub(new DraftError("failed", String(error)), token);
	} finally {
		clearTimeout(timer);
		// The throwaway home really is thrown away.
		await rm(home, { recursive: true, force: true });
	}
}

// The model's process gets only these, not the server's environment (the
// database URL, the auth secret). env replaces the environment entirely.
// Windows also needs SystemRoot, and uses USERPROFILE and TEMP, not HOME.
export function isolatedEnv(home: string, token: string) {
	const windows =
		process.platform === "win32"
			? {
					SystemRoot: process.env.SystemRoot,
					USERPROFILE: home,
					APPDATA: home,
					LOCALAPPDATA: home,
					TEMP: home,
					TMP: home,
				}
			: {};
	return {
		PATH: process.env.PATH,
		HOME: home,
		...windows,
		CLAUDE_CODE_OAUTH_TOKEN: token,
	};
}

function scrub(error: DraftError, token: string) {
	const clean = new DraftError(
		error.reason,
		error.message.replaceAll(token, "[token]"),
	);
	// The stack repeats the message; keep it, scrubbed.
	clean.stack = error.stack?.replaceAll(token, "[token]");
	return clean;
}

function usageOf(
	modelUsage: Record<string, ModelUsage>,
	ms: number,
): DraftUsage {
	const entries = Object.entries(modelUsage ?? {});
	return {
		model: entries.map(([name]) => name).join(", "),
		inputTokens: entries.reduce(
			(sum, [, u]) =>
				sum +
				u.inputTokens +
				u.cacheReadInputTokens +
				u.cacheCreationInputTokens,
			0,
		),
		outputTokens: entries.reduce((sum, [, u]) => sum + u.outputTokens, 0),
		costUsd: entries.reduce((sum, [, u]) => sum + u.costUSD, 0),
		ms: Math.round(ms),
	};
}
