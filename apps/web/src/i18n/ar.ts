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
	errors: {
		network: "تعذّر الوصول إلى الخادم. تحقّق من الاتصال وحاول مرة أخرى.",
		signedOut: "خرجتَ من حسابك. سجّل الدخول وحاول مرة أخرى.",
		notAllowed: "هذا غير متاح لحسابك.",
		notFound: "لم يعد موجودًا.",
		badInput: "في النموذج شيء غير صحيح.",
		server: "حدثت مشكلة في الخادم. حاول بعد قليل.",
	},
	dashboard: {
		title: "لوحة التحكم",
		welcome: "أهلًا، {{name}}",
	},
};
