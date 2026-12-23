/**
 * Last-seat race on a real Postgres server, one connection per caller.
 *
 * PGlite has a single connection, so it cannot run two transactions at the same
 * time. This file can. It is skipped unless TEST_DATABASE_URL is set. It works
 * in its own schema and drops that schema at the end.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { migrations } from "./db.setup";

const url = process.env.TEST_DATABASE_URL;
const RACERS = 20;
const ROUNDS = 10;
const PARENT = "11111111-1111-1111-1111-111111111111";

describe.skipIf(!url)("concurrency on real Postgres", () => {
  const schema = `test_${Date.now()}`;
  let admin: Pool;
  let pool: Pool;

  beforeAll(async () => {
    admin = new Pool({ connectionString: url, max: 1 });
    await admin.query(`create schema ${schema}`);
    pool = new Pool({
      connectionString: url,
      max: RACERS,
      options: `-c search_path=${schema}`,
    });
    for (const sql of migrations()) await pool.query(sql);
  });

  afterAll(async () => {
    await pool?.end();
    await admin?.query(`drop schema if exists ${schema} cascade`);
    await admin?.end();
  });

  async function newClass(capacity: number) {
    const r = await pool.query(
      "insert into trial_classes (subject, starts_at, capacity) values ('Science', now(), $1) returning id",
      [capacity]
    );
    return r.rows[0].id as string;
  }

  async function newBooking(classId: string) {
    const r = await pool.query(
      `with s as (insert into students (parent_id, name) values ($1, 'racer') returning id)
       insert into bookings (student_id, trial_class_id) select id, $2 from s returning id`,
      [PARENT, classId]
    );
    return r.rows[0].id as string;
  }

  /** Open every connection first, then send all the confirms together. */
  async function confirmTogether(bookingIds: string[]) {
    const clients = await Promise.all(bookingIds.map(() => pool.connect()));
    try {
      return await Promise.all(
        clients.map(async (c, i) => {
          const r = await c.query("select confirm_booking($1, true) as outcome", [bookingIds[i]]);
          return r.rows[0].outcome as string;
        })
      );
    } finally {
      clients.forEach((c) => c.release());
    }
  }

  async function roster(classId: string) {
    const r = await pool.query("select * from class_roster($1)", [classId]);
    return r.rowCount;
  }

  it(`${RACERS} children, 1 seat: exactly one is confirmed, ${ROUNDS} rounds`, async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const classId = await newClass(1);
      const ids: string[] = [];
      for (let i = 0; i < RACERS; i++) ids.push(await newBooking(classId));

      const outcomes = await confirmTogether(ids);

      expect(outcomes.filter((o) => o === "confirmed")).toHaveLength(1);
      expect(outcomes.filter((o) => o === "class_full")).toHaveLength(RACERS - 1);
      expect(await roster(classId)).toBe(1);
    }
  });

  it("the same booking confirmed many times at once keeps its seat", async () => {
    const classId = await newClass(1);
    const id = await newBooking(classId);

    const outcomes = await confirmTogether(Array(RACERS).fill(id));

    expect(new Set(outcomes)).toEqual(new Set(["confirmed"]));
    expect(await roster(classId)).toBe(1);
  });
});
