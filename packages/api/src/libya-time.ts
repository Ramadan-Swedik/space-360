// Libya is UTC+2 all year (no daylight saving), so a calendar day there is
// always 24 hours, from 00:00+02:00 to the next 00:00+02:00.
const LIBYA_OFFSET = "+02:00";
const DAY_MS = 24 * 60 * 60 * 1000;

// The instants a Libyan calendar day covers, end excluded, e.g.
// "2026-12-08" → 2026-12-07T22:00Z up to 2026-12-08T22:00Z.
// Today's date in Libya, e.g. "2026-12-09", whatever the server's zone.
export const libyaToday = (now = new Date()) =>
	new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);

export function libyaDay(date: string): { start: Date; end: Date } {
	const start = new Date(`${date}T00:00:00${LIBYA_OFFSET}`);
	return { start, end: new Date(start.getTime() + DAY_MS) };
}
