# Pages: who uses which, and what each looks like

What the web app shows today, per role, and the pages `docs/design.md` plans but nobody has built yet. Read this before changing the UI. `docs/design.md` stays the source of truth for the rules and the data; this file is the map of the screens. When a page is added, removed or reshaped, update this file in the same change.

## The three roles

| Role | How the account is made | What they come for |
|---|---|---|
| **subscriber** (the user, a member) | Signs up at `/login` (email + password, no verification email). Every new account starts as `subscriber` | Apply for a plan, book seats, rooms and halls, see and cancel their bookings |
| **reception** | Made by `bun run staff:set`, never by signing up. Its login lasts 8 hours (`STAFF_LOGIN_HOURS`) | Answer plan applications. Later: the live list of who is inside, plan B at the gate, paper passes, printing |
| **admin** | Same as reception (`staff:set`, 8-hour login) | Everything reception does. Later: prices and plans, payment receipts, attendee lists, the printer counter, the floors and spaces |

The role travels with the session. The web only hides links (`isStaff()` in `features/reception/staff.ts`); the API checks the role on every staff call (`staffProcedure`: 403 for a subscriber, 401 for a staff login older than 8 hours).

Smoke-test accounts, one per role: `bun run seed:smoke` makes `member@360space.local`, `reception@360space.local` and `admin@360space.local` (passwords `smoke-member`, `smoke-reception`, `smoke-admin`). Local databases only: the script refuses production and any database on another machine. Real staff names and emails are entered later by the venue with `staff:set`.

## The frame every page shares

- **`__root.tsx`**: a two-row grid (`h-svh grid-rows-[auto_1fr]`): the header, then the page. Dark theme by default (`next-themes`, kept in `vite-ui-theme`), Sonner toasts, and the TanStack devtools in development.
- **Header (`components/header.tsx`)**: one plain row. Start side: text links *Home · Book · Events · Apply · Dashboard*, plus *Reception* for staff only. End side: the language button (names the other language: "العربية" or "English"), the theme toggle (light, dark, same as the device), and the user menu (Sign in button, or a dropdown with the name, the email and Sign out). A `<hr>` under it. No logo, no active-link style, no mobile menu: on a phone the links overflow.
- **Arabic first, right to left.** `<html dir>` follows the language, so the start side is the right side in Arabic. Fonts: Inter Variable, then Noto Sans Arabic Variable. Digits are 0-9 in both languages.
- **Kit**: shadcn/ui, style `base-lyra` on Base UI, neutral base colour, `--radius: 0.625rem`, lucide icons, `rtl: true`. Components in `packages/ui/src/components`: attachment, badge, bubble, button, card, checkbox, direction, dropdown-menu, empty, input-group, input, label, marker, message-scroller, message, native-select, separator, sheet, sidebar, skeleton, sonner, table, tabs, textarea, tooltip. The tokens in `packages/ui/src/styles/globals.css` are still shadcn's grey defaults; there is no brand colour yet.
- **Data states** all go through `QueryState`: a loading skeleton, an error with *Try again*, an `Empty` box with a title and a hint, and "Refreshing…" / "Updated {time}" on a background refresh.
- **Forms** all use the kit in `components/form/` (labels, errors, an error summary at the top, a submit button that says what it is doing: "Booking…", "Sending…").
- **Page body**: `container mx-auto max-w-3xl` or `max-w-4xl`, `px-4 py-6`, an `<h1 class="text-2xl font-semibold">` with a muted one-line intro under it, then sections, each with an `<h2 class="font-medium">`. Lists are bordered boxes with dividers (`divide-y border`), one row per item.

## Pages today

