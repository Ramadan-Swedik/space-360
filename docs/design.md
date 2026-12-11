# 360 Space: Ramadan-Swedik

Architecture for the 360 Space registration and rental platform, built from my PRD (`01-PRD.md`) and the receptionist meeting at Tanmia 360 (`05-meeting-notes.md`). It has three diagrams: the **architecture** (section 1), the **ERD** (section 3a, what the business stores) and the **database diagram** (section 3b, every table, column and rule).

**Second version, 7 Dec 2026.** I reviewed the system for weak points and changed the stack, how people get through the gate, payments and several data rules. Section 8 lists every change and why.

## 0. What my PRD adds

These are features the brief doesn't ask for, and where each one lives.

| Feature from my PRD | Where it lives (table, column, server rule, page) |
|---|---|
| Three subscriptions (Pro 500, Advanced 750, Ultimate 900 LYD) that differ in internet, free printing and free meeting hours, plus Daily 50. **Every price is editable by the admin** | `plans` table; page `/admin/plans`. Nothing priced in code. The price is copied into `subscriptions.price_lyd` and `bookings.price_lyd`, so a change only affects new sales |
| Month = 30 days from the signing day, no refund | `subscriptions.duration_days` is copied from the plan at sale, so `CHECK (ends_on = starts_on + duration_days)` reads only its own row; no refund path in `payments` |
| Free meeting hours and print pages that never roll over | `usage_ledger` rows hang off one `subscriptions` row. A renewal is a new row, so the balance starts full without a reset job |
| Fixed numbered seat for monthly subscribers; management agreed to number the desks | `spaces.code` (for example `S-12`, the same number as the label on the desk) and `subscriptions.assigned_space_id`. A `seat_term` booking covers the 30 days |
| At renewal the seat goes to whoever subscribes first; a seat isn't held for the current subscriber | No extra code: the next 30 days are a new `seat_term` booking, and the overlap rule lets only the first one in |
| Private offices of different sizes, each with its own price | `spaces.area_m2` + the price columns on each office row. The client's CAD plan of the 2nd floor has five offices, O-01 to O-05 (24.75, 14, 19.6, 25.88 and 23 m²), along the bottom and the right side, plus the meeting room M-02 (22 m², 8 people) in the top-right corner. An office holds one person per 5 m² (the owner's choice). The contract annex's sizes (4 × 30, 2 × 19, 1 × 22 m²) don't match the plan |
| Printing free up to the plan's pages, which the admin sets and can make unlimited; Daily pays 0.5 LYD a page and gets 2 devices | `plans.free_print_pages` (null = unlimited) and `plans.print_page_price_lyd`. Reception types the pages into `usage_ledger`, every entry is in `audit_log`, and each month the admin compares the total with the printer's own counter (`printer_readings`) |
| No double booking | `bookings` EXCLUDE constraint: the same `space_id` can't have overlapping `period`s while a booking is held, confirmed or checked in. `period` is made by the database from `starts_at` and `ends_at` |
| An unpaid hold doesn't block a space forever | `settings.hold_hours` (24 at seed); the `release-holds` job cancels a `held` booking after that, unless a transfer receipt is waiting for the admin |
| Meeting rooms, private offices and halls by hour, half day or day; Pro and Daily pay | `spaces.hourly_price_lyd`, `half_day_price_lyd`, `day_price_lyd`; the price is copied into `bookings.price_lyd` at booking time |
| Hall layouts change capacity (theatre, classroom, rounds; up to about 220 chairs) | `space_layouts`; server rule: `bookings.headcount` ≤ the capacity of the chosen layout |
| Organizations with a custom cap and attendee list approved by the admin | `organizations`, `organization_members`, `booking_attendees` (status invited, approved or rejected); page `/org` |
| Events on the 1st floor and the roof: staff tick names; open events take public sign-ups | `booking_attendees.checked_in_at`. An open event has `bookings.signup_slug` and a public page `/e/:slug` with the fields of Tanmia's own form; one sign-up per phone number (`UNIQUE (booking_id, phone)`), up to `headcount`. The `purge-event-signups` job blanks names and phones 90 days after the event and keeps the count |
| Self-signup, but no booking until reception activates a plan | Better Auth email + password with **no verification email**. Reception meets the person at contract signing and activates the plan (`subscriptions.activated_by`); that is the identity check |
| Apply for a plan online; staff accept, waitlist or reject before the contract | `applications` (one open per person: pending or waitlisted); page `/reception/applications`. Accepting sells nothing: the subscription starts at the desk |
| National ID number seen only by management and the legal office | **Not stored.** The number stays on the paper contract in the legal office. The system keeps only who checked the ID card and when (`subscriptions.id_checked_by`, `id_checked_at`) |
| Getting in without sharing: the phone scans the gate | The gate screen shows a code per lane that changes every 5 s. The subscriber's approved phone scans it and signs with a **passkey** (Better Auth `passkey` + `devices`: one approved phone per person, a new phone needs reception) |
| Daily customers without the app | Reception prints a paper QR (`paper_passes`), good for in and out all day until 22:00; the gate screen's camera reads it |
| Anti-passback, entry and exit | `presence` (one row per person inside, so no second entry); `access_events` (every scan, in or out, valid or not, with reason) |
| Reception is plan B, not a step on every entry | `/reception`: live list of who came in, one tap to block a person (`user.entry_blocked`), one tap to open a lane for a walk-in or when the internet is down, one tap to clear a missed exit |
| Open every day 08:00 to 22:00, no closing days; early entry up to 30 min before; auto check-out at 22:00; no-show | `opening_hours` (seeded 08:00 to 22:00 for all 7 days), `settings.early_entry_minutes`; pg-boss jobs `close-day` and `mark-no-shows` |
| Expiry alert for reception and for the customer | pg-boss jobs `expiry-warning` (T-15 min) and `expired`; Server-Sent Events to `/reception`; Web Push, and email only for "time ended"; logged in `notifications` |
| Payment in cash, or by bank transfer with the bank's PDF receipt, which the admin checks by hand | `payments` (`method` cash or transfer, `receipt_no` unique). For a transfer the customer uploads the PDF to `payment_proofs`; the admin opens the request and the PDF and accepts or rejects it. Accepting writes the payment and confirms the booking in one transaction |
| A wrong payment is fixed with a reversal, never an edit | `payments.reverses_payment_id`; the app's database role can only insert into `payments`, never update or delete |
| Lockers for Advanced and Ultimate | `lockers`; `subscriptions.locker_id`; server rule: only plans with `locker_included` |
| Records kept per year (the meeting: since Jan 2026, archived yearly) | `access_events` partitioned by year; the yearly CSV export is kept with the off-server backups |
| Audit of every staff change | `audit_log` |
| 2D floor map now, 3D later | `floors.map_svg_key` + `spaces.map_x/y/w/h`, in the plan's units (10 cm); a 3D view reads the same rows later. The plans are clean SVG drawings in `apps/web/public/maps/`, redrawn from the client's plans; only the 2nd floor is drawn so far |

