import { orpc } from "@/utils/orpc";

// The events domain. A link's answer can change as soon as another
// organizer takes it, so it's trusted for 10 s: long enough that a person
// typing back and forth over the same link asks once.
export const eventQueries = {
	slugFree: (slug: string) =>
		orpc.events.slugFree.queryOptions({ input: { slug }, staleTime: 10_000 }),
};