| Path | Who | File |
|---|---|---|
| `/` | everyone | `routes/index.tsx` |
| `/login` | signed out | `routes/login.tsx` |
| `/book` | signed in | `routes/_auth/book.tsx` |
| `/org` | signed in (an organization's contact) | `routes/_auth/org.tsx` |
| `/apply` | signed in | `routes/_auth/apply.tsx` |
| `/dashboard` | signed in | `routes/_auth/dashboard.tsx` |
| `/reception` → `/reception/applications` | reception, admin | `routes/_auth/reception/` |

Anything under `/_auth` sends a signed-out visitor to `/login?redirect=<page>`, and back there after signing in.

### `/`: home (a placeholder)
Still the starter page: the "BETTER T STACK" ASCII banner and a "Server: Connected" box with a green or red dot. Nothing about the venue. It needs a real home: what 360 Space is, the plans and prices, and a way into Book and Apply.

### `/login`: sign in or create an account
One centred column (`max-w-md`). Sign in ("Welcome back": email, password) or Create an account (name, email, password), with a link to switch between them. When sent here from a page, it opens on Sign in with "Sign in to continue" above it. Email and password boxes stay left to right in Arabic.

### `/book`: book a space (the subscriber's main page)
- **Header row**: title "Book a space" with the day under it (in the current language); on the end side, the day controls: ‹ previous, a date box, next ›, and *Today* (turned off on today). The day is in the URL: `/book?date=2026-12-08`.
- **Book** section:
  - *Book by typing*: a dashed box with a text area ("Roof meeting room for 8 next Tuesday from 10 to 12"), a *Fill the form* button and an AI notice. The answer fills the form. A muted box then says "Check the form below, then press Book. Nothing is booked yet." with a "Still to choose:" list and *Clear the draft*.
  - The booking form opens with the **floor map** (below), then: space, from and to, people ("Optional, up to N"), layout for the hall, and *Book*. A taken slot comes back as a normal refusal on the form (409), not a crash.
- **Spaces** section: the board for that day, grouped by floor (a small uppercase floor name, then a bordered list). Each row: the code in mono (`S-01`, `M-01`, `H-01`), the name · capacity, then "Free all day", "Out of service" or small chips with the taken times (yours marked). Seeded today: 1st floor hall H-01 (64, theatre layout); 2nd floor desks S-01 to S-28, meeting room M-02 (8) and offices O-01 to O-05 (4, 2, 3, 5 and 4 people); Roof meeting room M-01 (14).
- **My bookings** section: upcoming bookings, one row each: code, time · space name, status ("Held, not paid", "Paid", "Checked in"…), and *Cancel* for a held one (the row turns grey and "Cancelled" is struck through at once; it goes back if the server refuses).

### The floor map: how a member chooses a place
`docs/design.md` says "2D floor map now, 3D later" and "subscriber: book on the floor map", with a `/map` page. The map is built and sits at the top of the booking form on `/book` (`features/spaces/floor-map.tsx`, its states in `map-state.ts`). A `/map` page of its own is still planned.
- **What the member sees**: one floor at a time, drawn as a clean 2D plan (a floor switch appears once a second floor is drawn). Every bookable place on a drawn floor is a button on the plan with its code, and rooms and offices show their capacity. For the day and the hours in the form, each place reads Free, Taken, Yours or Out of service; with no hours yet, Free all day, Partly taken (with a clock) or Yours. The state is never told by colour alone: taken is striped and struck through, yours has a tick, out of service is dashed with a no-entry sign and can't be tapped, and each button's name says its state ("S-01, Seat 01, Free"). A key under the plan explains them.
- **Choosing**: tapping a place sets the form's space and keeps the hours, as if it had been picked from the list. The line under the plan says which place is chosen and the hours already held on it that day ("Taken on this day: 09:00–12:00", or "Your booking: 09:00–10:00" for the member's own). A taken place can still be chosen; the booking is refused only if the hours clash.
- **Phone**: the plan keeps a readable size (at least 720 px wide) and scrolls sideways inside its own box, with a hint "Scroll sideways to see the whole floor." (phones only) There is no zoom yet. In Arabic the page runs right to left, but the plan is a drawing and does not mirror. Heads up: on a 390 px phone the top navigation bar is wider than the screen (533 px), so the whole page scrolls sideways; that is the app frame, not the map.
- **Floors not drawn yet** (the 1st floor and the roof) are named under the map, to be chosen from the space list.
- **3D later** reads the same data (`floors.map_svg_key`, `spaces.map_x/y/w/h`); nothing about 3D is built now.
- **The data**: the 2nd floor. Its plan is `apps/web/public/maps/floor-2.svg` (walls, doors, stairs and columns only; strokes use `currentColor`). The map shows it as an `<img>`, so `currentColor` is black, and `dark:invert` turns it white in the dark theme. `GET /api/spaces` gives each space `mapX`, `mapY`, `mapW`, `mapH` and its floor's `mapSvgKey` (`maps/floor-2.svg`, a path under the web app). Positions are in the plan's own units, 10 cm, the same as its `viewBox` (`0 0 247 194`), so the map places each button with those four numbers as percentages of the plan. A new plan's size goes in `PLAN_SIZES` in `floor-map.tsx` (a test checks it against the file's `viewBox`). The 1st floor and the roof have no plan yet: their `mapSvgKey` and positions are null.
- **The drawings**: the 2nd floor is redrawn from the client's CAD plan. The 1st floor and the roof are drawn the same way when their plans come. Never put a scan or photo of a client plan in the repo.

### `/org`: book a hall for an event
"Book a hall for an event". One long form in fieldsets: **Hall** (hall, then its layout and seats), **When** (day, from, to, with a live line "Nothing booked in this hall that day" or "Booked that day: 10:00–12:00"), **How many people**, **Who's coming** (rows of full name + phone with remove; *Add a person*; *Paste a list* takes lines copied from a spreadsheet or a chat), **Sign-up page** (a switch for an open event, plus its link `/e/<slug>`), then *Book the hall*.

