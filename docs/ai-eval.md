# Book by typing: the evaluation

An AI feature needs a test before it ships. This is ours: the course's ten booking sentences (`packages/ai/src/eval/booking-requests-10.json`), each with its right draft and a trap, run through the real model and scored field by field.

```sh
bun run ai:eval -- --save <name>     # needs CLAUDE_CODE_OAUTH_TOKEN in apps/server/.env
```

## How a draft is scored

Five fields are scored: the space, the date, the start, the end and how many people.

| Kind | When | Why it counts |
|---|---|---|
| **wrong** | The draft gives a value, and the right one is different | The form would show something the person didn't ask for |
| **guess** | The draft gives a value where the sentence said nothing | The worst kind: it looks chosen ("morning" turned into 09:00) |
| **missed** | The draft leaves out a value the sentence gave | The person has to fill it by hand, which is safe but slow |

A draft that fails (too slow, not JSON) fills nothing, so every field the sentence gave counts as missed.

## The runs

Claude through the Agent SDK, one prompt change at a time. Each change kept only if the count went down, and each is its own commit with these numbers.

| Run | Prompt change | Errors | Wrong | Missed | Guesses | Time | Cost |
|---|---|---|---|---|---|---|---|
| `baseline` | Today's date, the spaces, "fill only what the sentence says" | **4** | 0 | 4 | 0 | 52.7 s | $0.062 |
| `v1-desks` | + "a desk, a hot desk or a seat (مكتب) means Open area" | **2** | 0 | 2 | 0 | 45.2 s | $0.057 |
| `v2-one-desk` | + "one desk with no number of people is for 1 person" | **1** | 0 | 0 | 1 | 42.4 s | $0.057 |
| `v3-end-before-start` | + "an end at or before the start stays null; never swap them" | **0** | 0 | 0 | 0 | 41.8 s | $0.059 |
| `v3-repeat` | the same prompt again | **1** | 0 | 1 | 0 | 49.4 s | $0.050 |
| `v4-bare-hours` | + "a bare hour is read as the venue's day: from 10 to 1 is 10:00 to 13:00" | **0** | 0 | 0 | 0 | 42.7 s | $0.059 |
| `v4-repeat` | the same prompt again | **0** | 0 | 0 | 0 | 36.5 s | $0.045 |

**Before: 4 errors. After: 0, in two runs in a row.** Each run's drafts are in `packages/ai/src/eval/results/<run>.json`.

## What each change fixed

- **baseline → v1:** "A desk tomorrow morning" (R02) and "Hot desk for two" (R07) missed the space. The model didn't know the desks are the Open area.
- **v1 → v2:** "A desk tomorrow" (R02) and "نبي مكتب في المساحة المفتوحة" (R09) missed how many people. But "from 14:00 to 11:00" (R10) got worse: the end was copied as 11:00, although it's before the start.
- **v2 → v3:** stating the rule fixed R10. A second run then missed R03 "from 10 to 1": the model read 1 as before 10, so it left the end empty.
- **v3 → v4:** saying how a bare hour is read fixed R03, and R10 still keeps its end empty, because 11:00 has minutes and is taken as written.

## What this does and doesn't show

- **The model is not the same twice.** v3 scored 0, then 1, with the same prompt. That's why each change after v2 was run twice. Ten sentences are a small test: 0 errors here means the traps we know about are handled, not that the model is never wrong. The person still checks the form and presses Book.
- **No guesses in the final runs.** "morning" and "closing" stayed empty, "14 people in a room for 6" stayed 14 (the booking API refuses it, not the model), and an end before the start was left out, not swapped.
- **Cost:** about $0.05 and 40 s for ten drafts, so about half a cent and 4 s a draft. This is the Agent SDK's own figure. On a subscription, it's what the call would cost on the API, not a bill.
- **Models:** the SDK answers with Claude Sonnet 5.5, plus small calls of its own on Haiku 5.5.

## OpenRouter comparison (stretch)

`bun run ai:eval -- --via openrouter` sends the same prompt and schema through OpenRouter with an API key, the way a public version would work. The default model is `openai/gpt-6.2-sol`, picked because it's from another company, OpenRouter lists it with structured outputs, and it ranks 9th of 47 on the Vals Index (vals.ai has no extraction benchmark, so this is a rough guide). It needs `OPENROUTER_API_KEY` in `apps/server/.env`.

The first run failed all ten with 402: without `max_tokens`, OpenRouter reserves the model's whole output (65,536 tokens) against the credit, and a small balance can't cover it. A draft is a few hundred tokens, so the request now caps it at 2,000 (`OPENROUTER_MAX_TOKENS`).

| Run | Model | Errors | Time | Cost |
|---|---|---|---|---|
| `v4-repeat` | Claude, through the subscription (Agent SDK) | **0** | 36.5 s | $0.045 |
| `openrouter-v1` | `openai/gpt-6.2-sol`, through an API key | **0** | 20.9 s | $0.016 |

Both read all ten sentences right with the same prompt. Through OpenRouter a draft took about 2 s against about 4 s, and the run cost about a third (5,495 tokens in, 523 out). The Agent SDK starts a Claude Code process for every draft, which is most of its extra time. One run each on ten sentences shows that a public version on an API key would not lose accuracy on these sentences; it doesn't show which model is better on what people really type.
