import type { QueryClient } from "@tanstack/react-query";

type SignOut = (options: {
	fetchOptions: { onSuccess: () => void | Promise<void> };
}) => Promise<unknown>;

// Signing out forgets everything this person's session loaded: their
// applications, their bookings, and on a staff laptop applicants' names
// and emails. Without this, the next person to sign in on the same tab
// saw the last one's data until it was fetched again. Like a 401
// (main.tsx), the page is left first, so it doesn't fetch it all back.
export function signOutAndForget({
	signOut,
	queryClient,
	leave,
}: {
	signOut: SignOut;
	queryClient: QueryClient;
	leave: () => Promise<unknown>;
}) {
	return signOut({
		fetchOptions: {
			onSuccess: async () => {
				await leave();
				queryClient.clear();
			},
		},
	});
}
