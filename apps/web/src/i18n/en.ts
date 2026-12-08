// The web app's words in English, the second language. ar.ts has the same
// keys (a test checks); Arabic adds plural forms English doesn't have.
export const en = {
	app: {
		name: "360 Space",
		description: "Book a seat, a room or a hall at 360 Space",
	},
	nav: {
		label: "Main",
		home: "Home",
		book: "Book",
		events: "Events",
		dashboard: "Dashboard",
	},
	language: {
		// Named in its own language, so whoever needs it can read it.
		other: "العربية",
		otherCode: "ar",
	},
	theme: {
		toggle: "Change the theme",
		light: "Light",
		dark: "Dark",
		system: "Same as the device",
	},
	account: {
		signIn: "Sign in",
		mine: "My account",
		signOut: "Sign out",
	},
	home: {
		apiStatus: "Server",
		checking: "Checking…",
		connected: "Connected",
		disconnected: "Can't reach the server",
	},
	dashboard: {
		title: "Dashboard",
		welcome: "Welcome, {{name}}",
	},
};