## 1. Diagram

### 1a. System architecture

```mermaid
flowchart TB
    subgraph PEOPLE["Who uses it · a browser, nothing to install"]
        direction LR
        SUB["<b>Subscriber</b> · own phone, installed web app<br/>book on the floor map · scan the gate + passkey<br/>upload a transfer receipt · balance · expiry notice"]
        ORG["<b>Organization contact</b> · phone or laptop<br/>book a hall + layout · upload attendee list"]
        REC["<b>Receptionist</b> · laptop behind the gates, 2nd floor<br/>live entries · block · open a lane · clear an exit<br/>activate plan · cash payment · print paper pass"]
        ADM["<b>Admin</b> · the manager<br/>plans, prices, spaces, layouts, hours<br/>check transfer receipts · attendees · reports"]
        STAFF["<b>Event staff</b> · any phone<br/>tick names, 1st floor and roof"]
    end

    subgraph GATE["Gate line · 2nd floor · its own Wi-Fi"]
        direction LR
        SCREEN["<b>Gate screen</b> · Android tablet, kiosk mode<br/>4 lane codes G1 to G4, new every 5 s<br/>camera reads paper passes"]
        RELAY["<b>4 × Shelly 1 relay</b> · one per turnstile lane<br/>password on, cloud off"]
        SCREEN -->|"open G2 · local call"| RELAY
    end

    subgraph VPS["Libyan Spider VPS Opiliones+ · Tripoli · Docker Compose"]
        direction TB
        CADDY["<b>Caddy</b> · HTTPS for app.360space.ly<br/>serves the web app · /api → server"]
        WEB["<b>Web app</b> · React + TanStack Router, PWA<br/>Arabic first, RTL<br/>/map /book /scan /pay /org /reception /gate /admin /e/:slug"]
        subgraph APP["API server · Hono on Bun · TypeScript"]
            direction LR
            AUTH["<b>Better Auth</b><br/>email + password · passkey · admin plugin<br/>roles: subscriber, org, reception, admin, gate"]
            API["<b>oRPC</b> + Zod<br/>/api/bookings /api/events /api/gate/scan /api/scan-sync<br/>/api/proofs /api/payments /api/health /api/admin/*"]
            SSE["<b>Live feeds</b> · Server-Sent Events<br/>reception list · open commands to the gate screen"]
            JOBS["<b>pg-boss jobs</b><br/>expiry-warning · expired · close-day · mark-no-shows<br/>release-holds · purge-event-signups · backups"]
        end
        PG[("<b>PostgreSQL 18</b> · Drizzle<br/>bookings EXCLUDE overlap<br/>presence = anti-passback<br/>LISTEN / NOTIFY → live feeds")]
        FILES[("<b>Transfer receipts</b><br/>PDFs in a private folder")]
    end

    RESEND["<b>Resend</b> · email<br/>password reset and 'time ended' only"]
    PUSH["<b>Web Push</b> · browser push service<br/>free, VAPID keys"]
    OFFSITE["<b>Off-server backup</b><br/>Cloudflare R2 if it takes Tanmia's card, otherwise another store<br/>nightly pg_dump + receipt PDFs + yearly export"]

    PEOPLE -->|"HTTPS"| CADDY
    SCREEN -->|"HTTPS: listens for open commands, sends paper-pass scans"| CADDY
    CADDY --> WEB
    CADDY -->|"/api"| API
    API -->|"role check first"| AUTH
    API -->|"one transaction per booking, overlap → 409"| PG
    API -->|"gate scan: passkey + fresh code + presence"| PG
    API -->|"PDF only, 5 MB max, admin reads"| FILES
    PG -->|"NOTIFY scan / alert"| SSE
    SSE -->|"live"| REC
    SSE -->|"open G2"| SCREEN
    REC -.->|"internet down: open a lane over the local network"| RELAY
    JOBS --> PG
    JOBS -->|"T-15 and at expiry"| PUSH
    JOBS -->|"at expiry"| RESEND
    AUTH -->|"password reset"| RESEND
    JOBS -->|"hourly to the server's disk, nightly off it"| OFFSITE
    PUSH --> SUB
    RESEND --> SUB
```

