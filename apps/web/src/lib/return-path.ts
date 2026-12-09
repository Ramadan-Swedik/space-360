// Where to go back to after signing in: a path on this site, or nothing.
// "//evil.example" and "https://evil.example" would send a person to
// another site with our sign-in page in their history (an open redirect),
// and a backslash is read as a slash by browsers, so those are refused.
export function returnPath(value: unknown): string | undefined {
	if (typeof value !== "string" || !value.startsWith("/")) return undefined;
	if (value.startsWith("//") || value.includes("\\")) return undefined;
	if (value.startsWith("/login")) return undefined;
	return value;
}
