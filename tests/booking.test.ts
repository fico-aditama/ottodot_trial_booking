/**
 * Edge-case tests for the trial booking system.
 *
 * These run against a real Supabase database with the migrations applied.
 * Set NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY, then:
 *     npm test
 *
 * The four invariants from the brief are each covered:
 *   1. duplicate confirmed booking (same child + class) is rejected
 *   2. overbooking beyond capacity is rejected
 *   3. payment failure does NOT add the child to the roster
 *   4. the last-seat race yields at most ONE confirmed booking
 */
import { describe, it, expect, beforeAll } from "vitest";
import { createBooking, payAndConfirm, getRoster } from "../src/lib/booking";
import { serviceClient } from "../src/lib/supabase";

const CLASS_OPEN = "c1000000-0000-0000-0000-000000000001"; // 0/4
const CLASS_ONE_SEAT = "c1000000-0000-0000-0000-000000000002"; // 3/4
const CLASS_FULL = "c1000000-0000-0000-0000-000000000003"; // 4/4

const CITRA = "a0000000-0000-0000-0000-000000000001";
const DODI = "a0000000-0000-0000-0000-000000000002";
const EKA = "b0000000-0000-0000-0000-000000000001";
const FAJAR = "b0000000-0000-0000-0000-000000000002";
const GITA = "b0000000-0000-0000-0000-000000000003";

async function book(studentId: string, classId: string, paymentOk = true) {
  const id = await createBooking(studentId, classId);
  return payAndConfirm(id, paymentOk);
}

describe("trial booking invariants", () => {
  it("confirms a booking when seats are available", async () => {
    const outcome = await book(GITA, CLASS_OPEN);
    expect(outcome).toBe("confirmed");
  });

  it("(1) rejects a duplicate confirmed booking for same child + class", async () => {
    await book(FAJAR, CLASS_OPEN);           // first confirm
    const second = await book(FAJAR, CLASS_OPEN); // same child, same class
    expect(second).toBe("duplicate");
  });

  it("(3) payment failure does NOT add the child to the roster", async () => {
    const before = (await getRoster(CLASS_OPEN)).length;
    const outcome = await book(CITRA, CLASS_OPEN, /* paymentOk */ false);
    expect(outcome).toBe("payment_failed");
    const after = (await getRoster(CLASS_OPEN)).length;
    expect(after).toBe(before); // roster unchanged
  });

  it("(2) rejects overbooking beyond capacity", async () => {
    // CLASS_FULL already has 4 confirmed
    const outcome = await book(GITA, CLASS_FULL);
    expect(outcome).toBe("class_full");
    const roster = await getRoster(CLASS_FULL);
    expect(roster.length).toBe(4); // still 4, never 5
  });

  it("(4) last-seat race: two concurrent bookings, at most one confirmed", async () => {
    // CLASS_ONE_SEAT has 3/4 confirmed. Two different children race for seat #4.
    const [b1, b2] = await Promise.all([
      createBooking(DODI, CLASS_ONE_SEAT),
      createBooking(EKA, CLASS_ONE_SEAT),
    ]);
    // both pay at the "same time"
    const [o1, o2] = await Promise.all([
      payAndConfirm(b1, true),
      payAndConfirm(b2, true),
    ]);

    const confirmed = [o1, o2].filter((o) => o === "confirmed");
    const failed = [o1, o2].filter((o) => o === "class_full");
    expect(confirmed.length).toBe(1); // exactly one winner
    expect(failed.length).toBe(1);    // exactly one loser

    const roster = await getRoster(CLASS_ONE_SEAT);
    expect(roster.length).toBe(4);    // filled to capacity, never over
  });
});

beforeAll(async () => {
  // sanity: DB reachable
  const db = serviceClient();
  const { error } = await db.from("trial_classes").select("id").limit(1);
  if (error) throw new Error(`DB not reachable / migrations not applied: ${error.message}`);
});