### 1b. Going through the gate, online and offline

```mermaid
sequenceDiagram
    autonumber
    participant P as Subscriber phone
    participant T as Gate screen
    participant S as Server (Hono + oRPC)
    participant D as PostgreSQL
    participant G as Lane relay (Shelly)
    Note over T: each lane shows code = lane + time step + HMAC(lane secret, step)<br/>a new code every 5 s
    alt internet up
        P->>T: scan the G2 code with the app
        P->>S: POST /api/gate/scan with the code
        S-->>P: passkey challenge for this scan
        P->>P: owner unlocks with PIN or fingerprint<br/>(it never leaves the phone)
        P->>S: signed challenge
        S->>D: approved phone? not blocked? code current or one step old?<br/>active plan or booking now (+30 min early)?<br/>inside already? (that decides in or out)
        D-->>S: yes, going in
        S->>D: insert access_event (valid, in) · insert presence
        S-->>P: valid · name · seat S-12
        S--)T: open G2 (live feed)
        T->>G: open, local Wi-Fi call with the relay password
        S--)D: NOTIFY → reception list updates
    else venue internet down
        T->>T: shows "Offline: reception will let you in"
        Note over P,G: the receptionist checks the name on the morning list cached on the laptop,<br/>taps Open G1, and the laptop calls the relay on the local network.<br/>The entry waits on the laptop and goes up with POST /api/scan-sync (offline = true)
    end
```

**Leaving** is the same scan from the inside. The screen hangs at the end of the gate line, on the WC wall, facing along the lanes, so it can be scanned from both sides. The server sees the person is inside, so it records an exit and removes the `presence` row.

**Daily customers** hold their paper QR up to the screen's camera. The screen sends it to the server, which checks it like a phone scan (today, before 22:00, in and out in turn) and opens G1, the lane next to the screen.

**Walk-ins and visitors.** Reception sits behind the gates, so the receptionist taps Open G1 for them; the entry is logged with `method = reception_open`. The lobby wall should be glass, so reception can see who is waiting.

## 2. Stack

| Part | Runs on | Why |
|---|---|---|
| React + TanStack Router (Vite), TypeScript, Bun | Browser; Caddy serves the built files | One web app for subscriber, reception, gate screen and admin pages. Set up with Better-T-Stack, so the parts fit together from day one |
| Installed web app (vite-plugin-pwa) | Subscriber phone, gate tablet | No app store. Web Push works once it's installed |
| shadcn/ui + i18next | Browser | Reuse, not rebuild. Arabic right-to-left first, English second |
| Hono on Bun + oRPC + Zod | VPS, Docker | Every input is validated, with clear status codes (201, 400, 409). The web app gets typed calls, and the client's developers get an OpenAPI description |
| Better Auth (email + password, admin plugin, passkey plugin) | Same container | Email is the one required contact the client chose; phone is optional. Roles come from the admin plugin. Passkeys tie entry to the owner's phone without collecting biometrics |
| PostgreSQL 18 + Drizzle | VPS, Docker volume | An `EXCLUDE` constraint stops double booking in the database itself; `uuidv7()` is built in; LISTEN/NOTIFY drives the live feeds. Drizzle can't write `btree_gist` or the EXCLUDE rule, so those are hand-written SQL migrations, and the schema only changes through migrations |
| pg-boss | Same container, uses Postgres | Timed jobs (expiry, closing, no-show, holds, sign-up purge, backups) with no extra Redis server |
| Server-Sent Events | Same container | One-way live feeds: the reception list, and the open commands to the gate screen |
| Web Crypto HMAC, `qrcode`, ZXing | Gate screen, server | The lane codes and the paper-pass reader. No outside service holds a secret |
| 4 × Shelly 1 Gen3 relay | One per turnstile lane | A dry contact on each turnstile. On the gate's own Wi-Fi with its password on and its cloud off, so a subscriber on the venue Wi-Fi can't open a lane |
| Tera USB 2D scanner | Reception laptop | Reads a paper pass at the desk, to check or reprint it |
| Biome, Lefthook, `bun test`, Turborepo | Developer PCs | Format and lint before every commit; tests run against a separate `_test` database |
| Caddy | VPS | Automatic HTTPS |
| Libyan Spider VPS | Tripoli data centre | Paid in LYD, data stays in Libya, and the jobs and live feeds run as ordinary long-running processes. Chosen over Cloudflare for those three reasons |
| Resend, Web Push | Outside services | Free at this size |

