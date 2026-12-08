import {
	type StandardSchemaV1,
	type StandardSchemaV1Issue,
	standardSchemaValidators,
} from "@tanstack/react-form";

type FieldIssues = Record<string, StandardSchemaV1Issue[]>;

// A form's schema, for validators.onChange, that hands back the same error
// array for a field while its messages stay the same. TanStack Form updates
// a field whose new error isn't === the last one, and a schema makes new
// arrays on every run: without this, every field with an error re-renders
// at each keystroke anywhere in the form. Sync schemas only.
export function stableSchema<TValues>(
	schema: StandardSchemaV1<TValues, unknown>,
) {
	let last: FieldIssues = {};
	return ({ value }: { value: TValues }) => {
		const result = standardSchemaValidators.validate(
			{ value, validationSource: "form" },
			schema as StandardSchemaV1,
		);
		const kept: FieldIssues = {};
		for (const [name, issues] of Object.entries(result?.fields ?? {})) {
			const before = last[name];
			kept[name] = before && sameMessages(before, issues) ? before : issues;
		}
		last = kept;
		return result && { form: kept, fields: kept };
	};
}

// A message is a key and its params ("hallSeats", { count: 64 }): the
// same key with another count says something else.
const sameMessages = (a: StandardSchemaV1Issue[], b: StandardSchemaV1Issue[]) =>
	a.length === b.length &&
	a.every(
		(issue, index) =>
			issue.message === b[index]?.message &&
			JSON.stringify(paramsOf(issue)) === JSON.stringify(paramsOf(b[index])),
	);

const paramsOf = (issue: StandardSchemaV1Issue | undefined) =>
	issue && "params" in issue ? issue.params : undefined;