### `/apply`: apply for a plan
"Apply for a plan" with the intro "Reception answers, then you sign the contract at the desk; nothing is paid online." A short form: plan (Pro 500, Advanced 750, Ultimate 900 LYD for 30 days; Daily 50 LYD a day), an optional note for reception, *Send the application*. Under it, **My applications**: one row each with the plan, the status in words ("Waiting for an answer", "On the waiting list", "Accepted: come and sign the contract", "Not accepted"), and the sent and answered dates.

### `/dashboard` (a placeholder)
Still the starter page: "Dashboard", "Welcome {name}", and a test API line. It should become the member's own page: their plan and its end date, free meeting hours and print pages left, and the next booking.

### `/reception/applications`: the staff page
- **Layout**: shadcn's dashboard-01 shape. A 14rem sidebar on the start side (right in Arabic), under the app header, with the group "Reception" and one item, *Applications* (inbox icon). The sidebar is hidden below `md`, with nothing in its place yet. A subscriber who opens `/reception` sees a "For the venue's staff" box with *Go to booking* instead.
- **Page**: title "Applications" and the intro "Accepting sells nothing: the subscription starts when the contract is signed at the desk."
  - Four count cards in a row (two on a phone): Waiting, Waitlisted, Accepted, Rejected.
  - Tabs: Waiting · Waitlisted · Accepted · Rejected · All.
  - A table: Applicant (name, with the email under it, left to right), Plan, Sent, Note, Answer (*Accept*, *Waitlist*, *Reject*). An answer shows a toast ("Salma: Accepted"); if two people answer the same row at once, the second sees "Not saved: …" in the row.
  - Pagination at the end: ‹ Page 1 of 3 ›.
- Filter and page are in the URL: `?status=waitlisted&page=2`.

## How each role moves through the app

**Subscriber**
1. `/login` → Create an account. They are now a `subscriber`.
2. `/apply` → pick a plan → send. The row shows "Waiting for an answer".
3. Reception accepts → the row says "Accepted: come and sign the contract". The contract, the ID check and the payment happen at the desk, on paper.
4. `/book` → pick a day → choose the place on the floor map (or the list), or type the booking → *Book*. It appears in My bookings as "Held, not paid" until reception or the admin confirms the payment (cash, or a bank-transfer receipt; not built yet).
5. *Later*: they go through the gate by scanning the gate screen's code with their phone (passkey), and see their plan and balances on the dashboard.

**An organization's contact** (a subscriber account)
`/org` → hall, layout, day and time, headcount, the list of people (typed or pasted) → *Book the hall*. An open event gets a public sign-up page at `/e/<slug>` (planned).

**Reception**
1. `/login` with a staff account. The header shows *Reception*.
2. `/reception` opens on Applications, on the Waiting tab. They read the note and press Accept, Waitlist or Reject. The counts and the tabs update.
3. When the person comes to the desk, reception signs the contract and activates the plan (the activation screen is planned).
4. *Later*: the live list of who is inside, one tap to block a person, to open a lane for a walk-in or when the internet is down, or to clear a missed exit; paper day passes for Daily customers; typing the printed pages; an offline banner.

**Admin**
Today the admin sees exactly what reception sees. Better Auth's admin endpoints (list people, set roles, ban) exist at `/api/auth/admin/*`, but there is no screen for them. Planned admin pages: `/admin/plans` (every price and allowance), payment receipts to accept or reject, attendee lists to approve, the monthly printer reading, and the floors and spaces (with the 2D map).

## Planned, not built (from `docs/design.md`)

| Page | Who | What it is |
|---|---|---|
| Reception live list (`/reception`) | reception, admin | Who is inside now, blocks, open a lane, clear an exit; live by Server-Sent Events |
| Activate a subscription | reception | After the contract: plan, start day, the seat, the locker, who checked the ID card |
| Paper passes | reception | Print a day QR for a Daily customer |
| Printing | reception | Type the pages printed, per person |
| `/admin/plans` | admin | Edit plans and prices |
| Payment receipts | admin | Open a transfer PDF and accept or reject it |
| Attendee approval | admin | Approve or reject an event's list |
| The floor map page (`/map`) | subscriber, staff | The map on its own page; today it lives in the form on `/book`. 3D later |
| Floors and spaces | admin | Place the spaces on each floor's plan |
| `/e/:slug` | public | Sign up for an open event: name and phone |
| Gate screen | the tablet at the gate | Four lane codes that change every 5 s, the camera for paper passes, "Offline: reception will let you in" |
