import { apiWords } from "@space-360/api/messages";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import { ar } from "./ar";
import { en } from "./en";

// Arabic first, English second (docs/design.md). The choice is kept on the
// device; a first visit gets Arabic whatever the browser is set to, since
// most phones here are set to English or French.
export const LANGUAGES = ["ar", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

const STORAGE_KEY = "space360.language";

const isLanguage = (value: unknown): value is Language =>
	LANGUAGES.includes(value as Language);

export const directionOf = (language: Language) =>
	language === "ar" ? "rtl" : "ltr";

function savedLanguage(): Language {
	try {
		const saved = localStorage.getItem(STORAGE_KEY);
		return isLanguage(saved) ? saved : "ar";
	} catch {
		return "ar";
	}
}

// The page's lang and dir follow the language: screen readers pick the
// voice from lang, and the layout mirrors from dir.
function applyToPage(language: Language) {
	document.documentElement.lang = language;
	document.documentElement.dir = directionOf(language);
}

i18n.on("languageChanged", (language) => {
	if (isLanguage(language)) applyToPage(language);
});

void i18n.use(initReactI18next).init({
	// "api": what the server can say (packages/api/src/messages.ts). Its
	// refusals carry those keys, so they're looked up there when the app's
	// own words don't have them.
	resources: {
		ar: { web: ar, api: apiWords.ar },
		en: { web: en, api: apiWords.en },
	},
	lng: savedLanguage(),
	fallbackLng: "ar",
	defaultNS: "web",
	fallbackNS: "api",
	ns: ["web", "api"],
	// React escapes what it renders.
	interpolation: { escapeValue: false },
	initAsync: false,
});

export function currentLanguage(): Language {
	return isLanguage(i18n.language) ? i18n.language : "ar";
}

export async function setLanguage(language: Language) {
	try {
		localStorage.setItem(STORAGE_KEY, language);
	} catch {
		// Private mode: the choice lasts until the tab closes.
	}
	await i18n.changeLanguage(language);
}

export { i18n };
