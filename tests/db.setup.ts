/**
 * In-memory Postgres for tests (PGlite) — so `npm test` runs the REAL SQL
 * invariants (the confirm_booking function, the partial unique index, the row
 * locks) with no Supabase account or network. Reviewers just run `npm test`.
 *
 * The same migration SQL that ships to Supabase is loaded here, so what the
 * tests verify is exactly what production runs.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export async function freshDb(): Promise<PGlite> {
  const db = new PGlite(); // ephemeral, in-memory
  const dir = resolve(__dirname, "../supabase/migrations");
  db.exec(readFileSync(resolve(dir, "0001_init.sql"), "utf8"));
  db.exec(readFileSync(resolve(dir, "0002_seed.sql"), "utf8"));
  return db;
}

/** Call confirm_booking via the same code path the app uses. */
export async function confirm(db: PGlite, bookingId: string, paymentOk: boolean) {
  const r = await db.query<{ confirm_booking: string }>(
    "select confirm_booking($1, $2) as confirm_booking",
    [bookingId, paymentOk]
  );
  return r.rows[0].confirm_booking;
}

export async function createBooking(db: PGlite, studentId: string, classId: string) {
  const r = await db.query<{ id: string }>(
    "insert into bookings (student_id, trial_class_id, status) values ($1,$2,'pending_payment') returning id",
    [studentId, classId]
  );
  return r.rows[0].id;
}

export async function rosterCount(db: PGlite, classId: string) {
  const r = await db.query<{ n: number }>(
    "select count(*)::int as n from bookings where trial_class_id=$1 and status='confirmed'",
    [classId]
  );
  return r.rows[0].n;
}
