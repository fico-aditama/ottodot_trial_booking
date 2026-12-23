"use client";
// Minimal parent form and class roster, using the ids from 0002_seed.sql.
import { useCallback, useEffect, useState } from "react";

const CAPACITY = 4; // every seeded class has 4 seats

const CLASSES = [
  { id: "c1000000-0000-0000-0000-000000000001", label: "Science, in 2 days" },
  { id: "c1000000-0000-0000-0000-000000000002", label: "Math, in 3 days" },
  { id: "c1000000-0000-0000-0000-000000000003", label: "Science, in 4 days" },
];
const STUDENTS = [
  { id: "a0000000-0000-0000-0000-000000000001", label: "Citra" },
  { id: "b0000000-0000-0000-0000-000000000002", label: "Fajar" },
  { id: "b0000000-0000-0000-0000-000000000003", label: "Gita" },
];

const MESSAGES: Record<string, string> = {
  confirmed: "Booking confirmed.",
  class_full: "This class is full. The booking was not confirmed.",
  duplicate: "This child already has a seat in this class.",
  payment_failed: "Payment failed. The child was not added to the class.",
};

type Seat = { booking_id: string; student_name: string };

export default function Home() {
  const [studentId, setStudentId] = useState(STUDENTS[1].id);
  const [classId, setClassId] = useState(CLASSES[1].id);
  const [paymentOk, setPaymentOk] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState({ status: "", text: "" });
  const [roster, setRoster] = useState<Seat[]>([]);
  const [rosterError, setRosterError] = useState("");

  const loadRoster = useCallback(async (signal?: AbortSignal) => {
    try {
      const r = await fetch(`/api/roster?classId=${classId}`, { signal });
      const j = await r.json();
      setRoster(j.roster ?? []);
      setRosterError(r.ok ? "" : "Could not load the roster.");
    } catch {
      if (!signal?.aborted) setRosterError("Could not load the roster.");
    }
  }, [classId]);

  useEffect(() => {
    const controller = new AbortController();
    loadRoster(controller.signal);
    return () => controller.abort();
  }, [loadRoster]);

  async function book() {
    setBusy(true);
    setResult({ status: "", text: "" });
    try {
      const r = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId, classId, paymentOk }),
      });
      const j = await r.json();
      setResult({ status: j.status ?? "error", text: MESSAGES[j.status] ?? "Booking failed. Please try again." });
      await loadRoster();
    } catch {
      setResult({ status: "error", text: "Booking failed. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>Ottodot trial booking</h1>
      <div className="columns">
        <section>
          <h2>Book a trial class</h2>
          <label className="field">
            Child
            <select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
              {STUDENTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </label>
          <label className="field">
            Class
            <select
              value={classId}
              disabled={busy}
              onChange={(e) => {
                setClassId(e.target.value);
                setResult({ status: "", text: "" });
              }}
            >
              {CLASSES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={paymentOk} onChange={(e) => setPaymentOk(e.target.checked)} />
            Mock payment succeeds
          </label>
          <button onClick={book} disabled={busy}>{busy ? "Booking..." : "Book and pay"}</button>
          <div role="status">
            {result.text && <p className={`result ${result.status}`}>{result.text}</p>}
          </div>
        </section>

        <section>
          <h2>Class roster</h2>
          {rosterError ? <p className="result">{rosterError}</p> : (
            <>
              <p className="count">{roster.length} of {CAPACITY} seats taken</p>
              <ul className="roster">
                {roster.map((s) => <li key={s.booking_id}>{s.student_name}</li>)}
                {!roster.length && <li className="empty">No confirmed children yet</li>}
              </ul>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
