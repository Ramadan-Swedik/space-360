# 360 Space: Ramadan-Swedik

Architecture for the 360 Space registration and rental platform, built from my PRD (`01-PRD.md`) and the receptionist meeting at Tanmia 360 (`05-meeting-notes.md`). It has three diagrams: the **architecture** (section 1), the **ERD** (section 3a, what the business stores) and the **database diagram** (section 3b, every table, column and rule).

## 0. What my PRD adds

These are features the brief doesn't ask for, and where each one lives.

| Feature from my PRD | Where it lives (table, column, server rule, page) |
|---|---|
| Three subscriptions (Pro 500, Advanced 750, Ultimate 900 LYD) that differ in internet, free printing and free meeting hours, plus Daily 50. **Every price is editable by the admin** | `plans` table; page `/admin/plans`. Nothing priced in code. The price is copied into `subscriptions.price_lyd` and `bookings.price_lyd`, so a change only affects new sales |
| Month = 30 days from the signing day, no refund | `subscriptions.starts_on` / `ends_on` (CHECK `ends_on = starts_on + plan.duration_days`); no refund path in `payments` |
| Free meeting hours and print pages that never roll over | `usage_ledger` rows hang off one `subscriptions` row. A renewal is a new row, so the balance starts full without a reset job |
| Fixed numbered seat for monthly subscribers; management agreed to number the desks | `spaces.code` (for example `S-12`, the same number as the label on the desk) and `subscriptions.assigned_space_id`. A `seat_term` booking covers the 30 days |
| At renewal the seat goes to whoever subscribes first; a seat isn't held for the current subscriber | No extra code: the next 30 days are a new `seat_term` booking, and the overlap rule lets only the first one in |
| Private offices of different sizes (4 × 30 m², 2 × 19 m², 1 × 22 m²), each with its own price | `spaces.area_m2` + the price columns on each office row |
| Printing free for subscribers up to the plan's pages; Daily pays 0.5 LYD a page and gets 2 devices | Per plan: `plans.free_print_pages` and `plans.print_page_price_lyd`. Daily row: `free_print_pages = 0`, `print_page_price_lyd = 0.5`, `device_limit = 2`. After a subscriber's free pages, printing is unlimited and paid per page (0.5 at seed) |
| No double booking | `bookings` EXCLUDE constraint: the same `space_id` can't have overlapping `period`s while a booking is held, confirmed or checked in |
| Meeting rooms, private offices and halls by hour, half day or day; Pro and Daily pay | `spaces.hourly_price_lyd`, `half_day_price_lyd`, `day_price_lyd`; the price is copied into `bookings.price_lyd` at booking time |
| Hall layouts change capacity (theatre, classroom, rounds; up to about 220 chairs) | `space_layouts`; server rule: `bookings.headcount` ≤ the capacity of the chosen layout |
| Organizations with a custom cap and attendee list approved by the admin | `organizations`, `organization_members`, `booking_attendees` (status invited, approved or rejected); page `/org` |
| Self-signup, but no booking until reception activates a plan | Better Auth email + password with email verification; `subscriptions.status = pending` until `activated_by` is set |
| National ID number seen only by management and the legal office | A separate `identity_documents` table with the number encrypted. Only `/api/admin/*` reads it; it's never in a pass or on reception screens |
| Rotating QR (30 s), one phone per person, no screenshots | `passes.secret_enc` + `passes.last_step` (stops replay); `devices` (one active phone per user, a new phone needs staff approval) |
| Anti-passback, entry and exit at two checkpoints (reception, upstairs gate) | `presence` (one row per person inside, so no second entry); `access_events` (every scan, in or out, valid or not, with reason) |
| Open every day 08:00 to 22:00, no closing days; early entry up to 30 min before; auto check-out at 22:00; no-show | `opening_hours` (seeded 08:00 to 22:00 for all 7 days), `settings.early_entry_minutes`; pg-boss jobs `close-day` and `mark-no-shows` |
| Expiry alert for reception and for the customer | pg-boss jobs `expiry-warning` (T-15 min) and `expired`; Server-Sent Events to `/reception`; Web Push and email to the customer; logged in `notifications` |
| Payments in cash or transfer with a receipt number | `payments` (`receipt_no` unique, `recorded_by`) |
| Lockers for Advanced and Ultimate | `lockers`; `subscriptions.locker_id`; server rule: only plans with `locker_included` |
| Records kept per year (the meeting: since Jan 2026, archived yearly) | `access_events` partitioned by year; the yearly CSV export is kept in R2 |
| Audit of every staff change | `audit_log` |
| 2D floor map now, 3D later | `floors.map_svg_key` + `spaces.map_x/y/w/h`; a 3D view reads the same rows later |

