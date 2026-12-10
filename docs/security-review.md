# Security review: Day 10 (login, roles, applications)

What was checked before the Day 10 branches were merged, what was found, and what was done about each finding. Scope: everything from `web/arabic-rtl` through `security/review` that isn't on `main`.

## 1. Secrets

**Git history, every branch** (2026-12-09):

```sh
git log --all -p | grep -nE "^\+.*(PASSWORD=.+|SECRET=.+|postgres://[^:]+:[^@]+@|sk_live|re_[A-Za-z0-9]{20,}|BEGIN (RSA|OPENSSH|PRIVATE))"
git log --all --name-only --format="" | grep -E "(^|/)\.env($|\.)" | sort -u
```

- No password, key, token or database URL with a password was ever committed. The only match in the history is the starter's empty `BETTER_AUTH_SECRET=`.
- The only env files ever committed are the four varlock schemas (`apps/server`, `apps/web`, `packages/api`, `packages/db`), which name the variables and hold no values.
- The tests' Better Auth secret (`packages/api/src/test/auth-helpers.ts`) is a made-up string used only against the `_test` database.

**Keeping it that way:**

- `.gitignore` ignores every `.env` file but the schemas. Before, `.env*.local` let `.env.production` through.
- `.claude/settings.json` denies Claude Code reading the `.env` files and running `git add -f`, so a secret can't reach a prompt or a commit by accident.
- varlock treats every value as sensitive unless marked `@public`, and its leak guard stops any response that contains one (CLAUDE.md, Environment).
- Staff passwords are typed at a prompt (`bun run staff:set`), never passed as an argument or kept in a file.

## 2. How the review was done

A fresh agent, with no part in writing the code, was given the diff and the OWASP Top 10:2025 checklist (A01 access control, A07 authentication, A02 misconfiguration, A05 injection) and asked for concrete findings, each tied to a line with a failure scenario. Each finding is decided below: fixed (its own commit) or not, with the reason.

## 3. Findings

Five findings and three notes. Each was checked against the code before deciding; a fix comes with a test that fails without it.

| # | Finding | OWASP | Severity | Decision |
|---|---|---|---|---|
| 1 | Someone who signs up first with a future staff address keeps their password and login when it's made staff | A07, A01 | High | **Fixed**, `8334f75` |
| 2 | Better Auth's admin endpoints skip the 8-hour staff login; impersonation hands out a fresh login | A07, A01 | Medium | **Fixed**, `ba2760f` |
| 3 | The sign-in rate limit trusts `X-Forwarded-For` | A07 | Medium | **Open until deployment** |
| 4 | Signing out leaves the last person's data in the cache | A01 | Low | **Fixed**, `77c98d6` |
| 5 | `staff:set` shows the password as it's typed | A07 | Low | **Fixed**, `04307cc` |
| 6 | A huge page number overflows OFFSET (500) | A05 | Info | **Not a bug** |
| 7 | An agent can still read `.env` through the shell | A02 | Info | **Accepted** |
| 8 | SameSite=Lax treats sibling subdomains as the same site | A01 | Info | **Accepted**, with a condition |

### 1. A staff address taken before the venue makes it staff (fixed)

Sign-up checks no email, so anyone can sign up as `desk@…` with their own password. `staff:set` then changed only the role: the taker kept their password and login, and became reception, with every applicant's name and email.

Now an existing account made staff needs a new password, which replaces the old one, and every login on the account ends (any role change ends them). Test: `auth.test.ts`, "someone who signed up first with a staff address doesn't become staff", with real logins. The taker's login and password stop working, and the venue's password works.

Not done: email verification at sign-up. It needs an email service the venue doesn't have yet. When it has one, `requireEmailVerification` closes the gap for subscribers too.

### 2. The 8-hour staff login, around the side (fixed)

The limit was checked only on the API's staff routes. Better Auth's own `/api/auth/admin/*` took any login up to 30 days old, so an admin laptop left signed in could set roles and passwords, or impersonate a reception account and get a fresh login that passes the limit.

