import { draftFromText } from "@space-360/ai";
import type { DraftBooking } from "@space-360/api/context";
import { createAuth } from "@space-360/auth";
import { createDb } from "@space-360/db";

import { ENV } from "./env.server";

export const db = createDb(ENV);
export const auth = createAuth(ENV, db);

// Typing a booking (Day 11) is on only with a Claude token in .env. The
// token stays here, on the server: it's passed to the model's own process
// and nowhere else.
const token = ENV.CLAUDE_CODE_OAUTH_TOKEN;
export const draftBooking: DraftBooking | undefined = token
	? (text, { today, spaces }) => draftFromText(text, { token, today, spaces })
	: undefined;