## 1. Diagram

### 1a. System architecture

```mermaid
flowchart TB
    subgraph PEOPLE["Who uses it · a browser, nothing to install"]
        direction LR
        SUB["<b>Subscriber</b> · own phone, installed web app<br/>book on the floor map · my pass (rotating QR)<br/>balance · expiry notice"]
        ORG["<b>Organization contact</b> · phone or laptop<br/>book a hall + layout · upload attendee list"]
        REC["<b>Receptionist</b> · reception laptop, ground floor<br/>USB QR scanner · today's list · who is inside<br/>activate plan · record payment · live alerts"]
        ADM["<b>Admin</b> · the manager<br/>plans, prices, spaces, layouts, hours<br/>approve attendees · reports · ID numbers"]
    end

    subgraph GATE["Upstairs gate · coworking floor"]
        direction LR
        KIOSK["<b>Gate kiosk</b> · Android tablet, kiosk mode<br/>camera scans the QR · green or red + name<br/><i>offline cache of today's passes</i>"]
        RELAY["<b>Shelly 1 relay</b><br/>dry contact on the existing turnstile"]
        KIOSK -->|"valid → open, local Wi-Fi call"| RELAY
    end

    subgraph VPS["Libyan Spider VPS Opiliones+ · Tripoli · Docker Compose"]
        direction TB
        CADDY["<b>Caddy</b><br/>HTTPS for app.360space.ly"]
        subgraph APP["Next.js app · TypeScript · Bun"]
            direction LR
            PAGES["<b>Pages</b> · Arabic first, RTL<br/>/map /book /pass /my-bookings /org<br/>/reception /gate /admin"]
            AUTH["<b>Better Auth</b><br/>email + password, email verified<br/>roles: subscriber, org, reception, admin"]
            API["<b>Hono API</b> + Zod<br/>/bookings /verify /scan-sync<br/>/subscriptions /payments /admin/*"]
            SSE["<b>Live feed</b> · Server-Sent Events<br/>who is inside · expiry alerts"]
            JOBS["<b>pg-boss jobs</b><br/>expiry-warning · expired · close-day<br/>mark-no-shows · nightly backup"]
        end
        PG[("<b>PostgreSQL 18</b> · Drizzle<br/>bookings EXCLUDE overlap<br/>presence = anti-passback<br/>LISTEN / NOTIFY → live feed")]
    end

    RESEND["<b>Resend</b> · email<br/>free 3,000 a month, 100 a day"]
    PUSH["<b>Web Push</b> · browser push service<br/>free, VAPID keys"]
    R2["<b>Cloudflare R2</b><br/>nightly pg_dump + yearly attendance export<br/>free up to 10 GB"]

    PEOPLE -->|"HTTPS"| CADDY
    KIOSK -->|"HTTPS: verify, or sync scans when back online"| CADDY
    CADDY --> PAGES
    PAGES --> AUTH
    PAGES --> API
    API -->|"role check first"| AUTH
    API -->|"one transaction per booking, overlap → 409"| PG
    API -->|"verify: HMAC + step + presence"| PG
    PG -->|"NOTIFY scan / alert"| SSE
    SSE -->|"live"| REC
    JOBS --> PG
    JOBS -->|"T-15 and at expiry"| PUSH
    JOBS -->|"at expiry only, stays under 100 a day"| RESEND
    JOBS -->|"every night"| R2
    PUSH --> SUB
    RESEND --> SUB
```

