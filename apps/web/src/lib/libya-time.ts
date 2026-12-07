// The venue's clock. Times are shown in Libya's time zone whatever the
// device is set to, so a phone set to another zone still shows 09:00 for a
// 09:00 booking.
export const LIBYA_TIME_ZONE = "Africa/Tripoli";

const timeFormat = new Intl.DateTimeFormat("en-GB", {
	timeZone: LIBYA_TIME_ZONE,
	hour: "2-digit",
	minute: "2-digit",
	hourCycle: "h23",
});

// "09:30"
export function formatLibyaTime(instant: Date | number): string {
	return timeFormat.format(instant);
}

const isoDateFormat = new Intl.DateTimeFormat("en-CA", {
	timeZone: LIBYA_TIME_ZONE,
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
});

// The venue's calendar date for an instant, "2026-12-08".
export function libyaDate(instant: Date | number = Date.now()): string {
	return isoDateFormat.format(instant);
}

// Calendar arithmetic on "YYYY-MM-DD", with no time zone involved.
export function addDays(date: string, days: number): string {
	const day = new Date(`${date}T00:00:00Z`);
	day.setUTCDate(day.getUTCDate() + days);
	return day.toISOString().slice(0, 10);
}

const dayFormat = new Intl.DateTimeFormat("en-GB", {
	timeZone: "UTC",
	weekday: "long",
	day: "numeric",
	month: "long",
});

// "Tuesday 8 December" for "2026-12-08".
export function formatDay(date: string): string {
	return dayFormat.format(new Date(`${date}T00:00:00Z`));
}

const shortDayFormat = new Intl.DateTimeFormat("en-GB", {
	timeZone: LIBYA_TIME_ZONE,
	weekday: "short",
	day: "numeric",
	month: "short",
});

// "Tue 8 Dec, 09:00–11:00"
export function formatSlot(startsAt: Date, endsAt: Date): string {
	const sameDay = libyaDate(startsAt) === libyaDate(endsAt);
	const end = sameDay
		? formatLibyaTime(endsAt)
		: `${shortDayFormat.format(endsAt)} ${formatLibyaTime(endsAt)}`;
	return `${shortDayFormat.format(startsAt)}, ${formatLibyaTime(startsAt)}–${end}`;
}
