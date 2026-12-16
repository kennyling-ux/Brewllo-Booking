# Brewllo-Booking

The Brewllo night booking web app. A host books a table, group or catering in under a minute, then
shares one invite link. Friends join and pick their own food and drinks, everyone sees a live
headcount, and everyone pays at the counter after the night. Only catering, whole cakes and
strike prepay go through HitPay.

**Stack:** Next.js 16 (App Router) on Vercel · Supabase (Postgres, Realtime, Auth) · HitPay ·
WhatsApp Cloud API · Resend (email) · Telegram (owner alerts). No UI kit: plain CSS with an
Inter type system.

## What's in it

| Area | Where |
| --- | --- |
| Landing page from Instagram (`?type=group` opens straight into a type, `?src=` tracks the post) | `src/app/page.tsx` |
| Booking flow, one URL per step, saved on the phone | `src/app/book/` |
| Host and guest page: live headcount, orders, invite, confirm, change, cancel | `src/app/b/[token]/` |
| Invite link with WhatsApp preview card | `src/app/j/[code]/` |
| Find my booking | `src/app/find/` |
| HitPay return page and webhook | `src/app/pay/`, `src/app/api/hitpay/webhook/` |
| Scheduled jobs (reminders, confirmations, group cutoff and conversion) | `src/lib/cron.ts`, `src/app/api/cron/` |
| Owner admin (installable): Tonight, Counter, Calendar, Manual booking, Menu, Settings, Close a night, Strikes, CSV export | `src/app/admin/` |
| Business rules (capacity, cutoffs, refunds, strikes) | `src/lib/rules.ts` (unit-tested) |
| Booking service (seat holds, joins, orders, payments, refunds) | `src/lib/bookings.ts` |
| Messages | `src/lib/notify.ts`, `docs/whatsapp-templates.md` |
| Database schema, seat-hold function, row-level security, live pings | `supabase/migrations/` |
| Design system (tokens, type scale, motion) | `src/app/globals.css` |

Every business number (seats, headcount limits, cutoffs, grace period, strike rules, opening hours)
is a setting in **Admin > Settings**, not code.

## Project structure

```
Brewllo-Booking/
├── src/
│   ├── app/                 routes (public pages, admin, API)
│   │   ├── actions.ts       public server actions (token-checked)
│   │   ├── admin/           owner admin + its server actions
│   │   ├── api/             availability, calendar (.ics), cron, HitPay webhook
│   │   ├── b/[token]/       personal booking page (host or guest)
│   │   ├── book/[step]/     booking flow
│   │   ├── j/[code]/        invite page + preview image
│   │   └── globals.css      design system
│   ├── components/          shared UI (sheet, menu picker, share, live refresh, icons)
│   ├── lib/                 server logic and pure rules
│   └── proxy.ts             keeps owner sessions fresh on /admin
├── supabase/
│   ├── migrations/          schema
│   ├── seed.sql             starter menu
│   └── scheduler.sql        15-minute job schedule (pg_cron)
├── tests/
│   ├── unit/                rules tests (node --test)
│   └── e2e/                 phone-viewport smoke tests (Playwright)
├── docs/                    WhatsApp templates, decisions
└── scripts/local-db.sh      throwaway local Postgres
```

## Run it locally

Needs Node 20+ and a local Postgres 15+ (or a Supabase project).

```bash
npm install
npm run db:local            # starts Postgres on :54329, applies migrations and the starter menu
cp .env.example .env.local  # then set DATABASE_URL=postgres://postgres@localhost:54329/brewllo
                            # and ADMIN_DEV_BYPASS=1 to open /admin without signing in
npm run dev
```

Without a HitPay key, local runs use a built-in **test checkout** so the cake and catering flow can
be tried end to end. Without WhatsApp or email keys, messages are logged to the console.

Tests:

```bash
npm test                                   # rules: capacity, cutoffs, refunds, strikes, phones
node tests/e2e/smoke.mjs                   # needs the app running and Playwright installed
node tests/e2e/admin.mjs                   # owner admin (with ADMIN_DEV_BYPASS=1)
```

## Current setup

- **Database:** schema and starter menu are applied to the *Brewllo Online Order* Supabase project
  (Singapore), alongside the online-order tables. Step 1 below is already done.
- **Vercel:** project `brewllo-booking`, linked to this repo. Until the app is merged into `main`,
  set Settings > Git > Production Branch to the branch that holds it, or merge it.
