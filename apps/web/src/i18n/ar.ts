import type { Messages } from "./messages";

// The web app's words in Arabic, the first language. Same keys as en.ts.
export const ar: Messages = {
	app: {
		name: "360 Space",
		description: "احجز مقعدًا أو غرفة أو قاعة في 360 Space",
	},
	nav: {
		label: "التنقل الرئيسي",
		home: "الرئيسية",
		book: "احجز",
		events: "الفعاليات",
		dashboard: "لوحة التحكم",
	},
	language: {
		other: "English",
		otherCode: "en",
	},
	theme: {
		toggle: "تغيير المظهر",
		light: "فاتح",
		dark: "داكن",
		system: "حسب الجهاز",
	},
	account: {
		signIn: "تسجيل الدخول",
		mine: "حسابي",
		signOut: "تسجيل الخروج",
	},
	home: {
		apiStatus: "الخادم",
		checking: "جارٍ التحقق…",
		connected: "متصل",
		disconnected: "تعذّر الوصول إلى الخادم",
	},
	dashboard: {
		title: "لوحة التحكم",
		welcome: "أهلًا، {{name}}",
	},
};
