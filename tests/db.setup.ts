/**
 * In-memory Postgres for tests (PGlite), so `npm test` runs the real SQL
 * (the confirm_booking function and the partial unique index) with no Supabase account or network. Reviewers just run `npm test`.
 *
 * The same migration files that ship to Supabase are loaded here.
 */
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Every migration file, in order. */
export function migrations(): string[] {
  const dir = resolve(__dirname, "../supabase/migrations");
  return readdirSync(dir).sort().map((f) => readFileSync(resolve(dir, f), "utf8"));
}

export async function freshDb(): Promise<PGlite> {
  const db = new PGlite(); // ephemeral, in-memory
  for (const sql of migrations()) await db.exec(sql);
  return db;
}

/** Call confirm_booking, the same function the app calls through Supabase RPC. */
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
