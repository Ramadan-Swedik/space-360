import { expect, test } from "bun:test";

import { apiWords } from "../messages";

const PLURAL = /_(zero|one|two|few|many|other)$/;

test("every message the API sends has Arabic and English words", () => {
	const keys = (words: object) =>
		[
			...new Set(Object.keys(words).map((key) => key.replace(PLURAL, ""))),
		].sort();
	expect(keys(apiWords.ar)).toEqual(keys(apiWords.en));
});

test("an Arabic message with a count has all six plural forms", () => {
	const counted = Object.keys(apiWords.en)
		.filter((key) => key.endsWith("_other"))
		.map((key) => key.replace(PLURAL, ""));
	for (const base of counted) {
		const forms = Object.keys(apiWords.ar)
			.filter((key) => key.replace(PLURAL, "") === base && PLURAL.test(key))
			.map((key) => PLURAL.exec(key)?.[1])
			.sort();
		expect({ base, forms }).toEqual({
			base,
			forms: ["few", "many", "one", "other", "two", "zero"],
		});
	}
});
