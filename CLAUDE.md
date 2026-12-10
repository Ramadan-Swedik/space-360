# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

360 Space is a coworking venue system: bookings, subscriptions, gate passes, events and printing. `docs/design.md` is the source of truth for what gets built: the data model, the rules and the build order. When the code and the design disagree, update `docs/design.md` in the same change. The venue is in Libya (UTC+2) and prices are in LYD.

## Commands

Bun workspaces + Turborepo. Run everything from the repo root unless noted.

```sh
bun install                 # also runs varlock codegen (src/env.ts in web, server, db)
bun run dev                 # web on :3001, server on :3000
bun run dev:server          # or dev:web
bun run check-types
bun biome check .           # lint + format check; `bun run check` writes the fixes
bun run test                # db, then api, then web tests
bun run ai:eval             # the ten booking sentences through the model; needs CLAUDE_CODE_OAUTH_TOKEN
```

`ai:eval` takes `--model <id>`, `--only R01,R02` and `--save <name>` (writes `packages/ai/src/eval/results/<name>.json`). Each run calls the model ten times on the token's subscription, so run it on purpose, not in a loop.

One test file or one test: run `bun test` inside the package.

```sh
cd packages/db && bun test src/test/bookings.test.ts
cd packages/api && bun test -t "409"
```

Database:

```sh
bun run db:generate                                        # migration from schema changes
cd packages/db && bun x drizzle-kit generate --custom --name <name>   # empty SQL migration to write by hand
cd packages/db && bun x drizzle-kit migrate               # apply migrations
bun run db:seed                                            # floors, spaces, layouts, plans; safe to re-run
bun run seed:smoke                                         # one account per role for smoke tests (local only; passwords in README)
bun run auth:generate                                      # regenerate packages/db/src/schema/auth.ts
bun run env:generate                                       # after editing a .env.schema
```

- **Never use `db:push`.** It skips the hand-written SQL migrations (`btree_gist`, the `bookings_no_overlap` EXCLUDE constraint) and would drop them.
- `bun run db:migrate` fails through turbo without a TTY ("Cannot run interactive task"). Use the `drizzle-kit migrate` line above.
- Local setup (the `space360` role and the `space360` + `space360_test` databases) is in the README.

## Architecture

```
apps/server     Hono on Bun: mounts Better Auth, oRPC (RPC + REST)
apps/web        React + TanStack Router + TanStack Query, Vite, PWA
packages/api    oRPC procedures and routers (no HTTP code)
packages/auth   createAuth(): Better Auth with the Drizzle adapter
packages/db     Drizzle schema, relations, migrations, seed, test helpers
packages/ai     draftFromText(): a typed sentence to a booking draft (Claude Agent SDK), and its eval
packages/ui     shared shadcn/ui components
packages/config shared tsconfig
```

### One router, three entry points

`packages/api/src/routers/index.ts` exports `appRouter`. `apps/server/src/index.ts` serves it in this order:

1. `/api/auth/*` goes to Better Auth. It's registered first, so the `/api` handler never sees it.
2. `/rpc` serves the RPC protocol. The web app uses it.
3. `/api` serves REST through `OpenAPIHandler`. A procedure gets a REST route only when it declares `.route({ method, path })`, for example `POST /api/bookings` and `GET /api/health`. Docs are at `/api/docs` and the spec at `/api/spec.json`.

