-- Make confirm_booking() safe to call twice for the same booking.
--
-- Bug in 0001: the function never looked at the booking's current status. If a
-- payment callback was delivered twice for the child holding the last seat, the
-- second call counted that child's own seat, saw the class as full, and moved
-- the confirmed booking to payment_failed. A late "payment failed" callback
-- removed a confirmed child the same way.
--
-- Fix: only a pending_payment booking can be decided. Any other status is
-- returned as it is, and nothing changes. A parent who wants to try again after
-- a failure gets a new booking row, which is what POST /api/bookings does.
create or replace function confirm_booking(p_booking_id uuid, p_payment_ok boolean)
returns text
language plpgsql
as $$
declare
  v_class_id uuid;
  v_status text;
  v_capacity int;
  v_confirmed int;
begin
  -- lock the booking row, so two calls for the same booking run one by one
  select trial_class_id, status into v_class_id, v_status
  from bookings where id = p_booking_id for update;

  if v_class_id is null then
    raise exception 'booking % not found', p_booking_id;
  end if;

  -- already decided: return the stored status, change nothing
  if v_status <> 'pending_payment' then
    return v_status;
  end if;

  if not p_payment_ok then
    update bookings set status = 'payment_failed', updated_at = now()
    where id = p_booking_id;
    return 'payment_failed';
  end if;

  -- lock the class row, so only one confirm per class counts seats at a time
  select capacity into v_capacity
  from trial_classes where id = v_class_id for update;

  select count(*) into v_confirmed
  from bookings
  where trial_class_id = v_class_id and status = 'confirmed';

  if v_confirmed >= v_capacity then
    update bookings set status = 'payment_failed', updated_at = now()
    where id = p_booking_id;
    return 'class_full';
  end if;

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
