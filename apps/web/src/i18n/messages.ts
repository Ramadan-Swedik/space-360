import type { en } from "./en";

// Arabic must have every English key; it may add plural forms English
// doesn't have (_zero, _two, _few, _many).
type Shape<T> = {
	[K in keyof T]: T[K] extends string ? string : Shape<T[K]>;
} & { [plural: string]: unknown };

export type Messages = Shape<typeof en>;