The context is `{ session, db }`. In `packages/api/src/index.ts`: `protectedProcedure` refuses 401 when there's no session user (an expired session or a forged cookie arrives as none); `staffProcedure` also refuses 403 to anyone not reception or admin, and 401 to a staff login older than 8 hours (`STAFF_LOGIN_HOURS` in `packages/auth/src/roles.ts`; Better Auth's `/api/auth/admin/*` endpoints refuse such a login too, and no role may impersonate). Roles are in `packages/auth/src/roles.ts` (Better Auth's admin plugin); staff are made with `bun run staff:set`, never by signing up. API tests fake a session with `sessionOf(id, { role })`; `test/staff.test.ts` and `test/auth.test.ts` use real Better Auth logins (`realAuth(db)` in `test/auth-helpers.ts`). Errors leave as `ORPCError` codes: `CONFLICT` becomes 409, `NOT_FOUND` 404, `BAD_REQUEST` 400, `UNAUTHORIZED` 401, `FORBIDDEN` 403, `SERVICE_UNAVAILABLE` 503. A change to one row (`PATCH /api/applications/{id}`) is one conditional `UPDATE ... WHERE status IN (...)`, so two people acting at once get one 200 and one 409.

### Book by typing (packages/ai)

`POST /api/bookings/draft` (`routers/booking-draft.ts`) turns a sentence into a draft for the booking form; it never books. The model is reached only through the context's `draftBooking`, which `apps/server/src/services.ts` sets only when `CLAUDE_CODE_OAUTH_TOKEN` is in `.env`; without it the route answers 503 `draftingOff`. `draftFromText()` runs the model with no tools, no settings, a temporary home and an exact env (none of the server's secrets), stops it after 60 s, validates the answer with the Zod schema in `draft-schema.ts` and scrubs the token from errors. Tests pass a fake `run` (ai) or a fake `draftBooking` (`callApi`), so no test calls a model. On the web, `formFromDraft()` fills only what the sentence said and lists the rest. The server bundle keeps `@anthropic-ai/claude-agent-sdk` external (it's a direct server dependency): the SDK finds its CLI next to its own file, so bundled into `dist/` (or `bun run compile`) it can't start one, and every draft fails. Why it's built this way: `docs/ai-decision.md`.

A change to the prompt or the schema is measured: run `ai:eval` before and after and put both counts in the commit message and `docs/ai-eval.md`.

### The database enforces the rules

Booking invariants live in PostgreSQL, not only in TypeScript:

- `bookings.period` is a generated `tstzrange(starts_at, ends_at, '[)')`. It must be STORED, because PostgreSQL 18 makes generated columns VIRTUAL by default and those can't be indexed.
- `bookings_no_overlap` is an `EXCLUDE USING gist` over `(space_id, period)` for active statuses (held, confirmed, checked_in). It's in a hand-written migration because Drizzle can't express it.
- CHECK constraints cover one owner (a user or a walk-in name), positive headcount, sign-up slugs only on events and non-negative prices. A composite FK keeps a booking's layout tied to its own space.

The API maps database errors to HTTP errors with `pgError()` from `@space-360/db/errors`. It walks `.cause` and returns `{ code, constraint }`. For example, `23P01` (exclusion) becomes 409 "already booked". When you add an invariant, add the constraint in a migration, then map its error code in the procedure.

Import tables from `@space-360/db/schema/index`. Relations use Drizzle 1.0 relations v2: `defineRelationsPart` in `packages/db/src/relations.ts`.

### Tests use a real database

- Tests run against `<DATABASE_URL database>_test`. `freshTestDb()` in `packages/db/src/test/helpers.ts` drops the schema, applies every migration, and refuses any database not named `*_test`.
- Both packages wipe the same test database, so turbo's `test` task depends on `^test`, which runs db before api. Don't run the two packages' tests at the same time.
- API tests don't start a server. They call `new OpenAPIHandler(appRouter).handle(request, { prefix: "/api", context: { db, session } })` with a fake session.
- Tests in a file share one database: clean up rows in `afterEach` so the EXCLUDE rule doesn't block later tests.

### Environment (varlock)

- `apps/server/.env.schema` is the main schema. `packages/db` and `packages/api` import `NODE_ENV` and `DATABASE_*` from it.
- Values are sensitive by default. The leak guard kills any response containing a sensitive value, so anything that must appear in a response (like `BETTER_AUTH_URL` in the OpenAPI spec) needs `@public`.
- `bunfig.toml` sets `env = false`, so Bun doesn't load `.env` itself. varlock does it, and tests preload `varlock/auto-load`.
- The generated `src/env.ts` files are git-ignored and Biome skips them.

### Web

`apps/web/src/utils/orpc.ts` creates the oRPC client (RPCLink to `/rpc` with `credentials: "include"`), the `QueryClient` (from `lib/query-client.ts`) and `orpc = createTanstackQueryUtils(client)`. Use `orpc.<router>.<procedure>.queryOptions()` / `.mutationOptions()` / `.key()` rather than hand-written query keys. The router context is `{ orpc, queryClient }`. Routes under `routes/_auth/` are guarded by `authClient.getSession()` in `_auth/route.tsx`. Staff pages live under `routes/_auth/reception/`: its layout shows `StaffOnly` to anyone not reception or admin (`isStaff()`, only a hint; the API checks the role). Any 401 from the API goes to `/login?redirect=<page>` and back after signing in (`onSignedOut` in `main.tsx`; only paths on this site are followed, `returnPath()`).

Server state:

- Server data lives only in the TanStack Query cache. UI state that should survive a reload (like the day on `/book`) goes in the URL search params.
- Each domain has `features/<domain>/queries.ts` (its keys and query options) and `mutations.ts` (its writes). Route loaders prefetch with `void queryClient.prefetchQuery(...)` so each section shows its own loading state.
- Render a query through `QueryState` (`components/query-state.tsx`): loading, error, empty, background refresh and stale data all look the same everywhere.
- A write invalidates the narrowest keys it touches: a booking refreshes the boards of the Libya dates it covers plus `mine`, never `bookingKeys.all()`. `refreshBookingsTouching` does this.
- Optimistic only where the server nearly always says yes (cancelling a held booking). Booking waits for the server, which decides whether the slot is free; a 409 is a normal answer. An optimistic rollback puts back only its own item, and the refetch waits for the last overlapping mutation.
- Web tests (`cd apps/web && bun test`) use a real `QueryClient` and `MutationObserver`. They `mock.module("@/env", ...)` because varlock's env only exists in the Vite build.

Forms (TanStack Form, the kit in `components/form/`):

- Build every form with the kit: `useAppForm` and `withFieldGroup` from `@/components/form`, the controls as `field.<Control>`, and `form.Form`, `form.ErrorSummary` and `form.SubmitButton` inside `form.AppForm`. A new kind of input becomes a control in `controls.tsx` that is built on `useFieldControl` and `FieldShell`. Don't wire labels and errors by hand. `features/events/event-form.tsx` is the full example.
- Sync rules go in one zod schema, `validators: { onChange: stableSchema(schema) }`, kept in the feature's `form-values.ts` with its tests. Share the API's rules from `@space-360/api/inputs`. Field-level validators are only for async checks (`onChangeAsync` + `onChangeAsyncDebounceMs`), and they read through `queryClient.fetchQuery`, so the cache answers repeats.
- When errors show: schema errors after the field is left or the form submitted, async answers and server refusals at once.
- A refusal from the server goes through `showServerErrors(formApi, error, renames)`. It puts each `data.issues` path on its field (`fieldError()` in the API makes them) and anything else on the form. The refusal stays until its own field, a parent of it, or a field it listens to (`onChangeListenTo`) changes.
- Subscribe narrowly: use `useSelector(form.store, (s) => one value)`, never the whole state (`useStore` is deprecated). The event form's test counts renders per field.
- Gotchas the kit handles, so keep them: a plain schema hands every errored field a new array on each keystroke, which re-renders all of them (`stableSchema` keeps unchanged ones). form-core silently drops a first submit while an async check is pending (`useAppForm` sets `canSubmitWhenInvalid`, so a submit waits for the checks instead).
- Component tests render the real form against `fakeServer()` (`src/test/fake-server.ts`: the real oRPC wire, with your handlers, installed as `globalThis.fetch`), in happy-dom with Testing Library. `mock.module` lasts for the whole run, so mock a module's full surface and don't rely on load order.

Languages (i18next, `src/i18n/`):

- Arabic is the first language, right to left; English is the second. The choice is kept in localStorage and sets `<html lang dir>`. Every word a person reads comes from `i18n/en.ts` and `ar.ts` (same keys, a test checks; Arabic has six plural forms, `_zero` to `_other`). Use `t()` from `useTranslation()` in components, so they re-render on a language change; `i18n.t()` only outside React (toasts).
- Messages are keys with params, worded where they're shown. The API refuses with a key from `packages/api/src/messages.ts` (`refusal("CONFLICT", "spaceTaken")`, `fieldError(..., "hallSeats", { layout, count })`), which holds its English and Arabic words; the web loads them as the `api` namespace. Schema rules give keys too (`message("endBeforeStart")` or the app's own `"book.pickSpace"`). `say()` / `sayIssue()` in `i18n/say.ts` word them; a form keeps the issue, so a language change words it again.
- Lay out by start and end, never left and right: `ps-`/`pe-`/`ms-`/`me-`/`start-`/`end-`/`text-start`/`text-end`. An arrow that means back or forward gets `rtl:rotate-180`.
- Left-to-right islands: an email, a password, a link or a phone box gets `dir="ltr"`; a phone number or link inside an Arabic sentence is wrapped in U+2066…U+2069 (`ltr()` in the word files), or its groups show in reverse order.
- Digits are 0-9 in both languages (ar-LY). Typed Arabic-Indic digits are read as 0-9 (`latinDigits()` from `@space-360/api/inputs`). Dates and times go through `lib/libya-time.ts`, which formats in the current language.
- Tests read English: `src/test/dom.ts` sets it before each test. An Arabic test calls `setLanguage("ar")`.

The pages, who uses each one, how each looks today and the planned ones are in `docs/pages.md`. Read it before UI work, and update it when a page changes.

Shared shadcn components go in `packages/ui`: `npx shadcn@latest add <name> -c packages/ui`. The shadcn agent skill is in `.claude/skills/shadcn`.

## Conventions

- Lefthook runs `biome check --write` on staged files and `bun run check-types` before every commit. Biome ignores Markdown and `.claude/`.
- A Claude Code Stop hook (`.claude/hooks/stop-checks.sh`) runs `check-types`, Biome and the tests before the agent finishes a turn, and hands a failure back to it. It skips when only Markdown changed since the last commit.
- One meaningful change per commit, and each commit leaves `check-types`, Biome and the tests green. Commit messages are `type: what changed` (`feat`, `fix`, `docs`, `test`, `chore`).
- `main` is production and `development` takes the work. A feature branch starts from `development` and comes back by a pull request; `main` changes only by a release pull request from `development`. Both branches are protected: a pull request and a green CI run (`.github/workflows/ci.yml`, the `Checks` job) are required, and nobody pushes to them directly.
