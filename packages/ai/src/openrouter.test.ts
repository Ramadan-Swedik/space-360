import { expect, test } from "bun:test";

import { DraftError } from "./draft";
import {
	draftViaOpenRouter,
	OPENROUTER_MAX_TOKENS,
	OPENROUTER_MODEL,
} from "./openrouter";

// Tests never call OpenRouter: fetch is a fake that answers like it does
// and records what it was sent.
const KEY = "sk-or-v1-test-key-1234567890";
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

type Sent = { url: string; init: RequestInit };

function fakeFetch(answer: () => Response | Promise<Response>) {
	const sent: Sent[] = [];
	const send = (async (url: string, init: RequestInit) => {
		sent.push({ url, init });
		return answer();
	}) as unknown as typeof fetch;
	return { sent, send };
}

const completion = (content: string, status = 200) =>
	Response.json(
		{
			model: "openai/gpt-6.2-sol",
			choices: [{ message: { content } }],
			usage: { prompt_tokens: 210, completion_tokens: 40, cost: 0.0008 },
		},
		{ status },
	);

// A key of undefined is how a missing OPENROUTER_API_KEY arrives.
const draw = (
	send: typeof fetch,
	{ apiKey }: { apiKey?: string } = { apiKey: KEY },
) =>
	draftViaOpenRouter("Room 1 for 8 on the 15th, 10 to 12", {
		apiKey,
		today: "2026-12-10",
		spaces,
		fetch: send,
	});

test("the same prompt and schema, strict, with the key only in the header", async () => {
	const { sent, send } = fakeFetch(() => completion(JSON.stringify(goodDraft)));
	const { draft, usage } = await draw(send);

	expect(draft).toEqual(goodDraft);
	expect(usage).toMatchObject({
		model: "openai/gpt-6.2-sol",
		inputTokens: 210,
		outputTokens: 40,
		costUsd: 0.0008,
	});
	expect(sent).toHaveLength(1);
	const [{ init }] = sent as [Sent];
	const body = JSON.parse(String(init.body));
	expect(body.model).toBe(OPENROUTER_MODEL);
	expect(body.messages[0].content).toContain("Today is 2026-12-10.");
	expect(body.response_format.json_schema.strict).toBe(true);
	expect(
		body.response_format.json_schema.schema.properties.space.anyOf[0].enum,
	).toEqual(["Room 1", "Open area"]);
	expect(body.provider).toEqual({ require_parameters: true });
	// Without a cap OpenRouter reserves the model's whole output (65,536
	// tokens) against the credit, and a small balance answers 402.
	expect(body.max_tokens).toBe(OPENROUTER_MAX_TOKENS);
	expect(String(init.body)).not.toContain(KEY);
	expect((init.headers as Record<string, string>).Authorization).toBe(
		`Bearer ${KEY}`,
	);
});

test("no key: a clear error, and nothing is sent", async () => {
	const { sent, send } = fakeFetch(() => completion("{}"));
	const error = await draw(send, {}).catch((e) => e);
	expect(error).toBeInstanceOf(DraftError);
	expect(error.reason).toBe("noToken");
	expect(sent).toEqual([]);
});

test("a draft that doesn't fit the schema, or isn't JSON, is refused", async () => {
	const wrongSpace = fakeFetch(() =>
		completion(JSON.stringify({ ...goodDraft, space: "Roof" })),
	);
	expect((await draw(wrongSpace.send).catch((e) => e)).reason).toBe(
		"invalidDraft",
	);

	const notJson = fakeFetch(() => completion("Sure! Here's your booking"));
	expect((await draw(notJson.send).catch((e) => e)).reason).toBe(
		"invalidDraft",
	);
});

test("an error from OpenRouter never carries the key", async () => {
	const { send } = fakeFetch(() =>
		Response.json(
			{ error: { message: `Invalid key ${KEY}` } },
			{ status: 401 },
		),
	);
	const error = await draw(send).catch((e) => e);
	expect(error.reason).toBe("failed");
	expect(error.message).toContain("401");
	expect(error.message).not.toContain(KEY);
	expect(error.stack).not.toContain(KEY);
});

test("too slow: stopped, with its own reason", async () => {
	const send = ((_url: string, init: RequestInit) =>
		new Promise((_, reject) => {
			init.signal?.addEventListener("abort", () =>
				reject(new Error("aborted")),
			);
		})) as unknown as typeof fetch;
	const error = await draftViaOpenRouter("Room 1 tomorrow", {
		apiKey: KEY,
		today: "2026-12-10",
		spaces,
		timeoutMs: 20,
		fetch: send,
	}).catch((e) => e);
	expect(error.reason).toBe("timeout");
});
