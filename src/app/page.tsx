"use client";
// Minimal parent + admin UI. The brief says frontend polish isn't important;
// this exists so the video walkthrough can show the flow end to end.
import { useState } from "react";

const CLASSES = [
  { id: "c1000000-0000-0000-0000-000000000001", label: "Science (open, 0/4)" },
  { id: "c1000000-0000-0000-0000-000000000002", label: "Math (one seat, 3/4)" },
  { id: "c1000000-0000-0000-0000-000000000003", label: "Science (full, 4/4)" },
];
const STUDENTS = [
  { id: "a0000000-0000-0000-0000-000000000001", label: "Citra" },
  { id: "b0000000-0000-0000-0000-000000000002", label: "Fajar" },
  { id: "b0000000-0000-0000-0000-000000000003", label: "Gita" },
];

export default function Home() {
  const [studentId, setStudentId] = useState(STUDENTS[2].id);
  const [classId, setClassId] = useState(CLASSES[1].id);
  const [paymentOk, setPaymentOk] = useState(true);
  const [result, setResult] = useState<string>("");
  const [roster, setRoster] = useState<{ student_name: string }[]>([]);

  async function book() {
    setResult("booking…");
    const r = await fetch("/api/bookings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ studentId, classId, paymentOk }),
    });
    const j = await r.json();
    setResult(`status: ${j.status ?? j.error} (HTTP ${r.status})`);
    loadRoster();
  }

  async function loadRoster() {
    const r = await fetch(`/api/roster?classId=${classId}`);
    const j = await r.json();
    setRoster(j.roster ?? []);
  }

  return (
    <main style={{ fontFamily: "system-ui", maxWidth: 560, margin: "40px auto", padding: 16 }}>
      <h1>Ottodot — Trial Booking</h1>

      <section style={{ border: "1px solid #ddd", borderRadius: 8, padding: 16, marginTop: 16 }}>
        <h2 style={{ fontSize: 16 }}>Parent: book a trial</h2>
        <label>Child<br />
          <select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
            {STUDENTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <br /><br />
        <label>Class<br />
          <select value={classId} onChange={(e) => setClassId(e.target.value)}>
            {CLASSES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        <br /><br />
        <label>
          <input type="checkbox" checked={paymentOk} onChange={(e) => setPaymentOk(e.target.checked)} />
          {" "}payment succeeds (uncheck to simulate failure)
        </label>
        <br /><br />
        <button onClick={book}>Book &amp; pay</button>
        {result && <p><b>{result}</b></p>}
      </section>

      <section style={{ border: "1px solid #ddd", borderRadius: 8, padding: 16, marginTop: 16 }}>
        <h2 style={{ fontSize: 16 }}>Admin/teacher: roster</h2>
        <button onClick={loadRoster}>Refresh roster for selected class</button>
        <ul>
          {roster.map((r, i) => <li key={i}>{r.student_name}</li>)}
          {!roster.length && <li style={{ color: "#888" }}>(no confirmed students)</li>}
        </ul>
        <p style={{ color: "#888", fontSize: 13 }}>{roster.length}/4 confirmed</p>
      </section>
    </main>
  );
}
