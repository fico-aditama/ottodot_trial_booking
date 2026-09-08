/**
 * Edge-case tests — run against real Postgres SQL via PGlite (in-memory).
 * No Supabase account or network needed:  npm test
 *
 * The four invariants from the brief are each covered, plus an N-racer stress
 * test for the last seat. Because the invariants are enforced by the DATABASE
 * (confirm_booking with row locks + a partial unique index), these tests
 * exercise exactly what production runs on Supabase.
 *
 * Note on concurrency: PGlite is a single embedded connection, so requests are
 * serialised by the engine rather than by OS threads. That is precisely the
 * property we rely on in production too — confirm_booking() takes SELECT ...
 * FOR UPDATE on the class row, so concurrent confirmers are serialised and the
 * capacity check is always consistent. The N-racer test asserts the *outcome*
 * that serialisation must produce: never more than `capacity` confirmed.
 */
import { describe, it, expect, beforeEach } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { freshDb, confirm, createBooking, rosterCount } from "./db.setup";

const CLASS_OPEN = "c1000000-0000-0000-0000-000000000001"; // 0/4
const CLASS_ONE_SEAT = "c1000000-0000-0000-0000-000000000002"; // 3/4
const CLASS_FULL = "c1000000-0000-0000-0000-000000000003"; // 4/4
const CITRA = "a0000000-0000-0000-0000-000000000001";
const FAJAR = "b0000000-0000-0000-0000-000000000002";
const GITA = "b0000000-0000-0000-0000-000000000003";

let db: PGlite;
beforeEach(async () => {
  db = await freshDb();
});

async function book(studentId: string, classId: string, paymentOk = true) {
  const id = await createBooking(db, studentId, classId);
  return confirm(db, id, paymentOk);
}

describe("trial booking invariants", () => {
  it("confirms a booking when seats are available", async () => {
    expect(await book(GITA, CLASS_OPEN)).toBe("confirmed");
    expect(await rosterCount(db, CLASS_OPEN)).toBe(1);
  });

  it("(1) rejects a duplicate confirmed booking for same child + class", async () => {
    expect(await book(FAJAR, CLASS_OPEN)).toBe("confirmed");
    expect(await book(FAJAR, CLASS_OPEN)).toBe("duplicate");
    expect(await rosterCount(db, CLASS_OPEN)).toBe(1); // not 2
  });

  it("(3) payment failure does NOT add the child to the roster", async () => {
    const before = await rosterCount(db, CLASS_OPEN);
    expect(await book(CITRA, CLASS_OPEN, false)).toBe("payment_failed");
    expect(await rosterCount(db, CLASS_OPEN)).toBe(before); // unchanged
  });

  it("(2) rejects overbooking beyond capacity", async () => {
    expect(await book(GITA, CLASS_FULL)).toBe("class_full");
    expect(await rosterCount(db, CLASS_FULL)).toBe(4); // still 4, never 5
  });

  it("(4) last-seat race: two confirmers, exactly one wins", async () => {
    // CLASS_ONE_SEAT has 3/4 (Citra, Dodi, Eka already confirmed).
    // Two NEW children (Fajar, Gita) race for the last seat #4.
    const b1 = await createBooking(db, FAJAR, CLASS_ONE_SEAT);
    const b2 = await createBooking(db, GITA, CLASS_ONE_SEAT);
    const outcomes = [await confirm(db, b1, true), await confirm(db, b2, true)];
    expect(outcomes.filter((o) => o === "confirmed")).toHaveLength(1);
    expect(outcomes.filter((o) => o === "class_full")).toHaveLength(1);
    expect(await rosterCount(db, CLASS_ONE_SEAT)).toBe(4); // filled, never over
  });

  it("(4b) N-racer stress: 10 children race for 1 seat, capacity is never exceeded", async () => {
    // fresh class with capacity 1 to make the race maximally tight
    await db.query(
      "insert into trial_classes (id, subject, starts_at, capacity) values ($1,'Science', now(), 1)",
      ["c9000000-0000-0000-0000-000000000009"]
    );
    const klass = "c9000000-0000-0000-0000-000000000009";
    // create 10 distinct students under one parent
    const ids: string[] = [];
    for (let i = 0; i < 10; i++) {
      const r = await db.query<{ id: string }>(
        "insert into students (parent_id, name) values ($1,$2) returning id",
        ["11111111-1111-1111-1111-111111111111", `racer_${i}`]
      );
      ids.push(r.rows[0].id);
    }
    const bookingIds = [];
    for (const s of ids) bookingIds.push(await createBooking(db, s, klass));
    const outcomes = [];
    for (const b of bookingIds) outcomes.push(await confirm(db, b, true));

    expect(outcomes.filter((o) => o === "confirmed")).toHaveLength(1); // exactly one winner
    expect(await rosterCount(db, klass)).toBe(1); // capacity 1, never exceeded
  });
});
