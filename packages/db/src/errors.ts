// The PostgreSQL error behind a failed query, or undefined if it wasn't one.
// Drizzle wraps the driver's error in .cause, so walk down to it.
// Codes used here: 23P01 = an EXCLUDE rule (bookings_no_overlap),
// 23514 = a CHECK failed, 23505 = a unique value repeated, 23503 = a
// foreign key points at nothing.
export function pgError(
	error: unknown,
): { code: string; constraint?: string } | undefined {
	let current: unknown = error;
	while (current && typeof current === "object") {
		if ("code" in current && typeof current.code === "string") {
			const constraint =
				"constraint" in current && typeof current.constraint === "string"
					? current.constraint
					: undefined;
			return { code: current.code, constraint };
		}
		current = "cause" in current ? current.cause : undefined;
	}
	return undefined;
}
