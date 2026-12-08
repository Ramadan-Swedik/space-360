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
	errors: {
		network: "Can't reach the server. Check the connection and try again.",
		signedOut: "You're signed out. Sign in and try again.",
		notAllowed: "This isn't open to your account.",
		notFound: "It isn't there any more.",
		badInput: "Something in the form isn't right.",
		server: "The server ran into a problem. Try again in a moment.",
	},
	dashboard: {
		title: "Dashboard",
		welcome: "Welcome, {{name}}",
	},
};
