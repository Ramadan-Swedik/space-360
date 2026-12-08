import "i18next";

import type { en } from "./en";

// t("nav.book") is checked against the English words, the source.
declare module "i18next" {
	interface CustomTypeOptions {
		defaultNS: "web";
		resources: { web: typeof en };
	}
}
