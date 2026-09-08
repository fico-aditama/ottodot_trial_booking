-- Ottodot trial booking — schema + invariants enforced in the database.
--
-- Design principle: the hard guarantees (no overbooking, no duplicates, one
-- winner for the last seat) are enforced by the DATABASE, not by application
-- code that can race. The app layer is a thin caller; correctness lives here.
--
-- gen_random_uuid() is built into PostgreSQL 13+ (and Supabase), so no
-- extension is required.

-- ---------------------------------------------------------------------------
-- Core entities (kept deliberately small, per the brief)
-- ---------------------------------------------------------------------------
create table parents (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique,
  created_at timestamptz not null default now()
);

create table students (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references parents(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table trial_classes (
  id uuid primary key default gen_random_uuid(),
  subject text not null,               -- 'Science' | 'Math'
  starts_at timestamptz not null,
  capacity int not null default 4 check (capacity > 0),
  created_at timestamptz not null default now()
);

-- Booking status lifecycle:
--   pending_payment -> confirmed        (payment succeeded)
--   pending_payment -> payment_failed   (payment failed; NOT on the roster)
--   confirmed       -> cancelled        (freed seat)
create table bookings (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  trial_class_id uuid not null references trial_classes(id) on delete cascade,
  status text not null default 'pending_payment'
    check (status in ('pending_payment','confirmed','payment_failed','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table payment_attempts (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings(id) on delete cascade,
  result text not null check (result in ('succeeded','failed')),
  amount_cents int not null default 0,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- INVARIANT 1: no duplicate CONFIRMED booking for the same child + class.
-- A partial unique index lets a child retry after a failure, but never hold
-- two confirmed seats in the same class.
-- ---------------------------------------------------------------------------
create unique index uniq_confirmed_student_class
  on bookings (student_id, trial_class_id)
  where status = 'confirmed';

create index idx_bookings_class_status on bookings (trial_class_id, status);

-- ---------------------------------------------------------------------------
-- INVARIANT 2 & 4: no overbooking + exactly one winner for the last seat.
-- confirm_booking() runs in one transaction and takes a ROW LOCK on the class
-- (SELECT ... FOR UPDATE), so two concurrent callers for the last seat are
-- serialised: the first confirms, the second sees the class full and fails.
-- This is where the "last-seat race" is actually resolved.
-- ---------------------------------------------------------------------------
create or replace function confirm_booking(p_booking_id uuid, p_payment_ok boolean)
returns text
language plpgsql
as $$
declare
  v_class_id uuid;
  v_capacity int;
  v_confirmed int;
begin
  -- lock the booking row we're deciding on
  select trial_class_id into v_class_id
  from bookings where id = p_booking_id for update;

  if v_class_id is null then
    raise exception 'booking % not found', p_booking_id;
  end if;

  -- payment failed -> record failure, do NOT add to roster
  if not p_payment_ok then
    update bookings set status = 'payment_failed', updated_at = now()
    where id = p_booking_id;
    return 'payment_failed';
  end if;

  -- SERIALIZE on the class row: only one confirm proceeds at a time
  select capacity into v_capacity
  from trial_classes where id = v_class_id for update;

  select count(*) into v_confirmed
  from bookings
  where trial_class_id = v_class_id and status = 'confirmed';

  if v_confirmed >= v_capacity then
    -- class is full: the loser of the last-seat race lands here
    update bookings set status = 'payment_failed', updated_at = now()
    where id = p_booking_id;
    return 'class_full';
  end if;

  -- seat available: confirm. The partial unique index also blocks a
  -- duplicate confirmed booking for the same child+class.
  update bookings set status = 'confirmed', updated_at = now()
  where id = p_booking_id;
  return 'confirmed';
exception
  when unique_violation then
    -- child already has a confirmed seat in this class
    update bookings set status = 'cancelled', updated_at = now()
    where id = p_booking_id;
    return 'duplicate';
end;
$$;

-- roster = confirmed students in a class
create or replace function class_roster(p_class_id uuid)
returns table(student_id uuid, student_name text, booking_id uuid)
language sql as $$
  select s.id, s.name, b.id
  from bookings b
  join students s on s.id = b.student_id
  where b.trial_class_id = p_class_id and b.status = 'confirmed'
  order by b.updated_at;
$$;
