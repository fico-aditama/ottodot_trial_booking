-- Seed data covering the edge cases the brief asks us to demonstrate:
--   * a class with available seats
--   * a class with exactly 3 confirmed students (one seat left -> race target)
--   * a full class (4 confirmed)
--   * data to drive a duplicate attempt and a payment-failure case

-- parents & students
insert into parents (id, name, email) values
  ('11111111-1111-1111-1111-111111111111', 'Andi',  'andi@example.com'),
  ('22222222-2222-2222-2222-222222222222', 'Bunga', 'bunga@example.com');

insert into students (id, parent_id, name) values
  ('a0000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Citra'),
  ('a0000000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'Dodi'),
  ('b0000000-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'Eka'),
  ('b0000000-0000-0000-0000-000000000002', '22222222-2222-2222-2222-222222222222', 'Fajar'),
  ('b0000000-0000-0000-0000-000000000003', '22222222-2222-2222-2222-222222222222', 'Gita');

-- classes
insert into trial_classes (id, subject, starts_at, capacity) values
  ('c1000000-0000-0000-0000-000000000001', 'Science', now() + interval '2 days', 4), -- open (0/4)
  ('c1000000-0000-0000-0000-000000000002', 'Math',    now() + interval '3 days', 4), -- 3/4 (one seat)
  ('c1000000-0000-0000-0000-000000000003', 'Science', now() + interval '4 days', 4); -- full (4/4)

-- class 2: exactly 3 confirmed -> the last-seat race target
insert into bookings (student_id, trial_class_id, status) values
  ('a0000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', 'confirmed'),
  ('a0000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000002', 'confirmed'),
  ('b0000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000002', 'confirmed');

-- class 3: full (4 confirmed)
insert into bookings (student_id, trial_class_id, status) values
  ('a0000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000003', 'confirmed'),
  ('a0000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000003', 'confirmed'),
  ('b0000000-0000-0000-0000-000000000001', 'c1000000-0000-0000-0000-000000000003', 'confirmed'),
  ('b0000000-0000-0000-0000-000000000002', 'c1000000-0000-0000-0000-000000000003', 'confirmed');