### 1b. One scan at the gate, online and offline

```mermaid
sequenceDiagram
    autonumber
    participant P as Subscriber phone
    participant K as Gate kiosk
    participant S as Server (Hono API)
    participant D as PostgreSQL
    participant G as Turnstile relay
    Note over P: QR = pass id + time step + HMAC(secret, step)<br/>new code every 30 s, made on the phone, works offline
    P->>K: show the QR
    alt internet up
        K->>S: POST /verify with code, checkpoint, direction
        S->>D: pass active? booking today and inside time (+30 min early)?<br/>step not used before? no presence row?
        D-->>S: yes
        S->>D: insert access_event (valid) · insert presence · pass.last_step = step
        S-->>K: valid · name · plan · seat S-12
        K->>G: open
        S--)D: NOTIFY → reception screen updates
    else internet down
        K->>K: check HMAC against today's cached passes<br/>check its own local presence list
        K->>G: open
        K->>K: keep the scan, offline = true
        K->>S: POST /scan-sync when back online
        S->>D: insert access_events (offline = true) · rebuild presence
    end
```

## 2. Stack

| Part | Runs on | Why |
|---|---|---|
| Next.js (App Router) + TypeScript, Bun | VPS, Docker | One app for subscriber, reception, gate and admin pages; it's the course stack, so another trainee can maintain it |
| Installed web app (PWA via Serwist) | Subscriber phone, gate tablet | No app store. The pass is made on the phone offline; the gate keeps an offline cache. Web Push works when installed |
| shadcn/ui + next-intl | Browser | Reuse, not rebuild. Arabic right-to-left first, English second |
| Hono + Zod | Same container as Next.js | Every write is validated, with clear status codes (201, 400, 409) |
| Better Auth (email + password, admin plugin) | Same container | Email is the one required contact the client chose; phone is optional. Roles come from the admin plugin |
| PostgreSQL 18 + Drizzle | VPS, Docker volume | An `EXCLUDE` constraint stops double booking in the database itself; `tstzrange` holds periods; LISTEN/NOTIFY drives the live reception screen |
| pg-boss | Same container, uses Postgres | Timed jobs (expiry, closing, no-show, backup) with no extra Redis server |
| Server-Sent Events | Same container | One-way live feed to reception; simpler than WebSockets |
| Web Crypto HMAC (rotating QR), `qrcode`, ZXing scanner | Phone, kiosk, server | Same idea as WhatsApp's linked-device code, which the meeting brought up. No library to trust with the secret |
| Shelly 1 Gen3 relay | Next to the turnstile | The client already owns a turnstile that isn't installed; a dry-contact relay opens it from the kiosk over local Wi-Fi |
| Tera USB 2D scanner | Reception laptop | A laptop webcam is slow on phone screens (PRD risk R5); a scanner reads a screen in under a second |
| Caddy | VPS | Automatic HTTPS |
| Libyan Spider VPS | Tripoli data centre | Paid in LYD by a Libyan company, close to users; covers the whole app in the budget |
| Resend, Web Push, Cloudflare R2 | Outside services | All free at this size |

**ID choice:** `uuid` (v7) for our tables. It's ordered by time so inserts stay fast, and it can't be guessed in a URL. Better Auth's own tables keep its `text` ids.

**Check-in choice: a rotating QR on the subscriber's phone.** The client left check-in open; my PRD chose this, and here is why it fits:
- **No biometrics.** The client ruled out face and fingerprint, and many subscribers, especially women, won't share them.
- **The receptionist prefers QR**, as they said in the meeting.
- **It can't be shared.** The code changes every 30 seconds and works on one approved phone only, so a screenshot or a forwarded code fails. A card (NFC) can be lent, so it stays an optional phase 2.
- **It survives the venue's weak internet.** The phone makes the code offline, and the gate checks it from its cache.
- **Nothing to buy per person.** About 120 subscribers already carry phones; there are no cards to print or replace.

## 3. Data

### 3a. ERD: what the business stores

The business view. Section 3b has every column.

