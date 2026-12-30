# FitnessMage

A macro-nutrient tracking app with a web dashboard and mobile PWA. Log meals on your phone, manage your food library on desktop, and track progress toward daily macro goals.

## Features

**Mobile (PWA)**
- Daily macro progress dashboard (calories, protein, carbs, fat)
- Food logging with barcode scanner, USDA search, and manual entry
- Meal tracking grouped by breakfast/lunch/dinner/snack
- Saved meals and favorite foods for quick logging
- Weekly overview with daily totals
- Passwordless device linking via QR code

**Web**
- Food library management with USDA and Open Food Facts import
- Saved meal presets with configurable servings
- Reports with calorie trends, goal achievement, and streaks
- Settings for daily macro goals, units, and meal time boundaries
- Device management for linked mobile devices

## Tech Stack

- **Framework:** Next.js 16 (App Router)
- **Language:** TypeScript
- **Styling:** Tailwind CSS + Shadcn/ui
- **Database:** Supabase (PostgreSQL + Auth + RLS)
- **Data Fetching:** SWR with optimistic updates
- **Package Manager:** pnpm

## Getting Started

### Prerequisites

- Node.js 22 (see `.nvmrc`)
- pnpm 11 (the exact version is pinned in `packageManager` in `package.json`)
- [Supabase CLI](https://supabase.com/docs/guides/cli)
- Docker Desktop (for local Supabase)

### Setup

```bash
# Install dependencies
pnpm install

# Start local Supabase
pnpm db:start

# Generate TypeScript types from the database schema
pnpm db:typegen

# Start the dev server
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Environment Variables

Create a `.env.local` file in the project root:

```
SUPABASE_URL=http://127.0.0.1:54361
SUPABASE_PUBLISHABLE_KEY=<anon key from supabase start output>
SUPABASE_SERVICE_ROLE_KEY=<service role key from supabase start output>
SUPABASE_JWT_SECRET=<JWT secret from supabase status -o env>
```

A missing setting fails on first use with `Missing required environment variable: <NAME>` in the server log.

All env vars are server-only — no `NEXT_PUBLIC_` prefix. Client-side code communicates through Next.js API routes.

## Scripts

| Script | Description |
|---|---|
| `pnpm dev` | Start dev server |
| `pnpm dev:https` | Dev server with HTTPS (for mobile testing) |
| `pnpm build` | Production build |
| `pnpm lint` | Run ESLint |
| `pnpm typecheck` | Run TypeScript type checking |
| `pnpm test` | Run the Vitest suite once (as CI does) |
| `pnpm test:watch` | Run Vitest in watch mode |
| `pnpm test:e2e` | Run the Playwright phone and desktop journeys (needs local Supabase) |
| `pnpm check` | Full pre-PR check: lint, typecheck, tests, build |
| `pnpm db:start` | Start local Supabase |
| `pnpm db:stop` | Stop local Supabase |
| `pnpm db:reset` | Reset database and re-run migrations |
| `pnpm db:push` | Push schema changes to Supabase |
| `pnpm db:typegen` | Generate TypeScript types from schema |

## Testing

While working, keep the fast loop running. It re-runs affected tests on save and needs no database or credentials:

```bash
pnpm test:watch
```

Before opening a PR, run the full check (lint, typecheck, tests, production build):

```bash
pnpm install --frozen-lockfile
pnpm check
```

The build needs a `.env.local`. Without a local Supabase, the placeholders are enough (`cp .env.local.example .env.local`; this overwrites an existing file). The build downloads the Inter font from Google Fonts, so it needs network access.

Tests live next to the code as `src/**/*.test.ts`; shared typed fixtures are in `src/test/fixtures/`. `src/test/db/` applies every migration to an in-process Postgres ([PGlite](https://pglite.dev)) to test row-level security without Docker.

### End-to-end tests

Playwright drives the daily workflow and pairing in two projects: `phone` (390px, touch) and `desktop` (1280px). With Docker running:

```bash
pnpm exec playwright install chromium   # once
pnpm db:start
pnpm test:e2e
pnpm test:e2e --project=phone           # one project only
```

The command builds the app and serves it on port 3100, so that port must be free. It reads the Supabase URL and keys from `supabase status`, ignores the ones in `.env.local`, and refuses a Supabase that is not on localhost.

- Each test creates its own `@example.test` user and deletes it, and the foods it added, before and after. Your other local data is left alone.
- USDA, Open Food Facts and DSLD are stubbed in the server process (`e2e/support/offline-fetch.mjs`); any other outbound request from the app or browser fails. The build itself still downloads the Inter font.
- The camera and barcode detector are stubbed, and the browser clock is fixed.
- On failure, share only `e2e-artifacts/`: passwords, tokens, pairing codes, emails and local paths are removed, and there are no screenshots. `test-results/` is raw and must not be shared. CI uploads only `e2e-artifacts/`.

Open a sanitized trace with `pnpm exec playwright show-trace e2e-artifacts/<test>/trace.zip`.

## Project Structure

```
src/
├── app/
│   ├── (mobile)/     # Mobile PWA pages (home, track, add, weekly, link)
│   ├── (web)/        # Desktop pages (foods, meals, reports, settings, devices)
│   ├── (auth)/       # Login and signup
│   ├── api/          # API routes
│   └── landing/      # Marketing page
├── components/       # Shared UI components
├── hooks/            # SWR data-fetching hooks
└── lib/              # Utilities, auth, API helpers
supabase/
├── migrations/       # Database migrations
└── seed.sql          # Seed data for local development
```

## Auth Architecture

- **Web:** Supabase session in cookies. `proxy.ts` refreshes it for pages; API routes refresh it themselves. Web requests query the database with that session.
- **Mobile:** a device token in localStorage (with a cookie copy for the iOS install transition), sent as `Authorization: Bearer <token>`. No login on the phone.
- `resolveUser()` uses the device token when one is sent and the session otherwise. A token is never overridden by a web session in the same browser.

### The device bridge

A phone has no Supabase session, and each phone must be revocable on its own, so it keeps a device token. For a valid token the server signs a 5-minute JWT for the owner with `SUPABASE_JWT_SECRET`, so row-level security applies as it does on the web. The Supabase project must therefore keep its HS256 (legacy) JWT secret enabled; rotating it needs the new value in the environment but does not unlink phones.

- **Pairing:** the phone requests a 6-character code, valid 5 minutes; the signed-in web app claims it.
- **Expiry:** device tokens do not expire. Revoke or remove a device under Devices; signing out of the web does not unlink phones.
- **Rate limits** are per server instance (`src/lib/api/rate-limit.ts`); no shared store is used.

## Food Ownership

- A food with `user_id` set is private: only its owner can read or change it.
- A food with `user_id IS NULL` is in the shared catalog: read-only to users. It is written only by `src/lib/foods/shared-catalog.ts` (service role), from a provider preview the server signed. Data not tied to the barcode by a provider (a supplement label or USDA entry matched by name, or a fallback during an outage) is saved to the user's own foods instead.
- Food request bodies are validated against the allow-lists in `src/lib/foods/schema.ts`; unknown fields, including ownership, are rejected.
- Food references (log, meals, favorites) must point to a food the user can see.
- A food that a saved meal or the log uses cannot be deleted. A logged saved meal cannot be deleted either.
- A log entry keeps the serving and nutrition it was created with. Editing servings scales from that snapshot, copying keeps each entry's values and snapshot, and undoing a delete puts the same row back.
- Search and barcode lookups answer `503` when the external database is unavailable and nothing local matches, so an outage is not shown as "no results".

## Saving Meals

A meal and its ingredient list are written by one database function, `save_meal`, so a save commits as a whole or not at all. `POST /api/meals` creates and `PUT /api/meals/[id]` replaces; both take the full ingredient list. The function runs as the caller, so row-level security applies.

## Calendar Dates & Timezones

FitnessMage keeps **date-only calendar keys** (`YYYY-MM-DD`, stored in `daily_log.date`) strictly separate from **point-in-time instants** (`TIMESTAMPTZ`, such as `logged_at`, `created_at`, and `expires_at`). All calendar-date calculations live in `src/lib/utils/calendar-date.ts`.

- **Explicit dates are authoritative:** When a client passes a `YYYY-MM-DD` date (`date`, `today`, `weekOf`, `sourceDate`, `targetDate`), API routes validate it as a civil calendar date and store/query that exact key without timezone conversion.
- **When a client omits a date (or `meal_type`):**
  - `POST /api/log` and `POST /api/log/water` resolve the date and default meal time in the client's timezone using the following precedence:
    1. Explicit `timezone` field in the JSON body (valid IANA timezone, e.g. `America/New_York`)
    2. `X-Timezone` request header (sent automatically by the mobile API client and web report fetches)
    3. **UTC fallback** (`UTC`) when neither an explicit date nor a valid IANA timezone is provided — never the server's host OS timezone.
  - `GET /api/log/report` and `GET /api/log/report/nutrients` resolve the reference "today" date using `today` query param → `tz` query param → `X-Timezone` header → `UTC` fallback.
- **Foregrounding after midnight:** Mobile `MobileProvider` advances `selectedDate` to the new local calendar date on foreground (`visibilitychange`, `focus`, `pageshow`) only when the user was following Today; manually selected past dates are preserved.
