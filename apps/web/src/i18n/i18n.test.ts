import { describe, expect, test } from "bun:test";

import { ar } from "./ar";
import { en } from "./en";
import { currentLanguage, i18n, setLanguage } from "./index";

const PLURAL = /_(zero|one|two|few|many|other)$/;

// Every key, with Arabic's extra plural forms folded into one.
function keysOf(messages: object, prefix = ""): string[] {
	return Object.entries(messages).flatMap(([key, value]) =>
		typeof value === "string"
			? [`${prefix}${key.replace(PLURAL, "")}`]
			: keysOf(value, `${prefix}${key}.`),
	);
}

describe("the words", () => {
	test("Arabic and English have the same keys", () => {
		expect([...new Set(keysOf(ar))].sort()).toEqual(
			[...new Set(keysOf(en))].sort(),
		);
	});

	test("every Arabic plural has the six forms Arabic counts with", () => {
		const forms = new Map<string, Set<string>>();
		for (const key of flat(ar)) {
			const match = PLURAL.exec(key);
			if (!match) continue;
			const base = key.replace(PLURAL, "");
			forms.set(base, (forms.get(base) ?? new Set()).add(match[1] as string));
		}
		for (const [base, found] of forms) {
			expect({ base, forms: [...found].sort() }).toEqual({
				base,
				forms: ["few", "many", "one", "other", "two", "zero"],
			});
		}
	});
});

function flat(messages: object, prefix = ""): string[] {
	return Object.entries(messages).flatMap(([key, value]) =>
		typeof value === "string"
			? [`${prefix}${key}`]
			: flat(value, `${prefix}${key}.`),
	);
}

describe("the language", () => {
	test("Arabic lays the page out right to left, English left to right", async () => {
		await setLanguage("ar");
		expect(document.documentElement.lang).toBe("ar");
		expect(document.documentElement.dir).toBe("rtl");
		expect(i18n.t("nav.book")).toBe("احجز");

		await setLanguage("en");
		expect(document.documentElement.dir).toBe("ltr");
		expect(i18n.t("nav.book")).toBe("Book");
	});

	test("the choice is kept on the device", async () => {
		await setLanguage("ar");
		expect(localStorage.getItem("space360.language")).toBe("ar");
		expect(currentLanguage()).toBe("ar");
	});
});
