# Ottodot — Trial Booking (reliability slice)

The smallest working slice of a trial-class booking system that stays correct
under the hard edge cases: duplicates, overbooking, payment failure, and the
last-seat race. Frontend is intentionally minimal — correctness lives in the
data model and the database.

**Stack:** Next.js (App Router) API routes + Supabase (PostgreSQL).
**Time spent:** ~3.5 hours (capped at 4).

---

## Quick verify (no Supabase account needed)

The tests run the **real migration SQL** against an in-memory Postgres (PGlite),
so a reviewer can verify every invariant with no setup:

```bash
npm install
npm test          # or: bash scripts/verify.sh
```

All six checks pass, including an N-racer stress test (10 children racing for a
1-seat class — capacity is never exceeded).

## Run the full app on Supabase (optional)

```bash
# 1. create a Supabase project, apply the migrations (SQL editor or CLI):
#    supabase/migrations/0001_init.sql   (schema + invariants + RPC)
#    supabase/migrations/0002_seed.sql   (seed data + edge cases)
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
- **Edge-case tests** covering all four required scenarios, including a real
  concurrent last-seat race.

## Data model & statuses

Booking lifecycle:
`pending_payment → confirmed` (payment ok) ·
`pending_payment → payment_failed` (payment failed **or** lost the last-seat
race) · `confirmed → cancelled`.

Only `confirmed` bookings are on the roster.

## The last-seat race — approach, why, tradeoffs

**Approach.** Confirmation happens inside one Postgres function,
`confirm_booking()`, which takes a **row lock on the class**
(`SELECT ... FOR UPDATE`) before counting confirmed seats. Two callers racing
for the last seat are therefore **serialised**: the first confirms; the second
sees the class full and is written as `payment_failed` (`class_full`).

**Why this approach.** The invariant "at most one confirmed booking for the
last seat" is a *database* invariant. Enforcing it in application code invites
a check-then-act race between reading the count and inserting. Pushing it into a
locked transaction makes the race impossible rather than unlikely. A partial
unique index (`where status = 'confirmed'`) independently blocks a duplicate
confirmed seat for the same child + class, so two guarantees back each other up.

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

- Refund/void the mock payment when a confirm loses the last-seat race.
- Add RLS so parents only see their own children/bookings.
- A tiny UI for the parent flow and the roster.
- Property-based concurrency tests (N racers on a 1-seat class).

See [`AI_USAGE.md`](AI_USAGE.md) for how AI tools were used.
