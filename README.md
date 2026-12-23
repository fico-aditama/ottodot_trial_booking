# Ottodot Trial Booking

[![CI](https://github.com/fico-aditama/ottodot_trial_booking/actions/workflows/ci.yml/badge.svg)](https://github.com/fico-aditama/ottodot_trial_booking/actions/workflows/ci.yml)

A small booking app for trial classes with a fixed number of seats. It started
as a take-home exercise. The focus is on keeping the class roster correct when
several parents want the last seat, a payment fails, or the same request arrives
twice.

Built with Next.js, TypeScript and Supabase (PostgreSQL).

| Fajar takes the last seat | Gita tries the same class |
|---|---|
| ![Booking confirmed, 4 of 4 seats taken](docs/last-seat-confirmed.png) | ![Class is full, the roster is unchanged](docs/class-full.png) |

## Booking rules

| Rule | How it is enforced |
|---|---|
| A class never has more confirmed children than seats | `confirm_booking()` locks the class row, then counts the seats |
| Only one child gets the last seat | The same lock makes confirms for one class wait for each other |
| A child cannot hold two seats in one class | Partial unique index on confirmed bookings |
| A failed payment never adds a child to the roster | The booking is stored as `payment_failed` |
| Confirming the same booking twice changes nothing | Only a `pending_payment` booking can be decided |

All of these live in PostgreSQL, in [`supabase/migrations`](supabase/migrations).
The API routes only check the input and call the database.

## Run the tests

You need Node.js 22.12 or newer. No Supabase account is needed.

```bash
npm install
npm test
```

The tests load the real migration files into PGlite, an in-memory Postgres.
PGlite has one connection, so the concurrent test needs a Postgres server and is
skipped without one. To run it too:

```bash
docker run --rm -d --name trial-pg -e POSTGRES_PASSWORD=postgres -p 55432:5432 postgres:17
# wait a few seconds for Postgres to start
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:55432/postgres npm test
docker stop trial-pg
```

It opens 20 connections and sends 20 confirms together for one seat, 10 times.
Exactly one child must win each time. CI runs all the tests on every push.

## Run the app

1. Create a Supabase project and run the three files in `supabase/migrations`,
   in order, in the SQL editor. `0002_seed.sql` adds the sample classes.
2. Copy the environment file and fill in your Supabase keys:
   ```bash
   cp .env.example .env.local
   ```
3. Start the app and open http://localhost:3000:
   ```bash
   npm run dev
   ```

### API

| Request | Result |
|---|---|
| `POST /api/bookings` with `{ studentId, classId, paymentOk }` | `201` confirmed, `402` payment failed, `409` class full or duplicate |
| `GET /api/roster?classId=...` | Confirmed children in the class |

## How the last seat is decided

`confirm_booking()` runs in one transaction. It locks the class row with
`SELECT ... FOR UPDATE`, counts the confirmed seats, and then confirms or refuses
the booking. If two parents pay at the same moment, the second call waits for the
first one to finish and then sees that the class is full.

Checking this in the API code would leave a gap between reading the count and
saving the booking, where two requests could both see a free seat.

**Trade-offs**

- Confirms for the same class run one at a time. That is fine for a class of
  four, but would need another look for very large events.
- The booking logic is in SQL, which is less familiar to some reviewers than
  TypeScript.
- Payment happens before the seat is confirmed, so a parent who loses the last
  seat would need a refund.

## Booking statuses

```mermaid
stateDiagram-v2
    [*] --> pending_payment
    pending_payment --> confirmed: payment ok, seat free
    pending_payment --> payment_failed: payment failed or class full
    pending_payment --> cancelled: child already has a seat
```

Only `confirmed` bookings are on the roster. Trying again after a failure creates
a new booking.

## Not included

- **Real payments.** The payment result is a checkbox, and there are no refunds.
- **Sign-in and row-level security.** Both are needed before real use. The API
  currently uses the Supabase service key and accepts any request.
- **Regular enrolment.** The exercise covered trial classes only.

In production I would watch how often parents lose the last seat after paying,
how often duplicates are rejected, and alert if a class ever goes over capacity.

## Project history

The original take-home took about 3.5 hours, with a limit of 4. In December 2026
I came back to it and made these changes:

- Fixed a bug where confirming the child in the last seat a second time removed
  that child from the roster ([`0003_idempotent_confirm.sql`](supabase/migrations/0003_idempotent_confirm.sql)).
- Stopped the booking when saving the payment attempt fails. The error was
  ignored before.
- Added a test that is really concurrent. The first version of this README called
  the last-seat test concurrent, but its calls ran one after another.
- Updated the dependencies, added CI, and tidied the page and this README.

See [`AI_USAGE.md`](AI_USAGE.md) for how AI tools were used.
