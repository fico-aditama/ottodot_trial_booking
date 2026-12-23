// POST /api/bookings
// Body: { studentId, classId, paymentOk }
// Creates a pending booking, records the (mock) payment, and confirms/fails
// atomically via the DB. Returns the booking status.
import { NextRequest, NextResponse } from "next/server";
import { createBooking, payAndConfirm } from "@/lib/booking";

export async function POST(req: NextRequest) {
  try {
    const { studentId, classId, paymentOk = true, amountCents = 5000 } =
      await req.json();

    if (!studentId || !classId) {
      return NextResponse.json(
        { error: "studentId and classId are required" },
        { status: 400 }
      );
    }

    const bookingId = await createBooking(studentId, classId);
    const outcome = await payAndConfirm(bookingId, paymentOk, amountCents);

    const httpStatus =
      outcome === "confirmed" ? 201 :
      outcome === "duplicate" ? 409 :
      outcome === "class_full" ? 409 :
      outcome === "cancelled" ? 409 : 402; // payment_failed

    return NextResponse.json({ bookingId, status: outcome }, { status: httpStatus });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "unknown error" },
      { status: 500 }
    );
  }
}