```mermaid
erDiagram
    PERSON ||--o| IDENTITY_RECORD : "has, admin-only"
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
    BOOKING ||--o{ ATTENDEE : "lists, admin approves"
    PERSON ||--o{ DEVICE : "owns one active"
    BOOKING ||--o{ PASS : "issues"
    DEVICE ||--o{ PASS : "shows"
    PASS ||--o{ ACCESS_EVENT : "scanned as"
    CHECKPOINT ||--o{ ACCESS_EVENT : "records"
    PERSON ||--o| PRESENCE : "is inside now"
    PERSON ||--o{ NOTIFICATION : "receives"
```

### 3b. Database diagram: every table

```mermaid
erDiagram
    user ||--o{ session : "logs in"
    user ||--o{ account : "password lives in"
    user ||--o| identity_documents : "admin-only"
    user ||--o{ subscriptions : "signs"
    plans ||--o{ subscriptions : "defines"
    spaces |o--o{ subscriptions : "assigned seat"
    lockers |o--o{ subscriptions : "assigned locker"
    subscriptions ||--o{ usage_ledger : "balance"
    subscriptions |o--o{ payments : "paid by"
    bookings |o--o{ payments : "paid by"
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
    user ||--o{ devices : "phones"
    bookings ||--o{ passes : "issues"
    user ||--o{ passes : "holds"
    devices ||--o{ passes : "bound to"
    passes |o--o{ access_events : "scanned"
    checkpoints ||--o{ access_events : "at"
    user ||--o| presence : "inside now"
    user ||--o{ notifications : "receives"
    user ||--o{ push_subscriptions : "browsers"

    user {
        text id PK
        text name
        text email UK "required, verified"
        boolean emailVerified
        text phone "optional, WhatsApp preferred"
        text role "subscriber, org, reception, admin"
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
    identity_documents {
        text user_id PK,FK
        bytea national_id_enc "encrypted, admin API only"
        text recorded_by FK
        timestamptz recorded_at
    }
    plans {
        uuid id PK
        text name "Pro, Advanced, Ultimate, Daily"
        text billing_unit "day or month"
        int duration_days "1 or 30"
        numeric price_lyd "500, 750, 900, 50 at seed"
        int free_meeting_minutes "0, 300, 1200"
        int free_print_pages "15, 45, 80, Daily 0"
        numeric print_page_price_lyd "0.5 at seed; subscribers pay only after free pages"
        int device_limit "2, 3, null = unlimited, Daily 2"
        int internet_mbps "8, 16, 24, 12"
        boolean locker_included
        boolean active
    }
    subscriptions {
        uuid id PK
        text user_id FK
        uuid plan_id FK
        date starts_on "day of signing"
        date ends_on "CHECK = starts_on + duration_days"
        text status "pending, active, expired, paused"
        text contract_no UK
        date contract_signed_on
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
    payments {
        uuid id PK
        uuid subscription_id FK "this or booking_id, CHECK one"
        uuid booking_id FK
        numeric amount_lyd "CHECK > 0"
        text method "cash or transfer"
        text receipt_no UK
        text recorded_by FK
        timestamptz paid_at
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
        text name "ground, first, second"
        int level
        text map_svg_key "floor plan file"
    }
    spaces {
        uuid id PK
        uuid floor_id FK
        text code UK "S-12, same as the desk label"
        text kind "seat, private_office, meeting_room, hall"
        text name
        int capacity "CHECK > 0, set by admin"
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
        text name "theatre, classroom, rounds, boardroom"
        int capacity "CHECK > 0"
    }
    bookings {
        uuid id PK
        uuid space_id FK
        text user_id FK "this or organization_id"
        uuid organization_id FK
        uuid subscription_id FK
        text kind "seat_term, seat_day, office, room, event"
        tstzrange period "EXCLUDE overlap per space while live"
        uuid layout_id FK
        int headcount "server rule: up to layout capacity and org cap"
        text status "held, confirmed, checked_in, completed, no_show, cancelled"
        numeric price_lyd "snapshot"
        text cancel_reason
        text created_by FK
        timestamptz created_at
    }
    booking_attendees {
        uuid id PK
        uuid booking_id FK
        text full_name
        text phone
        text email
        text user_id FK "filled when they make an account"
        text status "invited, approved, rejected"
        text approved_by FK
    }
    devices {
        uuid id PK
        text user_id FK "partial UK: one active per user"
        text label
        text key_hash
        text approved_by FK "staff, for a new phone"
        timestamptz revoked_at
    }
    passes {
        uuid id PK
        uuid booking_id FK
        text user_id FK "UK with booking_id"
        uuid device_id FK
        bytea secret_enc "HMAC key, encrypted"
        bigint last_step "replay guard"
        timestamptz revoked_at "set on cancel or expiry"
    }
    checkpoints {
        uuid id PK
        text name "reception, upstairs gate"
        text kind "desk or gate"
    }
    access_events {
        uuid id PK
        uuid pass_id FK
        text user_id FK
        uuid booking_id FK
        uuid checkpoint_id FK
        text direction "in or out"
        text result "valid or invalid"
        text reason "expired, wrong day, already inside, cap reached"
        text method "qr_camera, qr_scanner, manual_code, auto_close, staff"
        boolean offline "scanned while the internet was down"
        text scanned_by FK
        timestamptz occurred_at "partitioned by year"
    }
    presence {
        text user_id PK,FK "one row = inside; anti-passback"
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
        text key PK "early_entry_minutes = 30, warning_minutes = 15, qr_step_seconds = 30"
        jsonb value
        text updated_by FK
    }
    notifications {
        uuid id PK
        text user_id FK
        uuid booking_id FK
        text kind "expiry_warning, expired, overstay, attendee_approved"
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

`audit_log`, `opening_hours`, `settings` and `checkpoints` are drawn without lines to keep the diagram readable. `audit_log.actor_id` and `settings.updated_by` point to `user`.

| Table | Who writes it | The rule it holds |
|---|---|---|
| `user`, `session`, `account` | Better Auth (signup); admin sets roles | Email unique and verified; no booking until a plan is active |
| `identity_documents` | Admin, or reception at signing (write only) | Encrypted; only `/api/admin/*` can read it, never shown on reception screens or passes |
| `plans` | Admin | Seeded from the contract annex; every price (plan, print) is editable and never in code |
| `subscriptions` | Reception (activate), jobs (expire) | One active subscription per user (partial unique index); `ends_on = starts_on + 30`; a fixed seat only on monthly plans |
| `usage_ledger` | API on room booking or cancel; reception for printing | Remaining = plan allowance − sum for this subscription; a booking over the balance is paid at the room price |
| `payments` | Reception | Exactly one of subscription or booking; `receipt_no` unique; no refunds (the meeting) |
| `organizations`, `organization_members` | Admin | `headcount_cap` > 0, set per organization |
| `floors`, `spaces`, `space_layouts` | Admin | Capacity > 0; out-of-service spaces take no new bookings |
| `bookings` | Subscriber, org contact, reception on their behalf | `EXCLUDE USING gist (space_id WITH =, period WITH &&) WHERE status IN ('held','confirmed','checked_in')`, so two people can never hold the same desk, room or hall at once. `held` until paid; cancel is free while held |
| `booking_attendees` | Org contact (upload), admin (approve) | Only approved attendees get a pass; count ≤ `headcount` |
| `devices` | User (first phone), reception (approve a new one) | One active device per user (partial unique index) |
| `passes` | API when a booking is confirmed | Code valid only for the current or previous 30 s step, and only once (`last_step`); revoked on cancel or expiry |
| `access_events` | `/verify`, `/scan-sync`, jobs | Every scan is logged, valid or not, with one reason; kept per year |
| `presence` | `/verify` in and out, `close-day` job | Primary key on `user_id`: a second entry is refused until the person checks out |
| `opening_hours`, `settings`, `lockers`, `checkpoints` | Admin | Nothing about hours or margins lives in code |
| `notifications`, `push_subscriptions` | Jobs, the user's browser | Every alert is logged, so reception can see the customer was told |
| `audit_log` | Every admin or reception write | Who changed what, before and after |

## 4. Cost

| Item | Quantity | Build (LYD) | Per month (LYD) | Price source |
|---|---|---|---|---|
| Libyan Spider VPS Opiliones+ (2 vCPU, 2 GB, 40 GB), billed per quarter | 1 | 170 (first quarter) | about 57 | [libyanspider.com VPS](https://libyanspider.com/?p=24334); 170 LYD/quarter as in the course brief, and the live page may show less (129.80) |
| Domain 360space.ly | 1 | 0 (360 Space already owns it: info@360space.ly) | about 3 (40 a year, already paid by the client) | Course brief, local registrar |
| Samsung Galaxy Tab A9+ 64 GB (gate kiosk), $219.99 | 1 | 2,486 | 0 | [samsung.com/us Tab A9+](https://www.samsung.com/us/mobile/tablets/galaxy-tab-a/galaxy-tab-a9-plus-5g-64gb-graphite-uscellular-sm-x218uzaausc) |
| Shelly 1 Gen3 relay for the existing turnstile, $17.19 | 1 | 194 | 0 | [us.shelly.com](https://us.shelly.com/products/shelly-1-gen3-1) |
| Tera HW0001 2D scanner for reception, $49.99 | 1 | 565 | 0 | [walmart.com](https://www.walmart.com/ip/5474140919) |
| Resend email, free plan (3,000 a month, 100 a day) | 1 | 0 | 0 | [resend.com/pricing](https://resend.com/pricing) |
| Web Push (VAPID) | 1 | 0 | 0 | Browser standard, no provider fee |
| Cloudflare R2 backups (free 10 GB-month; a nightly dump is a few MB) | 1 | 0 | 0 | [developers.cloudflare.com/r2/pricing](https://developers.cloudflare.com/r2/pricing/) |
| **Total** | | **3,415** | **about 60** | |

The totals are within the budgets: 5,000 LYD to build and 200 LYD a month. 1 USD = 11.3 LYD. Shipping and customs to Libya for the three devices aren't included; the remaining 1,585 LYD of build budget covers them. Installing the turnstile is the client's work, since they already own it.

## 5. When it fails

**What fails:** the internet goes down at the venue. The receptionist said in the meeting that the connection has problems.

**What the user sees:** the subscriber's phone still shows a working QR, because the code is made on the phone from the pass secret and the clock, with no network needed. The gate tablet checks it against today's passes, which it downloaded that morning and refreshes every 5 minutes. It also checks its own list of who is inside. It turns green and opens the turnstile, and the screen shows a small "offline" mark.

Each scan is kept on the tablet and sent with `POST /scan-sync` when the connection returns. Those scans land in `access_events` with `offline = true`, so the manager can see them. At reception the same applies: the laptop page keeps working from its cache, and a printable "today's list" is the last resort.

What doesn't work offline: new bookings and payments, and the reception screen shows a clear banner saying so.

**Load:** the brief's busy day is about 60 bookings. With an entry and an exit scan each, that's about 120 scans a day. Average days peak from 10:00 to 14:00 and 16:00 to 18:00, and Saturdays are full. Even then it's a few dozen scans an hour, which one small VPS handles easily. The limit to watch is email: the free Resend plan sends 100 a day, so only the "time ended" message goes by email, and the 15-minute warning goes by Web Push.

## 6. Not built

**Online payment.** In the meeting, people pay cash or by bank transfer at reception, the contract is signed on paper, and there are no refunds. A local online-payment gateway would be new, unproven work (a proof-of-concept case on its own) and would add monthly fees. The receptionist records each payment with a receipt number, and online payment can be added later without changing the `payments` table.

## 7. Overruled

**My agent proposed** that at the door, staff match the person against the name **and a profile photo**. **I removed the photo.** Many subscribers, especially women, won't share a photo or biometrics for religious and cultural reasons, and the client ruled out face and fingerprint. Sharing is stopped instead by the rotating 30-second code, one phone per person, anti-passback, and the name and seat shown at the scan.