The limit now lives in `packages/auth/src/roles.ts`. A Better Auth before-hook applies it to every `/admin/` endpoint, and the admin role can no longer impersonate. Tests in `staff.test.ts`:

- A 9-hour-old admin login gets 401 on `set-role`; a fresh one gets 200.
- Impersonating gets 403 and makes no session.

### 3. Which address to count sign-in tries by (open until deployment)

Better Auth counts tries per client address, read from `X-Forwarded-For`. Without `trustedProxies` it believes any single value. So if the server's port is reachable past the proxy, a new header per try means no limit. If no address can be read in production, everyone shares one count, and one person can lock out all sign-ins.

The fix depends on the deployment, so it waits for it:

- Listen on `127.0.0.1` only (or firewall port 3000), so every request comes through Caddy.
- Set `advanced.ipAddress.trustedProxies` to Caddy's address.
- Run with `NODE_ENV=production`. The schema's default is `development`, where every request counts as `127.0.0.1`.
- Consider a limit per account as well as per address. Better Auth has none built in.

### 4. Sign-out left data behind (fixed)

Only a 401 emptied the query cache. `signOutAndForget()` (`apps/web/src/lib/sign-out.ts`) signs out, leaves the page, then clears the cache, in the same order as a 401. A failed sign-out keeps the person and their data. Tested with a real `QueryClient`.

### 5. The password on screen (fixed)

Bun's `prompt()` echoes, and `.trim()` changed passwords with spaces at the ends. `readSecret()` reads from a raw terminal with nothing echoed, keeps the password exactly as typed, and refuses piped input. The key handling is tested (`apps/server/src/scripts/read-secret.test.ts`).

### 6. Huge page numbers (not a bug)

The reviewer expected `?page=1e300` to overflow OFFSET and give a 500. Tried against the API: it's 400, because zod 4's `.int()` refuses anything past `Number.MAX_SAFE_INTEGER`. The largest page it lets through gives an OFFSET of about 1.8×10¹⁷, which fits PostgreSQL's bigint. A page past the last returns an empty list. No change.

### 7. `.env` through the shell (accepted)

`.claude/settings.json` denies the Read tool on `.env` files, but deny rules can't name every shell command that reads a file. The settings stop the accidental read. What actually keeps the secrets safe is that `.env` is never committed (checked above), and varlock's leak guard stops any response that contains one.

### 8. Sibling subdomains (accepted, with a condition)

The login cookie is SameSite=Lax, and the oRPC routes don't check `Origin` themselves (CORS allows one origin). A page on another subdomain of the venue's domain would count as the same site. This is fine as long as nothing else on that domain serves pages someone else can write to. If that changes, add an `Origin` check in front of `/rpc` and `/api`.

## 4. Checked and found sound

- **Roles come from the database**, with the session, on every request (no cookie cache). A demotion takes effect on the next request. REST `/api` and RPC `/rpc` run the same procedures, so both are guarded.
- **No IDOR:** `mine` filters by the session's user; `apply` takes the user from the session; `decide` and `list` are staff-only.
- **Sign-up can't set a role** (400 `FIELD_NOT_ALLOWED`). A CHECK constraint holds the known roles.
- **The 8-hour limit** uses `session.createdAt`, which the daily session renewal doesn't move.
- **Cookie:** HttpOnly, Secure, SameSite=Lax, 30 days.
- **Open redirect:** `returnPath()` refuses `//`, backslashes, schemes and `/login`. TanStack Router resolves `navigate({ href })` against the app's own origin.
- **Races:** deciding is one conditional `UPDATE`; one open application per person is a partial unique index.
- **Injection:** Drizzle parameterizes every query. Notes render as React text (a test puts `<script>` and `<img onerror>` in one). Notes are capped at 500 characters in zod and in the database.
- **Errors:** anything not an `ORPCError` leaves as a plain 500. A wrong password and an unknown email get the same answer.
