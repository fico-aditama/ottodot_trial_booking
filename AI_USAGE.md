# AI Usage

## Which AI tools I used
- **Claude Code** (agentic CLI) for scaffolding the project, drafting the SQL
  schema and the TypeScript service/API layer, and writing the test cases.

## What I used AI for
- Turning my chosen design (DB-enforced invariants + row-locked confirmation)
  into boilerplate quickly: migrations, the Supabase client, API routes, and
  the vitest edge-case tests.
- Drafting the README structure so I could focus on the reasoning.

## One place AI helped me move faster
- The edge-case tests were scaffolded fast, so I spent my time on the
  *invariant design* instead of test plumbing.

## One place I disagreed with / corrected the AI
- The first cut put the "is the class full?" check in application code (read
  count, then insert). That is exactly the check-then-act race the task warns
  about. I rejected it and moved the decision into a single Postgres function
  with `SELECT ... FOR UPDATE` on the class row, so concurrent confirmers are
  serialised and the race cannot happen. I also added a partial unique index as
  an independent guard against duplicate confirmed bookings.

## What I'd change about my AI workflow next time
- Have the AI generate a concurrency stress test (N racers on a 1-seat class)
  earlier, so the locking design is validated under load from the start rather
  than reasoned about first and tested after.

## How I verified the final implementation
- The four invariants are covered by `tests/booking.test.ts`, run against the
  real migration SQL in PGlite, an in-memory Postgres (`npm test`).
- The last-seat test confirms two bookings on a class with one free seat and
  asserts **exactly one** `confirmed` and one `class_full`, and that the roster
  never exceeds capacity. These calls run one after another.
- The payment-failure test asserts the roster count is unchanged after a failed
  payment.

## Update, December 2026
- I asked Claude Code to review this repo again. It found that confirming the
  same booking twice could remove a confirmed child, and that this file and the
  README described the last-seat test as concurrent when it was not.
- It wrote the fix, the new tests and the corrected text. The race test runs on
  real Postgres with 20 connections. With the row lock removed that test fails,
  and with the old function the repeated-confirm tests fail.
