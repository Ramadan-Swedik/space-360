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
	form: {
		// The error summary's title, and how it names a field: "Person 4,
		// Phone: " ({{group}}, {{field}}: the problem).
		fixThese: "Fix these to continue",
		listSeparator: ", ",
		fieldAndProblem: "{{field}}: {{problem}}",
		checking: "Checking…",
		loadingSpaces: "Loading spaces…",
		outOfService: "{{space}} (out of service)",
		layoutSeats_one: "{{layout}} · seats {{count}}",
		layoutSeats_other: "{{layout}} · seats {{count}}",
		pickLayout: "Pick a layout",
		oneFewer: "One fewer",
		oneMore: "One more",
	},
	query: {
		loading: "Loading",
		loadingMore: "Loading…",
		refreshing: "Refreshing…",
		tryAgain: "Try again",
		tryingAgain: "Trying again…",
		refreshFailed: "Couldn't refresh. Showing what loaded at {{time}}.",
		updated: "Updated {{time}}",
		refreshFailedToast: "Couldn't refresh: {{reason}}",
		retry: "Retry",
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