- **Testing payments on a preview:** add `HITPAY_MOCK=1` to the *Preview* environment only, to use
  the built-in test checkout. It is ignored on production.

## Go live (about an hour)

1. **Supabase.** Create a project in Singapore (`ap-southeast-1`). In the SQL editor run
   `supabase/migrations/20261216000000_init.sql`, then `supabase/seed.sql`. Copy the
   **Transaction pooler** connection string (port 6543), the project URL and the anon key.
2. **Supabase Auth** (owner sign-in). Authentication > URL configuration: set Site URL to your
   domain and add `https://YOUR-DOMAIN/admin/auth/callback` as a redirect URL.
3. **Vercel.** Import this GitHub repo, framework Next.js. Add the variables from `.env.example`
   (at least `DATABASE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `NEXT_PUBLIC_SITE_URL`, `ADMIN_EMAILS`, `CRON_SECRET`). Deploy. Functions run in Singapore
   (`sin1`, next to the database).
4. **Scheduler.** In the Supabase SQL editor run `supabase/scheduler.sql` with your domain and
   `CRON_SECRET` filled in. (On Vercel Pro you can use Vercel Cron instead: add
   `"crons": [{ "path": "/api/cron", "schedule": "*/15 * * * *" }]` to `vercel.json`.)
5. **HitPay.** Build against sandbox first: set `HITPAY_API_KEY` (sandbox) and register
   `https://YOUR-DOMAIN/api/hitpay/webhook` under Developers > Webhook Endpoints for
   `payment_request.completed` and `charge.updated`; put that endpoint's salt in `HITPAY_SALT`.
   When ready, switch to the live key and salt and set `HITPAY_ENV=live`.
6. **Messages.** Email works as soon as `RESEND_API_KEY` and a verified `EMAIL_FROM` domain are
   set. For WhatsApp, submit the templates in `docs/whatsapp-templates.md`, then set
   `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`. For owner alerts, create a Telegram bot with
   @BotFather, add it to the owners' group, and set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.
7. **Owners.** Open `/admin` on each owner's phone, sign in with the email link, then
   **Add to Home Screen**. Set opening hours, menu photos, address and WhatsApp number in Settings.
8. **Instagram.** Put the domain in the bio. Use `?type=group` or `?src=post-name` on links in
   posts to open straight into a type and track where bookings came from.

Before announcing it, run one real booking of each type through Instagram's and WhatsApp's in-app
browsers on Android and iPhone, including an FPX bank redirect.

## How the important parts work

- **Seats can't be double-booked.** `hold_seats()` in Postgres takes a per-night lock, checks the
  peak seats in use across the booking's seating time and the night's group limit, and the booking
  is written in the same transaction. Tested with eight simultaneous group bookings for one night:
  exactly one wins.
- **Payments are confirmed by webhook only.** A booking that needs payment is *Pending payment*
  with seats held for 10 minutes. The signed `payment_request.completed` webhook (HMAC-SHA256 of
  the raw body with the endpoint's salt) confirms it; duplicate deliveries are ignored. A payment
  that lands after its hold is honoured if seats are still free, otherwise refunded automatically.
- **Access without accounts.** Hosts and guests each get a personal link with an unguessable
  token. Every table has row-level security on with no client policies, so the browser can't read
  data directly; the server checks the token's role on every action.
- **Live headcount.** A database trigger pings the booking's Supabase Realtime channel when
  someone joins or orders. Open booking pages refresh from the server; the ping carries no personal
  data. Pages also poll gently as a fallback.
- **Scheduled jobs** (every 15 minutes, idempotent): expire unpaid holds; group headcount reminder 3
  days before; close group orders 24 hours before (turning a group under 12 into a table, keeping
  its slot and orders); ask table hosts to confirm at 3pm on the day; alert owners about unconfirmed
  groups 12 hours before; send reminders 24 hours before (catering: 3 days); send owners a 6pm summary.

## Performance

Measured on a production build, Pixel 7 viewport, throttled to 4G (1.6 Mbps, 150 ms) with a 4×
slower CPU: landing, invite and first booking step reach Largest Contentful Paint in about 1.2 s
and are fully loaded in about 1.5 s. Layout shift is 0. Compressed JavaScript is about 145 to
150 KB per page, of which about 110 KB is React and the Next.js runtime; the brief's 90 KB target
isn't reachable on this stack, but the under-2-second target is met. The Supabase Realtime client
(17 KB) loads only after the page is interactive.

See `docs/decisions.md` for how the brief's open questions were handled.
