import { adminClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

import { ENV } from "../env";

// adminClient types the user's role. Who may do what is still decided by
// the server; the role here only picks what to show.
export const authClient = createAuthClient({
	baseURL: ENV.VITE_SERVER_URL,
	plugins: [adminClient()],
});
