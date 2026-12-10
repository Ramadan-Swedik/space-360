import { latinDigits } from "@space-360/api/inputs";

import { formatLibyanMobile } from "@/lib/phone";

import type { AttendeeValues } from "./form-values";

// Something that looks like a phone number, valid or not: digits with the
// usual separators. A wrong one still goes in the phone box, so the form
// can say what's wrong with it on that row.
const PHONE_LIKE = /^(?:\+|00)?\d[\d\s\-().]{5,}$/;
const NAME_THEN_PHONE = /^(.*\D)\s+((?:\+|00)?\d[\d\s\-().]{5,})$/;
const PHONE_THEN_NAME = /^((?:\+|00)?\d[\d\s\-().]{5,}\d)\s+(\D.*)$/;
const HEADER = /\b(name|phone|mobile)\b|الاسم|الهاتف|رقم/i;

// People pasted from a spreadsheet or a message, one per line: a name and a
// phone in either order, split by a tab, a comma or a semicolon, or only by
// a space, in Arabic too (، and ؛, Arabic-Indic digits). A good number comes
// out as "091 234 5678". Blank lines and a header line ("Name, Phone") are
// skipped.
export function parseAttendees(text: string): AttendeeValues[] {
	const people: AttendeeValues[] = [];
	for (const line of text.split(/\r?\n/)) {
		const person = parseLine(latinDigits(line).trim());
		if (person) people.push(person);
	}
	return people;
}

function parseLine(line: string): AttendeeValues | undefined {
	if (!line) return undefined;
	const cells = line
		.split(/[\t,;،؛]/)
		.map((cell) => cell.trim())
		.filter(Boolean);
	let fullName: string;
	let phone: string;
	const phoneAt = cells.findIndex((cell) => PHONE_LIKE.test(cell));
	if (phoneAt !== -1) {
		phone = cells[phoneAt] as string;
		fullName = cells.filter((_, index) => index !== phoneAt).join(" ");
	} else {
		const joined = cells.join(" ");
		const nameFirst = NAME_THEN_PHONE.exec(joined);
		const phoneFirst = PHONE_THEN_NAME.exec(joined);
		if (nameFirst) [, fullName = "", phone = ""] = nameFirst;
		else if (phoneFirst) [, phone = "", fullName = ""] = phoneFirst;
		else if (HEADER.test(joined)) return undefined;
		else [fullName, phone] = [joined, ""];
	}
	fullName = fullName.replace(/\s+/g, " ").trim();
	phone = phone.trim();
	return { fullName, phone: formatLibyanMobile(phone) ?? phone };
}
