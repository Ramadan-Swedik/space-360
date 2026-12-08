import { libyanMobile } from "@space-360/api/inputs";

// A Libyan mobile number the way people here write it, "091 234 5678",
// however it was typed. Undefined when it isn't one.
export function formatLibyanMobile(typed: string): string | undefined {
	const digits = libyanMobile(typed)?.slice("+218".length);
	if (!digits) return undefined;
	return `0${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
}
