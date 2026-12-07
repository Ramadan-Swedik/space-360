import { createAuth } from "@space-360/auth";
import { createDb } from "@space-360/db";

import { ENV } from "./env.server";

export const db = createDb(ENV);
export const auth = createAuth(ENV, db);
