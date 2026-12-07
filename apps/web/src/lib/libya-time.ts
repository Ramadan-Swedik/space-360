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
