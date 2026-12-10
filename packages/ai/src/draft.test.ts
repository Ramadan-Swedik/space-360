import { afterEach, expect, test } from "bun:test";
import { existsSync } from "node:fs";

import { DraftError, draftFromText } from "./draft";

// Tests never call a model: run is a fake query() that answers like the
// SDK does, and records what it was given.
const TOKEN = "sk-ant-oat01-test-token-1234567890";
const spaces = [
	{ name: "Room 1", seats: 12 },
	{ name: "Open area", seats: 40 },
];
const goodDraft = {
	space: "Room 1",
	date: "2026-12-15",
	start: "10:00",
	end: "12:00",
	people: 8,
	missing: [],
};

type Call = { prompt: string; options: Record<string, unknown> };
let calls: Call[] = [];
afterEach(() => {
	calls = [];
});

const result = (fields: Record<string, unknown>) => ({
	type: "result",
	subtype: "success",
	is_error: false,
	modelUsage: {
		"claude-haiku-5-5": {
			inputTokens: 900,
			outputTokens: 120,
			cacheReadInputTokens: 100,
			cacheCreationInputTokens: 0,
			costUSD: 0.0004,
		},
	},
	...fields,
});

function fakeRun(
	answer: (call: Call) => AsyncGenerator<unknown> | Promise<never>,
) {
	return ((call: Call) => {
		calls.push(call);
		return answer(call);
	}) as never;
}

const answers = (...messages: unknown[]) =>
	fakeRun(async function* () {
		yield { type: "system", subtype: "init" };
		for (const message of messages) yield message;
	});

const draft = (
	text: string,
	options: Partial<Parameters<typeof draftFromText>[1]> = {},
) =>
	draftFromText(text, {
		token: TOKEN,
		today: "2026-12-09",
		spaces,
		...options,
	});

test("a sentence becomes a checked draft, with the tokens it used", async () => {
	const out = await draft("Room 1 for 8 next Tuesday 10 to 12", {
		run: answers(result({ structured_output: goodDraft })),
	});
	expect(out.draft).toEqual(goodDraft);
	expect(out.usage).toMatchObject({
		model: "claude-haiku-5-5",
		inputTokens: 1000,
		outputTokens: 120,
		costUsd: 0.0004,
	});
	const [call] = calls;
	expect(call?.prompt).toContain("Today is 2026-12-09.");
	expect(call?.prompt).toContain("Room 1 (12 seats), Open area (40 seats)");
	expect(call?.prompt.endsWith("Room 1 for 8 next Tuesday 10 to 12")).toBe(
		true,
	);
});

test("the model runs with no tools, no settings, no saved session, and only the env it needs", async () => {
	await draft("x", { run: answers(result({ structured_output: goodDraft })) });
	const options = calls[0]?.options as {
		tools: unknown[];
		settingSources: unknown[];
		persistSession: boolean;
		cwd: string;
		env: Record<string, string>;
		outputFormat: { type: string };
	};
	expect(options.tools).toEqual([]);
	expect(options.settingSources).toEqual([]);
	expect(options.persistSession).toBe(false);
	expect(options.outputFormat.type).toBe("json_schema");
	// The server's secrets aren't passed on: only these names.
	const allowed = ["PATH", "HOME", "CLAUDE_CODE_OAUTH_TOKEN"];
	if (process.platform === "win32")
		allowed.push(
			"SystemRoot",
			"USERPROFILE",
			"APPDATA",
			"LOCALAPPDATA",
			"TEMP",
			"TMP",
		);
	expect(Object.keys(options.env).sort()).toEqual(allowed.sort());
	expect(options.env.HOME).toBe(options.cwd);
	// The throwaway home is gone afterwards.
	expect(existsSync(options.cwd)).toBe(false);
});

test("no token: a clear message, and nothing runs", async () => {
	for (const token of [undefined, ""]) {
		const error = await draft("x", { token, run: answers() }).catch((e) => e);
		expect(error).toBeInstanceOf(DraftError);
		expect(error.reason).toBe("noToken");
		expect(error.message).toContain("claude setup-token");
	}
	expect(calls).toEqual([]);
});

test("a draft that doesn't fit is refused, never passed on", async () => {
	for (const wrong of [
		{ ...goodDraft, space: "Room 9" },
		{ ...goodDraft, people: "eight" },
		"Sure, Room 1 on Tuesday!",
		undefined,
	]) {
		const error = await draft("x", {
			run: answers(result({ structured_output: wrong })),
		}).catch((e) => e);
		expect(error.reason).toBe("invalidDraft");
	}
});

test("too slow: stopped at the timeout with its own message, home removed", async () => {
	const error = await draft("x", {
		timeoutMs: 50,
		// Like the SDK: nothing arrives until the abort ends the stream.
		run: fakeRun(async function* ({ options }) {
			const { signal } = options.abortController as AbortController;
			await new Promise((resolve) => signal.addEventListener("abort", resolve));
			throw new Error("aborted");
		}),
	}).catch((e) => e);
	expect(error.reason).toBe("timeout");
	expect(error.message).toBe("The draft took longer than 0 seconds.");
	expect(existsSync(calls[0]?.options.cwd as string)).toBe(false);
});

test("the token never appears in an error", async () => {
	const error = await draft("x", {
		run: fakeRun(async function* () {
			yield { type: "system", subtype: "init" };
			throw new Error(`401 Unauthorized for token ${TOKEN} (${TOKEN})`);
		}),
	}).catch((e) => e);
	expect(error.reason).toBe("failed");
	expect(error.message).toBe(
		"Error: 401 Unauthorized for token [token] ([token])",
	);
	expect(error.stack).not.toContain(TOKEN);
});

test("a model that stops with an error is a failure, not a draft", async () => {
	const error = await draft("x", {
		run: answers({
			type: "result",
			subtype: "error_max_turns",
			is_error: true,
		}),
	}).catch((e) => e);
	expect(error.reason).toBe("failed");
});
