import { expect, test } from "bun:test";

import { pressKeys } from "./read-secret";

const typeAll = (...chunks: string[]) =>
	chunks.reduce(
		(state, chunk) => (state.done ? state : pressKeys(state.typed, chunk)),
		{
			typed: "",
		} as ReturnType<typeof pressKeys>,
	);

test("Enter ends the password, kept exactly as typed", () => {
	expect(typeAll(" a long ", "pass phrase \r")).toEqual({
		typed: " a long pass phrase ",
		done: "entered",
	});
});

test("Backspace takes back one character, even an Arabic one", () => {
	expect(typeAll("كلمةx\u007f", "\b", "ة\r")).toEqual({
		typed: "كلمة",
		done: "entered",
	});
});

test("Ctrl+C cancels and keeps nothing", () => {
	expect(typeAll("secret", "\u0003")).toEqual({ typed: "", done: "cancelled" });
});

test("arrow keys and other control keys type nothing", () => {
	expect(typeAll("ab\u001b[D\u001bOP", "\tc\u001b[3~")).toEqual({
		typed: "abc",
	});
});
