import { useTranslation } from "react-i18next";

import { currentLanguage, directionOf } from ".";

// The language on screen and its direction, re-rendering on a change.
export function useLanguage() {
	useTranslation();
	const language = currentLanguage();
	return { language, dir: directionOf(language) } as const;
}
