// Booking service layer. Thin on purpose: the correctness guarantees live in
// the database (confirm_booking RPC + partial unique index + row locks).
// This layer records the payment attempt, then asks the DB to decide.

import { serviceClient } from "./supabase";

export type BookingOutcome =
  | "confirmed"       // seat granted
  | "payment_failed"  // payment failed OR lost the last-seat race
  | "class_full"      // no seats (also returned as payment_failed booking)
  | "duplicate";      // child already confirmed in this class

/** Step 1: create a pending booking (before payment). */
export async function createBooking(studentId: string, classId: string) {
  const db = serviceClient();
  const { data, error } = await db
    .from("bookings")
    .insert({ student_id: studentId, trial_class_id: classId, status: "pending_payment" })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

/**
 * Step 2: record a payment attempt, then confirm (or fail) atomically.
 * The confirm_booking() RPC takes a row lock on the class, so two callers
 * racing for the last seat are serialised — at most one is confirmed.
 */
export async function payAndConfirm(
  bookingId: string,
  paymentOk: boolean,
  amountCents = 0
): Promise<BookingOutcome> {
  const db = serviceClient();

  await db.from("payment_attempts").insert({
    booking_id: bookingId,
    result: paymentOk ? "succeeded" : "failed",
    amount_cents: amountCents,
  });

  const { data, error } = await db.rpc("confirm_booking", {
    p_booking_id: bookingId,
    p_payment_ok: paymentOk,
  });
  if (error) throw error;
  return data as BookingOutcome;
}

export async function getRoster(classId: string) {
  const db = serviceClient();
  const { data, error } = await db.rpc("class_roster", { p_class_id: classId });
  if (error) throw error;
  return data as { student_id: string; student_name: string; booking_id: string }[];
}