**ID choice:** `uuid` (v7) for our tables, made by PostgreSQL 18's own `uuidv7()`. It's ordered by time so inserts stay fast, and it can't be guessed in a URL. Better Auth's own tables keep its `text` ids.

**Login choice: sessions, not JWTs.** The cookie holds a Better Auth session id, and the session lives in the database, so a ban or a sign-out ends it at once (reception's block needs that). A JWT would save one database read per request, but it stays valid until it expires, whatever we do.
- The cookie is HttpOnly, Secure and SameSite=Lax. A login lasts 30 days, renewed while it's used; staff pages ask staff to sign in again after 8 hours. Sign-in takes 10 tries a minute per address.
- 401 means we don't know who you are (no session, an expired one, a forged cookie); 403 means we know you, and you're not allowed. Staff accounts are made on the server (`bun run staff:set`), never by signing up.

**Check-in choice: the phone scans the gate.** The client left check-in open. Here is why this fits:
- **No biometrics.** The owner unlocks the passkey on their own phone with a PIN or fingerprint. The fingerprint never leaves the phone, and we never see it. The client ruled out face and fingerprint, and many subscribers, especially women, won't share them.
- **Nothing to forward.** The phone holds no code, so a screenshot of the app is useless.
- **One phone per person.** The passkey lives in the phone's security chip. A new phone needs reception to approve it.
- **No clock trouble.** The server checks the time, not the phone.
- **Nothing to buy per person.** About 120 subscribers already carry phones.

**Accepted risks,** written down so nobody is surprised:
- A friend at the door can send a photo of the gate code to someone at home, who scans it from there. A venue Wi-Fi check would stop it; we chose not to have one (section 7). Reception's live list, the one-tap block and the logs are how it's caught.
- Someone who hands over their unlocked phone for the day can't be told apart without photos or biometrics. Anti-passback still stops the phone being passed back over the turnstile.
- A passkey saved to a Google or Apple account also works on that account's other devices (`passkey.backedUp` shows it).
- The gate needs the internet. When it's down, reception lets people in by name (section 5).

## 3. Data

### 3a. ERD: what the business stores

The business view. Section 3b has every column.

```mermaid
erDiagram
    PERSON ||--o{ SUBSCRIPTION : "signs"
    PLAN ||--o{ SUBSCRIPTION : "defines"
    SUBSCRIPTION ||--o{ PAYMENT : "paid by"
    SUBSCRIPTION ||--o{ USAGE_ENTRY : "uses free hours and pages"
    SUBSCRIPTION |o--o| SPACE : "holds a fixed seat"
    SUBSCRIPTION |o--o| LOCKER : "gets"
    ORGANIZATION ||--o{ ORG_MEMBER : "has"
    PERSON ||--o{ ORG_MEMBER : "is"
    FLOOR ||--o{ SPACE : "contains"
    SPACE ||--o{ LAYOUT : "can be set as"
    SPACE ||--o{ BOOKING : "is booked in"
    PERSON ||--o{ BOOKING : "makes"
    ORGANIZATION ||--o{ BOOKING : "makes"
    BOOKING ||--o{ PAYMENT : "paid by"
    BOOKING ||--o{ TRANSFER_RECEIPT : "proved by"
    SUBSCRIPTION ||--o{ TRANSFER_RECEIPT : "proved by"
    TRANSFER_RECEIPT |o--o| PAYMENT : "accepted as"
    BOOKING ||--o{ ATTENDEE : "lists or signs up"
    BOOKING ||--o{ PAPER_PASS : "prints for a daily customer"
    PERSON ||--o| PHONE : "has one approved"
    PHONE ||--o{ ACCESS_EVENT : "scans as"
    PAPER_PASS ||--o{ ACCESS_EVENT : "scanned as"
    LANE ||--o{ ACCESS_EVENT : "records"
    PERSON ||--o| PRESENCE : "is inside now"
    PERSON ||--o{ NOTIFICATION : "receives"
```

### 3b. Database diagram: every table

```mermaid
erDiagram
    user ||--o{ session : "logs in"
    user ||--o{ account : "password lives in"
    user ||--o{ passkey : "phone keys"
    user ||--o{ applications : "applies"
    plans ||--o{ applications : "asked for"
    user ||--o{ subscriptions : "signs"
    plans ||--o{ subscriptions : "defines"
    spaces |o--o{ subscriptions : "assigned seat"
    lockers |o--o{ subscriptions : "assigned locker"
    subscriptions ||--o{ usage_ledger : "balance"
    subscriptions |o--o{ payments : "paid by"
    bookings |o--o{ payments : "paid by"
    payments |o--o{ payments : "reversed by"
    subscriptions |o--o{ payment_proofs : "receipt for"
    bookings |o--o{ payment_proofs : "receipt for"
    payment_proofs |o--o| payments : "accepted as"
    organizations ||--o{ organization_members : "has"
    user ||--o{ organization_members : "is"
    floors ||--o{ spaces : "contains"
    spaces ||--o{ space_layouts : "layouts"
    spaces ||--o{ bookings : "booked in"
    space_layouts |o--o{ bookings : "chosen layout"
    user |o--o{ bookings : "books"
    organizations |o--o{ bookings : "books"
    subscriptions |o--o{ bookings : "covers"
    bookings ||--o{ booking_attendees : "attendees"
    bookings ||--o{ paper_passes : "daily paper pass"
    user ||--o{ devices : "approved phone"
    passkey ||--o| devices : "approved as"
    devices |o--o{ access_events : "scanned with"
    paper_passes |o--o{ access_events : "scanned as"
    checkpoints ||--o{ access_events : "at"
    user |o--o| presence : "inside now"
    paper_passes |o--o| presence : "inside now"
    user ||--o{ notifications : "receives"
    user ||--o{ push_subscriptions : "browsers"

    user {
        text id PK
        text name
        text email UK "required, no verification email"
        text phone "optional, WhatsApp preferred"
        text role "subscriber, org, reception, admin, gate"
        boolean entry_blocked "reception's one-tap block"
        boolean banned
        timestamptz createdAt
    }
    session {
        text id PK
        text userId FK
        text token UK
        timestamptz expiresAt
    }
    account {
        text id PK
        text userId FK
        text providerId "credential"
        text password "hash only"
    }
    passkey {
        text id PK
        text userId FK
        text credentialID UK
        text publicKey
        int counter
        boolean backedUp "true = synced to a Google or Apple account"
        timestamptz createdAt
    }
    plans {
        uuid id PK
        text name "Pro, Advanced, Ultimate, Daily"
        text billing_unit "day or month"
        int duration_days "1 or 30"
        numeric price_lyd "500, 750, 900, 50 at seed"
        int free_meeting_minutes "0, 300, 1200"
        int free_print_pages "15, 45, 80, Daily 0; null = unlimited"
        numeric print_page_price_lyd "0.5 at seed; subscribers pay only after free pages"
        int device_limit "2, 3, null = unlimited, Daily 2"
        int internet_mbps "8, 16, 24, 12"
        boolean locker_included
        boolean active
    }
    applications {
        uuid id PK
        text user_id FK
        uuid plan_id FK
        text note "up to 500 characters"
        text status "pending, accepted, rejected, waitlisted"
        text decided_by FK "staff; set with decided_at, only once decided"
        timestamptz decided_at
        timestamptz created_at
    }
    subscriptions {
        uuid id PK
        text user_id FK
        uuid plan_id FK
        date starts_on "day of signing"
        int duration_days "copied from the plan at sale"
        date ends_on "CHECK = starts_on + duration_days"
        text status "pending, active, expired, paused"
        text contract_no UK
        date contract_signed_on
        text id_checked_by FK "who saw the ID card; the number isn't stored"
        timestamptz id_checked_at
        numeric price_lyd "snapshot of the plan price"
        uuid assigned_space_id FK "fixed seat, monthly only"
        uuid locker_id FK
        text activated_by FK "receptionist"
        timestamptz created_at
    }
    usage_ledger {
        uuid id PK
        uuid subscription_id FK
        text kind "meeting_minutes or print_pages"
        int quantity "negative = given back on cancel"
        uuid booking_id FK
        text recorded_by FK
        timestamptz created_at
    }
    printer_readings {
        uuid id PK
        date read_on
        int counter "the printer's own page counter"
        text recorded_by FK
    }
    payments {
        uuid id PK
        uuid subscription_id FK "this or booking_id, CHECK one"
        uuid booking_id FK
        numeric amount_lyd "CHECK not 0; below 0 only on a reversal"
        text method "cash, transfer or reversal"
        text receipt_no UK "cash receipt or bank reference"
        uuid proof_id FK "the accepted transfer PDF"
        uuid reverses_payment_id FK "the row this one corrects"
        text reason "required on a reversal"
        text recorded_by FK
        timestamptz paid_at
    }
    payment_proofs {
        uuid id PK
        uuid booking_id FK "this or subscription_id, CHECK one"
        uuid subscription_id FK
        text uploaded_by FK
        text file_key "private folder, never a public link"
        text sha256 UK "the same PDF can't be sent twice"
        numeric claimed_amount_lyd
        text status "submitted, accepted, rejected"
        text reviewed_by FK "admin"
        timestamptz reviewed_at
        text reject_reason
        timestamptz created_at
    }
    organizations {
        uuid id PK
        text name
        text contact_user_id FK
        int headcount_cap "set by admin, CHECK > 0"
        text notes "special price agreement"
    }
    organization_members {
        uuid organization_id PK,FK
        text user_id PK,FK
        text role "contact or member"
    }
    floors {
        uuid id PK
        text name "1st floor, 2nd floor, roof"
        smallint level UK
        text map_svg_key "floor plan file"
    }
    spaces {
        uuid id PK
        uuid floor_id FK
        text code UK "S-12, same as the desk label"
        text kind "seat, private_office, meeting_room, hall"
        text name
        int capacity "CHECK > 0; a seat holds 1"
        numeric area_m2 "offices: 30, 19, 22"
        numeric hourly_price_lyd
        numeric half_day_price_lyd
        numeric day_price_lyd
        text status "available or out_of_service"
        int map_x
        int map_y
        int map_w
        int map_h
    }
    space_layouts {
        uuid id PK
        uuid space_id FK
        text name UK "theatre, classroom, rounds, boardroom; unique per space"
        int capacity "CHECK > 0"
    }
    bookings {
        uuid id PK
        uuid space_id FK
        text user_id FK "one owner: user, organization or walk-in"
        uuid organization_id FK
        text walk_in_name "daily customer without an account"
        text walk_in_phone
        uuid subscription_id FK
        text kind "seat_term, seat_day, office, room, event"
        timestamptz starts_at
        timestamptz ends_at "CHECK > starts_at"
        tstzrange period "made from starts_at and ends_at; EXCLUDE overlap per space while live"
        uuid layout_id FK
        int headcount "server rule: up to layout capacity and org cap"
        text signup_slug UK "open events only: the public sign-up page"
        text status "held, confirmed, checked_in, completed, no_show, cancelled"
        numeric price_lyd "snapshot"
        text cancel_reason "for example: hold expired"
        text created_by FK
        timestamptz created_at
    }
    booking_attendees {
        uuid id PK
        uuid booking_id FK
        text full_name "blanked 90 days after the event"
        text phone "+218…, UNIQUE with booking_id: one sign-up per number"
        text email
        jsonb answers "the other fields of Tanmia's form"
        text source "org_list or public_form"
        text user_id FK "filled when they make an account"
        text status "invited, approved, rejected"
        text approved_by FK
        timestamptz checked_in_at "ticked by event staff"
        text checked_in_by FK
        timestamptz purged_at
        timestamptz created_at
    }
    devices {
        uuid id PK
        text user_id FK "partial UK: one approved phone per user"
        text passkey_id FK,UK
        text label
        text approved_by FK "reception, for a new phone"
        timestamptz approved_at
        timestamptz revoked_at
    }
    paper_passes {
        uuid id PK
        uuid booking_id FK "a seat_day booking"
        text token_hash UK "the QR holds a random token; only its hash is kept"
        date valid_on "in and out until 22:00"
        text issued_by FK
        timestamptz revoked_at
    }
    checkpoints {
        uuid id PK
        text code UK "G1, G2, G3, G4"
        text kind "gate or desk"
        text relay_host "the lane's Shelly on the gate network"
        bytea code_secret_enc "the lane's code key, encrypted"
        boolean active "on once the lane's turnstile is installed"
    }
    access_events {
        uuid id PK
        text user_id FK
        uuid paper_pass_id FK
        uuid booking_id FK
        uuid checkpoint_id FK
        uuid device_id FK
        text direction "in or out"
        text result "valid or invalid"
        text reason "expired, wrong day, already inside, blocked, stale code"
        text method "phone_passkey, paper_qr, reception_open, auto_close"
        boolean offline "let in while the internet was down"
        text recorded_by FK "staff, for reception_open"
        timestamptz occurred_at "partitioned by year"
    }
    presence {
        uuid id PK
        text user_id FK,UK "one row = inside; anti-passback"
        uuid paper_pass_id FK,UK
        uuid booking_id FK
        uuid checkpoint_id FK
        timestamptz since
    }
    lockers {
        uuid id PK
        text number UK
        text status "free, assigned, out_of_service"
    }
    opening_hours {
        smallint weekday PK
        time opens_at "08:00, every day"
        time closes_at "22:00"
        boolean closed "false, no closing days today"
    }
    settings {
        text key PK "early_entry_minutes = 30, warning_minutes = 15, gate_code_seconds = 5, hold_hours = 24"
        jsonb value
        text updated_by FK
    }
    notifications {
        uuid id PK
        text user_id FK
        uuid booking_id FK
        text kind "expiry_warning, expired, overstay, attendee_approved, receipt_accepted, receipt_rejected"
        text channel "push, email, dashboard"
        timestamptz sent_at
        text error
    }
    push_subscriptions {
        uuid id PK
        text user_id FK
        text endpoint UK
        text p256dh
        text auth
    }
    audit_log {
        bigint id PK
        text actor_id FK
        text action
        text entity
        text entity_id
        jsonb before
        jsonb after
        timestamptz at
    }
```

`audit_log`, `opening_hours`, `settings` and `printer_readings` are drawn without lines to keep the diagram readable. `audit_log.actor_id`, `settings.updated_by` and `printer_readings.recorded_by` point to `user`.

| Table | Who writes it | The rule it holds |
|---|---|---|
| `user`, `session`, `account`, `passkey` | Better Auth (signup); admin sets roles | Email unique; no verification email; no booking until reception activates a plan |
| `plans` | Admin | Seeded from the contract annex; every price (plan, print) is editable and never in code; `free_print_pages` null = unlimited |
| `applications` | The person (apply), reception or admin (decide) | One open application per person (partial unique index on pending and waitlisted); who decided and when are set together, only once decided |
| `subscriptions` | Reception (activate, ID check), jobs (expire) | One active subscription per user (partial unique index); `duration_days` copied at sale and `ends_on = starts_on + duration_days`; a fixed seat only on monthly plans; the ID number is never stored |
| `usage_ledger`, `printer_readings` | API on room booking or cancel; reception for printing; admin for the monthly counter | Remaining = plan allowance − sum for this subscription, unless unlimited; the monthly report puts the ledger's pages next to the counter's difference |
| `payments` | Reception (cash), admin (accepting a transfer, reversals) | Exactly one of subscription or booking; `receipt_no` unique; never updated or deleted, because the app's database role has INSERT and SELECT only; a mistake is fixed by a reversal row pointing at it; no refunds (the meeting) |
| `payment_proofs` | Subscriber or org contact (upload), admin (review) | PDF only (checked by its first bytes), 5 MB max, kept in a private folder and shown only to the admin; the same file can't be sent twice (`sha256` unique); accepting writes the `payments` row and confirms the booking in one transaction |
| `organizations`, `organization_members` | Admin | `headcount_cap` > 0, set per organization |
| `floors`, `spaces`, `space_layouts` | Admin | Capacity > 0, a seat holds exactly 1; layout names don't repeat within a space; out-of-service spaces take no new bookings |
| `bookings` | Subscriber, org contact, reception on their behalf | `EXCLUDE USING gist (space_id WITH =, period WITH &&) WHERE status IN ('held','confirmed','checked_in')`, so two people can never hold the same desk, room or hall at once; `period` is a generated column. `held` until paid; cancel is free while held; `release-holds` cancels a hold after `hold_hours` unless a receipt is waiting for review |
| `booking_attendees` | Org contact (list), the public sign-up page (open events), admin (approve), event staff (tick) | `UNIQUE (booking_id, phone)`; sign-ups stop at `headcount`, counted inside a transaction that locks the booking row; names, phones and answers are blanked 90 days after the event, and the rows stay for counts |
| `devices` | Subscriber (first phone), reception (approve a new one) | One approved phone per user (partial unique index) |
| `paper_passes` | Reception | Valid only on `valid_on`, until 22:00; in and out must take turns (`presence`) |
| `checkpoints` | Admin | One row per lane; a lane goes active when its turnstile is installed |
| `access_events` | `/api/gate/scan`, `/api/scan-sync`, reception, jobs | Every scan is logged, valid or not, with one reason; kept per year |
| `presence` | `/api/gate/scan` in and out, reception (clear a missed exit), `close-day` job | One row per person or paper pass inside: a second entry is refused until they leave |
| `opening_hours`, `settings`, `lockers` | Admin | Nothing about hours or margins lives in code |
| `notifications`, `push_subscriptions` | Jobs, the user's browser | Every alert is logged, so reception can see the customer was told |
| `audit_log` | Every admin or reception write | Who changed what, before and after |

## 4. Cost

| Item | Quantity | Build (LYD) | Per month (LYD) | Price source |
|---|---|---|---|---|
| Libyan Spider VPS Opiliones+ (2 vCPU, 2 GB, 40 GB), billed per quarter | 1 | 170 (first quarter) | about 57 | [libyanspider.com VPS](https://libyanspider.com/?p=24334); 170 LYD/quarter as in the course brief, and the live page may show less (129.80) |
| Domain 360space.ly | 1 | 0 (360 Space already owns it: info@360space.ly) | about 3 (40 a year, already paid by the client) | Course brief, local registrar |
| Samsung Galaxy Tab A9+ 64 GB (gate screen: 4 lane codes, reads paper passes), $219.99 | 1 | 2,486 | 0 | [samsung.com/us Tab A9+](https://www.samsung.com/us/mobile/tablets/galaxy-tab-a/galaxy-tab-a9-plus-5g-64gb-graphite-uscellular-sm-x218uzaausc) |
| Shelly 1 Gen3 relay, one per turnstile lane, $17.19 each | 4 | 776 | 0 | [us.shelly.com](https://us.shelly.com/products/shelly-1-gen3-1) |
| Tera HW0001 2D scanner for reception, $49.99 | 1 | 565 | 0 | [walmart.com](https://www.walmart.com/ip/5474140919) |
| Resend email, free plan (3,000 a month, 100 a day) | 1 | 0 | 0 | [resend.com/pricing](https://resend.com/pricing) |
| Web Push (VAPID) | 1 | 0 | 0 | Browser standard, no provider fee |
| Off-server backup: Cloudflare R2 free tier (10 GB-month; a nightly dump is a few MB), or another store if R2 refuses Tanmia's card | 1 | 0 | 0 | [developers.cloudflare.com/r2/pricing](https://developers.cloudflare.com/r2/pricing/) |
| **Total** | | **3,997** | **about 60** | |

The totals are within the budgets: 5,000 LYD to build and 200 LYD a month. 1 USD = 11.3 LYD. Shipping and customs to Libya for the six devices aren't included; the remaining 1,003 LYD of build budget covers them. One screen serves all four lanes; a tablet per lane would cost about 11,455 LYD, over budget. The client owns one turnstile; the turnstiles for lanes 2 to 4, and installing all of them, are the client's cost. Each lane's relay can be bought when its turnstile arrives.

## 5. When it fails

**What fails:** the internet goes down at the venue. The receptionist said in the meeting that the connection has problems.

**What the user sees:** phones can still reach the server over mobile data, but the gate screen can't receive the "open" command, so it shows "Offline: reception will let you in". The reception laptop keeps the morning's list of who may come in today, refreshed every 5 minutes while it's online. The receptionist checks the person's name, taps Open G1, and the laptop calls that lane's relay directly on the gate network.

Each entry waits on the laptop and goes up with `POST /api/scan-sync` when the connection returns. It lands in `access_events` with `offline = true` and `method = reception_open`, so the manager can see it. A printed "today's list" is the last resort.

What doesn't work offline: new bookings, receipt uploads and payments. The reception screen shows a clear banner saying so.

**Power cut:** the building has a generator. If the power still goes, the turnstiles fail open, so nobody is trapped in a fire.

**Losing data:** a backup runs every hour to the server's own disk, and a copy of the database and the receipt PDFs leaves the server every night. A crash loses at most an hour of records. Tanmia's own developers run the system with a written runbook, and I'm their backup if they get stuck.

**Load:** the brief's busy day is about 60 bookings. With an entry and an exit scan each, that's about 120 scans a day. Average days peak from 10:00 to 14:00 and 16:00 to 18:00, and Saturdays are full. Even then it's a few dozen scans an hour, which one small VPS handles easily. The limit to watch is email: the free Resend plan sends 100 a day. There is no verification email, so even 120 sign-ups on opening day send nothing. Only password resets and the "time ended" message go by email; the 15-minute warning goes by Web Push.

## 6. Not built

**Online payment.** People pay cash at reception or by bank transfer. For a transfer, the customer uploads the bank's PDF receipt, and the admin checks it against the request and accepts it by hand. The contract is signed on paper, and there are no refunds. A local online-payment gateway would be new, unproven work (a proof-of-concept case on its own) and would add monthly fees. It can be added later without changing the `payments` table.

## 7. Overruled

**My agent proposed** that at the door, staff match the person against the name **and a profile photo**. **I removed the photo.** Many subscribers, especially women, won't share a photo or biometrics for religious and cultural reasons, and the client ruled out face and fingerprint. Sharing is stopped instead by the passkey on one approved phone, the gate code that changes every 5 seconds, anti-passback, and reception's live list.

**My agent proposed** that a gate scan only counts when the phone is on the venue's own Wi-Fi, so a code photographed at the door and sent home fails. **I said no, twice.** Logging in to the venue's network is strict, and a passkey on the owner's phone is enough. The risk is written down in section 2, and reception's live list, one-tap block and logs are how it's caught.

**My agent wrote down** that reception confirms every entry. **I corrected it.** People go through the gate on their own; the receptionist is plan B and steps in only when they suspect something.

## 8. What changed in this version

| Before | Now | Why |
|---|---|---|
| Next.js | React + TanStack Router, and Hono + oRPC on Bun, set up with Better-T-Stack | One TypeScript stack that fits Better Auth, Drizzle and the tooling |
| The phone showed a code that changed every 30 s, and the gate tablet scanned it | The gate screen shows a code per lane every 5 s; the phone scans it and signs with a passkey | Nothing on the phone to forward, and the phone's clock no longer matters |
| One gate, one relay | Four lanes on one screen, one relay per lane | The 2nd-floor sketch has four gate places |
| The gate worked offline from a cache | Reception lets people in by name when the internet is down | The new scan needs the server, so reception opens lanes over the local network |
| Reception scanned at the building entrance | Reception sits behind the gates on the 2nd floor and is plan B | Entry is automatic; reception steps in, opens a lane for walk-ins, or blocks someone |
| Daily customers needed the app | A paper QR from reception | A one-time 50 LYD customer won't install an app |
| Verification email at sign-up | None | 120 sign-ups on opening day would pass Resend's 100-a-day limit; reception's activation is the identity check |
| National ID number stored, encrypted | Not stored; only who checked the card and when | The key would sit on the same server; the paper contract already has the number |
| Payments recorded at reception only | Cash at reception, or a bank transfer with a PDF receipt the admin accepts | Customers can pay by transfer without coming in, and the admin still checks every one |
| A wrong payment could be edited | Reversal rows only | An edit erases what happened and could hide missing cash |
| The CHECK read the plan's length from another table | The length is copied into the subscription | A PostgreSQL CHECK can't read another table |
| Holds lasted until paid | Unpaid holds expire after 24 h, unless a receipt is waiting for review | An unpaid hold blocked the space for everyone |
| Events used approved attendee lists and passes | Staff tick names; open events take public sign-ups, deleted after 90 days | There are no turnstiles on the 1st floor or the roof |
| Fixed free print pages | Set by the admin, can be unlimited, checked monthly against the printer | Printing is typed by hand, so the counter is the check |
| One backup a night | Hourly on the server, nightly off it | A crash could lose a whole day of payments |
| Turnstile and relay on the venue Wi-Fi | Their own Wi-Fi, relay password on, cloud off | Anyone on the same Wi-Fi could have opened the turnstile |
| Hosting not decided against Cloudflare | Libyan Spider VPS | LYD billing, data in Libya, long-running jobs and live feeds |
| The starter's login cookie, SameSite=None, no limit on tries | SameSite=Lax, 30-day login, staff asked again after 8 h, 10 sign-in tries a minute | Another site could post to us with the cookie, and a desk laptop left signed in stayed open for a month |
| Bookings typed only into the form | A sentence can fill the booking form; the person checks it and presses Book. Off unless the server has a Claude token | Faster to book, and the AI never books on its own: see `docs/ai-decision.md` |

**Still open:** why the contract annex lists 7 offices (4 × 30, 2 × 19, 1 × 22 m²) when the 2nd-floor plan has 5, the plans of the 1st floor and the roof, and the fields of Tanmia's event form.
