import type { BookingDraft, DraftSpace, DraftUsage } from "@space-360/ai";
import type { Session } from "@space-360/auth";
import type { Database } from "@space-360/db";

export type Context = {
	session: Session | null;
	db: Database;
	// Drafts a booking from a typed sentence (packages/ai). Only there when
	// the server has a Claude token; tests pass a fake.
	draftBooking?: DraftBooking;
};

export type DraftBooking = (
	text: string,
	choices: { today: string; spaces: DraftSpace[] },
) => Promise<{ draft: BookingDraft; usage: DraftUsage }>;
