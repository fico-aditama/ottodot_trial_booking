# Ottodot Trial Booking (reliability slice)

[![CI](https://github.com/fico-aditama/ottodot_trial_booking/actions/workflows/ci.yml/badge.svg)](https://github.com/fico-aditama/ottodot_trial_booking/actions/workflows/ci.yml)

The smallest working slice of a trial-class booking system that stays correct
under the hard edge cases: duplicates, overbooking, payment failure, and the
last-seat race. The frontend is intentionally minimal. Correctness lives in the
data model and the database.

**Stack:** Next.js (App Router) API routes + Supabase (PostgreSQL).
**Time spent:** ~3.5 hours (capped at 4) for the original take-home. Later fixes
are listed under [Update, December 2026](#update-december-2026).

---

## Quick verify (no Supabase account needed)

The tests run the **real migration SQL** against an in-memory Postgres (PGlite),
so a reviewer can check the booking rules with no setup (Node 22.12 or newer):

```bash
npm install
npm test          # or: bash scripts/verify.sh
```

PGlite has a single connection, so it cannot run two transactions at the same
time. The real race test needs a Postgres server and is skipped without one:

```bash
docker run --rm -d --name trial-pg -e POSTGRES_PASSWORD=postgres -p 55432:5432 postgres:17
# wait a few seconds for Postgres to start
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:55432/postgres npm test
docker stop trial-pg
```

It opens 20 connections and sends 20 confirms together for one seat, 10 rounds.
Exactly one child must win each round. CI runs it on every push.

## Run the full app on Supabase (optional)

```bash
# 1. create a Supabase project, apply the migrations (SQL editor or CLI):
#    supabase/migrations/0001_init.sql   (schema + invariants + RPC)
#    supabase/migrations/0002_seed.sql   (seed data + edge cases)
#    supabase/migrations/0003_idempotent_confirm.sql   (repeated confirms are safe)
# 2. env
cp .env.example .env.local   # fill the three Supabase keys
# 3. run
npm run dev
#   UI at /            (parent booking + admin roster)
#   POST /api/bookings { studentId, classId, paymentOk }
#   GET  /api/roster?classId=...
```

---

## What I built

- A **data model** (`parents`, `students`, `trial_classes`, `bookings`,
  `payment_attempts`) kept deliberately small.
- The booking flow as a **thin app layer** over a database that enforces every
  invariant itself.
- **API routes**: `POST /api/bookings` (book + mock pay + confirm),
  `GET /api/roster` (admin/teacher view).
- **Edge-case tests** covering all four required scenarios, plus repeated
  confirms and a concurrent last-seat race on real Postgres.
- A **minimal page** with the parent booking form and the class roster.

## Data model & statuses

Booking lifecycle:
`pending_payment → confirmed` (payment ok) ·
`pending_payment → payment_failed` (payment failed **or** lost the last-seat
race) · `confirmed → cancelled`.

Only `confirmed` bookings are on the roster.

Only a `pending_payment` booking can be decided. Calling `confirm_booking()`
again returns the stored status and changes nothing, so a payment callback that
arrives twice is safe. Trying again after a failure creates a new booking.

## The last-seat race: approach, why, tradeoffs

**Approach.** Confirmation happens inside one Postgres function,
`confirm_booking()`, which takes a **row lock on the class**
(`SELECT ... FOR UPDATE`) before counting confirmed seats. Two callers racing
for the last seat are therefore **serialised**: the first confirms; the second
sees the class full and is written as `payment_failed` (`class_full`).

**Why this approach.** The invariant "at most one confirmed booking for the
last seat" is a *database* invariant. Enforcing it in application code invites
a check-then-act race between reading the count and inserting. Pushing it into a
locked transaction closes that gap. A partial
unique index (`where status = 'confirmed'`) independently blocks a duplicate
confirmed seat for the same child + class.

**Tradeoffs accepted.**
- Row-lock serialisation on a hot class trades a little concurrency for
  correctness — fine at trial-class scale (capacity 4).
- Confirmation logic lives in SQL, not TypeScript. It's less familiar to some
  reviewers but removes a whole class of races; I judged that worth it.
- A lost race records `payment_failed`. In production the mock payment would be
  a real capture that must be **refunded/voided** on `class_full`; noted in
  "next steps".

## Which check belongs where

| Concern | Enforced in |
|---|---|
| No overbooking | **DB** (locked count in `confirm_booking`) |
| Last-seat single winner | **DB** (row lock serialises confirmers) |
| No duplicate confirmed booking | **DB** (partial unique index) |
| Payment failure → not on roster | **DB** (status set to `payment_failed`) |
| Input validation (ids present) | API route |
| Showing status to the parent | UI/API response |

## What I deliberately cut

- Regular enrolment (brief says trial only).
- Auth/RLS policies (would add before production; service key used for the RPC).
- Real payment integration — mock succeeded/failed instead.
- Frontend polish — the brief prioritises backend correctness.

## What I'd monitor after release

- Rate of `class_full` losses vs successful confirms (payment-then-refund cost).
- Any confirmed count exceeding capacity (should be impossible — alert if seen).
- Duplicate-confirm rejections (signals a client retry bug).

## What I'd do next with more time

- Refund/void the payment when a confirm loses the last-seat race.
- Record each payment provider event id, so a repeated callback is also stored
  only once in `payment_attempts`.
- Add RLS so parents only see their own children/bookings.

## Update, December 2026

I came back to this repo after the take-home and fixed what I found:

- **Bug:** `confirm_booking()` did not check the booking's current status.
  Confirming the child in the last seat a second time returned `class_full` and
  removed that child from the roster. Fixed in `0003_idempotent_confirm.sql`,
  with tests that fail on the old function.
- An error while saving the payment attempt was ignored. It now stops the
  booking before the confirm step.
- The original last-seat tests ran one call after another, although this README
  called them concurrent. I corrected the text and added a test that is.
- Updated Next.js and Vitest to clear the `npm audit` alerts, and added CI.

See [`AI_USAGE.md`](AI_USAGE.md) for how AI tools were used.
