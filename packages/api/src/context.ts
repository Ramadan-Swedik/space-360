import type { Session } from "@space-360/auth";
import type { Database } from "@space-360/db";

export type Context = {
  session: Session | null;
  db: Database;
};
