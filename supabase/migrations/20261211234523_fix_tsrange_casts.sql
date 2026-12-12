/*
# Fix tsrange comparisons: cast timestamptz to timestamp in range constructors

1. Plain-English explanation
Postgres has no `tsrange(timestamptz, timestamptz)` constructor, so every availability function failed the moment it was called. This migration re-creates all functions with explicit casts of the timezone-aware appointment/hold times to plain timestamps before building ranges. Logic is otherwise identical: qualifications, weekly schedules, leave, appointments, holds, travel time and buffers all still apply.

2. Functions replaced (same signatures, corrected casts)
- find_available_slots
- count_nurse_availability
- suggest_alternatives
- create_booking_with_hold
- admin_confirm_booking
- admin_reject_booking
- admin_reschedule_booking
- admin_assign_nurse
- admin_get_nurse_status

3. Security: unchanged (SECURITY DEFINER, execute granted to anon + authenticated only).
*/

CREATE OR REPLACE FUNCTION public.find_available_slots(
  p_service_id uuid,
  p_location text,
  p_date date,
  p_start time,
  p_end time
) RETURNS TABLE (
  nurse_id uuid,
  nurse_name text,
  slot_start timestamptz,
  slot_end timestamptz
) AS $$
DECLARE
  v_duration integer;
  v_buffer integer;
BEGIN
  SELECT duration_minutes, buffer_minutes INTO v_duration, v_buffer
  FROM services WHERE id = p_service_id AND active;

  RETURN QUERY
  WITH RECURSIVE candidates AS (
    SELECT (p_date + p_start) AS slot_start
    UNION ALL
    SELECT slot_start + interval '30 minutes'
    FROM candidates
    WHERE slot_start + interval '30 minutes' + make_interval(mins => v_duration) <= (p_date + p_end)
  ),
  qualified_nurses AS (
    SELECT n.id, n.full_name, n.default_travel_minutes
    FROM nurses n
    JOIN nurse_services ns ON ns.nurse_id = n.id
    WHERE n.active = true
      AND ns.service_id = p_service_id
      AND lower(n.location) = lower(p_location)
  )
  SELECT DISTINCT
    qn.id,
    qn.full_name,
    c.slot_start,
    (c.slot_start + make_interval(mins => v_duration))::timestamptz
  FROM candidates c
  JOIN qualified_nurses qn ON true
  WHERE
    EXISTS (
      SELECT 1 FROM nurse_schedules s
      WHERE s.nurse_id = qn.id
        AND s.weekday = EXTRACT(DOW FROM p_date)
        AND s.start_time <= c.slot_start::time
        AND s.end_time >= (c.slot_start + make_interval(mins => v_duration))::time
    )
    AND NOT EXISTS (
      SELECT 1 FROM nurse_time_off t
      WHERE t.nurse_id = qn.id
        AND p_date BETWEEN t.starts_on AND t.ends_on
    )
    AND NOT EXISTS (
      SELECT 1 FROM appointments a
      WHERE a.nurse_id = qn.id
        AND a.status IN ('confirmed','completed')
        AND tsrange(a.scheduled_start::timestamp - make_interval(mins => qn.default_travel_minutes),
                    a.scheduled_end::timestamp + make_interval(mins => v_buffer + qn.default_travel_minutes))
              && tsrange(c.slot_start - make_interval(mins => qn.default_travel_minutes),
                         c.slot_start + make_interval(mins => v_duration + v_buffer))
    )
    AND NOT EXISTS (
      SELECT 1 FROM slot_holds h
      WHERE h.nurse_id = qn.id
        AND h.expires_at > now()
        AND tsrange(h.starts_at::timestamp, h.ends_at::timestamp)
              && tsrange(c.slot_start, c.slot_start + make_interval(mins => v_duration))
    )
    AND NOT EXISTS (
      SELECT 1 FROM booking_requests br
      WHERE br.assigned_nurse_id = qn.id
        AND br.status = 'booked'
        AND tsrange(br.scheduled_start::timestamp - make_interval(mins => qn.default_travel_minutes),
                    br.scheduled_end::timestamp + make_interval(mins => v_buffer + qn.default_travel_minutes))
              && tsrange(c.slot_start - make_interval(mins => qn.default_travel_minutes),
                         c.slot_start + make_interval(mins => v_duration + v_buffer))
    )
  ORDER BY slot_start, nurse_name;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.count_nurse_availability(
  p_service_id uuid,
  p_location text,
  p_date date,
  p_start time,
  p_end time
) RETURNS TABLE (
  available_count bigint,
  busy_count bigint,
  off_duty_count bigint,
  total_count bigint
) AS $$
DECLARE
  v_total bigint; v_avail bigint; v_busy bigint; v_off bigint;
  v_win tsrange;
BEGIN
  SELECT tsrange(p_date + p_start, p_date + p_end) INTO v_win;

  SELECT count(*) INTO v_total
  FROM nurses n
  JOIN nurse_services ns ON ns.nurse_id = n.id
  WHERE n.active AND ns.service_id = p_service_id AND lower(n.location) = lower(p_location);

  SELECT
    count(*) FILTER (WHERE status = 'available'),
    count(*) FILTER (WHERE status = 'busy'),
    count(*) FILTER (WHERE status IN ('off_duty','unavailable'))
  INTO v_avail, v_busy, v_off
  FROM (
    SELECT CASE
      WHEN EXISTS (SELECT 1 FROM nurse_time_off t WHERE t.nurse_id = n.id AND p_date BETWEEN t.starts_on AND t.ends_on)
        THEN 'off_duty'
      WHEN NOT EXISTS (
        SELECT 1 FROM nurse_schedules s
        WHERE s.nurse_id = n.id AND s.weekday = EXTRACT(DOW FROM p_date)
          AND s.start_time <= p_start AND s.end_time >= p_end
      ) THEN 'off_duty'
      WHEN EXISTS (
        SELECT 1 FROM appointments a
        WHERE a.nurse_id = n.id AND a.status IN ('confirmed','completed')
          AND tsrange(a.scheduled_start::timestamp, a.scheduled_end::timestamp) && v_win
      ) OR EXISTS (
        SELECT 1 FROM slot_holds h
        WHERE h.nurse_id = n.id AND h.expires_at > now()
          AND tsrange(h.starts_at::timestamp, h.ends_at::timestamp) && v_win
      ) OR EXISTS (
        SELECT 1 FROM booking_requests br
        WHERE br.assigned_nurse_id = n.id AND br.status = 'booked'
          AND tsrange(br.scheduled_start::timestamp, br.scheduled_end::timestamp) && v_win
      ) THEN 'busy'
      ELSE 'available'
    END AS status
    FROM nurses n
    JOIN nurse_services ns ON ns.nurse_id = n.id
    WHERE n.active AND ns.service_id = p_service_id AND lower(n.location) = lower(p_location)
  ) statuses;

  RETURN QUERY SELECT v_avail, v_busy, v_off, v_total;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.suggest_alternatives(
  p_service_id uuid,
  p_location text,
  p_date date,
  p_start time,
  p_end time
) RETURNS TABLE (
  suggest_date date,
  suggest_start time,
  suggest_end time,
  nurse_count bigint
) AS $$
DECLARE
  v_duration integer;
BEGIN
  SELECT duration_minutes INTO v_duration FROM services WHERE id = p_service_id;

  RETURN QUERY
  WITH days AS (
    SELECT (p_date + gs.idx) AS d
    FROM generate_series(1, 7) AS gs(idx)
  )
  SELECT DISTINCT d, min_slot, (min_slot + make_interval(mins => v_duration))::time,
                   (SELECT count(*) FROM find_available_slots(p_service_id, p_location, d, min_slot, (min_slot + make_interval(mins => v_duration))::time))
  FROM days
  CROSS JOIN LATERAL (
    SELECT min(fs.slot_start::time) AS min_slot
    FROM find_available_slots(p_service_id, p_location, d, time '08:00', time '18:00') fs
  ) slots
  WHERE slots.min_slot IS NOT NULL
  ORDER BY d, min_slot
  LIMIT 5;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.create_booking_with_hold(
  p_service_id uuid,
  p_location text,
  p_date date,
  p_start time,
  p_end time,
  p_patient_name text,
  p_patient_phone text,
  p_notes text,
  p_nurse_id uuid,
  p_slot_start timestamptz
) RETURNS TABLE (
  status text,
  booking_request_id uuid,
  message text
) AS $$
DECLARE
  v_service services%ROWTYPE;
  v_slot_end timestamptz;
  v_request_id uuid;
  v_appt_id uuid;
  v_slot_ok boolean;
BEGIN
  SELECT * INTO v_service FROM services WHERE id = p_service_id AND active;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'error'::text, NULL::uuid, 'Unknown or inactive service'::text;
    RETURN;
  END IF;

  v_slot_end := p_slot_start + make_interval(mins => v_service.duration_minutes);

  PERFORM 1 FROM appointments a
  WHERE a.nurse_id = p_nurse_id AND a.status IN ('confirmed','completed')
    AND a.scheduled_start < v_slot_end + interval '2 hours'
    AND a.scheduled_end > p_slot_start - interval '2 hours'
  FOR UPDATE;

  SELECT EXISTS (
    SELECT 1
    FROM find_available_slots(p_service_id, p_location, p_date, p_start, p_end) fs
    WHERE fs.nurse_id = p_nurse_id AND fs.slot_start = p_slot_start
  ) INTO v_slot_ok;

  IF NOT v_slot_ok THEN
    RETURN QUERY SELECT 'conflict'::text, NULL::uuid,
      'This slot was just taken by another booking. Please choose an alternative.'::text;
    RETURN;
  END IF;

  INSERT INTO booking_requests (service_id, location, preferred_date, preferred_start, preferred_end,
                                patient_name, patient_phone, notes, status, assigned_nurse_id, scheduled_start, scheduled_end)
  VALUES (p_service_id, p_location, p_date, p_start, p_end, p_patient_name, p_patient_phone, p_notes,
          'booked', p_nurse_id, p_slot_start, v_slot_end)
  RETURNING id INTO v_request_id;

  INSERT INTO appointments (nurse_id, service_id, booking_request_id, scheduled_start, scheduled_end, location, status)
  VALUES (p_nurse_id, p_service_id, v_request_id, p_slot_start, v_slot_end, p_location, 'confirmed')
  RETURNING id INTO v_appt_id;

  INSERT INTO audit_log (actor, action, entity_type, entity_id, details)
  VALUES ('patient', 'booking_created', 'appointment', v_appt_id,
          jsonb_build_object('request_id', v_request_id, 'nurse_id', p_nurse_id, 'slot_start', p_slot_start));

  RETURN QUERY SELECT 'booked'::text, v_request_id, 'Booking confirmed'::text;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.admin_confirm_booking(p_request_id uuid, p_actor text DEFAULT 'admin')
RETURNS TABLE (status text, message text) AS $$
DECLARE
  v_req booking_requests%ROWTYPE;
  v_service services%ROWTYPE;
BEGIN
  SELECT * INTO v_req FROM booking_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN QUERY SELECT 'error'::text, 'Booking request not found'; RETURN; END IF;
  IF v_req.status <> 'pending' THEN
    RETURN QUERY SELECT 'error'::text, 'Only pending requests can be confirmed'; RETURN;
  END IF;
  IF v_req.assigned_nurse_id IS NULL OR v_req.scheduled_start IS NULL THEN
    RETURN QUERY SELECT 'error'::text, 'Assign a nurse and time before confirming'; RETURN;
  END IF;

  SELECT * INTO v_service FROM services WHERE id = v_req.service_id;

  IF EXISTS (
    SELECT 1 FROM appointments a
    WHERE a.nurse_id = v_req.assigned_nurse_id
      AND a.status IN ('confirmed','completed')
      AND a.booking_request_id IS DISTINCT FROM p_request_id
      AND tsrange(a.scheduled_start::timestamp - interval '60 minutes',
                  a.scheduled_end::timestamp + make_interval(mins => v_service.buffer_minutes + 60))
            && tsrange(v_req.scheduled_start::timestamp - interval '60 minutes',
                       v_req.scheduled_end::timestamp + make_interval(mins => v_service.buffer_minutes + 60))
  ) THEN
    RETURN QUERY SELECT 'conflict'::text, 'The assigned nurse is no longer available at this time. Reschedule or pick another nurse.'; RETURN;
  END IF;

  UPDATE booking_requests SET status = 'booked', updated_at = now() WHERE id = p_request_id;

  IF EXISTS (SELECT 1 FROM appointments WHERE booking_request_id = p_request_id) THEN
    UPDATE appointments SET nurse_id = v_req.assigned_nurse_id, scheduled_start = v_req.scheduled_start,
      scheduled_end = v_req.scheduled_end, status = 'confirmed', updated_at = now()
    WHERE booking_request_id = p_request_id;
  ELSE
    INSERT INTO appointments (nurse_id, service_id, booking_request_id, scheduled_start, scheduled_end, location, status)
    VALUES (v_req.assigned_nurse_id, v_req.service_id, p_request_id, v_req.scheduled_start, v_req.scheduled_end, v_req.location, 'confirmed');
  END IF;

  INSERT INTO audit_log (actor, action, entity_type, entity_id, details)
  VALUES (p_actor, 'booking_confirmed', 'booking_request', p_request_id,
          jsonb_build_object('nurse_id', v_req.assigned_nurse_id, 'scheduled_start', v_req.scheduled_start));

  RETURN QUERY SELECT 'ok'::text, 'Booking confirmed';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.admin_reject_booking(p_request_id uuid, p_reason text DEFAULT NULL, p_actor text DEFAULT 'admin')
RETURNS TABLE (status text, message text) AS $$
DECLARE
  v_req booking_requests%ROWTYPE;
BEGIN
  SELECT * INTO v_req FROM booking_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN QUERY SELECT 'error'::text, 'Booking request not found'; RETURN; END IF;

  UPDATE booking_requests SET status = 'rejected', notes = COALESCE(p_reason, v_req.notes), updated_at = now() WHERE id = p_request_id;
  UPDATE appointments SET status = 'cancelled', updated_at = now() WHERE booking_request_id = p_request_id AND status = 'confirmed';

  INSERT INTO audit_log (actor, action, entity_type, entity_id, details)
  VALUES (p_actor, 'booking_rejected', 'booking_request', p_request_id, jsonb_build_object('reason', p_reason));

  RETURN QUERY SELECT 'ok'::text, 'Booking rejected';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.admin_reschedule_booking(p_request_id uuid, p_nurse_id uuid, p_new_date date, p_new_start time, p_actor text DEFAULT 'admin')
RETURNS TABLE (status text, message text) AS $$
DECLARE
  v_req booking_requests%ROWTYPE;
  v_service services%ROWTYPE;
  v_new_start timestamptz;
  v_new_end timestamptz;
  v_nurse nurses%ROWTYPE;
BEGIN
  SELECT * INTO v_req FROM booking_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN QUERY SELECT 'error'::text, 'Booking request not found'; RETURN; END IF;

  SELECT * INTO v_service FROM services WHERE id = v_req.service_id;
  SELECT * INTO v_nurse FROM nurses WHERE id = p_nurse_id;
  v_new_start := p_new_date + p_new_start;
  v_new_end := v_new_start + make_interval(mins => v_service.duration_minutes);

  IF EXISTS (
    SELECT 1 FROM appointments a
    WHERE a.nurse_id = p_nurse_id AND a.status IN ('confirmed','completed')
      AND a.booking_request_id IS DISTINCT FROM p_request_id
      AND tsrange(a.scheduled_start::timestamp - make_interval(mins => v_nurse.default_travel_minutes),
                  a.scheduled_end::timestamp + make_interval(mins => v_service.buffer_minutes + v_nurse.default_travel_minutes))
            && tsrange(v_new_start::timestamp - make_interval(mins => v_nurse.default_travel_minutes),
                       v_new_end::timestamp + make_interval(mins => v_service.buffer_minutes + v_nurse.default_travel_minutes))
  ) THEN
    RETURN QUERY SELECT 'conflict'::text, 'Nurse is already booked at the new time (including travel and buffer).'; RETURN;
  END IF;

  UPDATE booking_requests
  SET assigned_nurse_id = p_nurse_id, scheduled_start = v_new_start, scheduled_end = v_new_end, updated_at = now()
  WHERE id = p_request_id;

  UPDATE appointments
  SET nurse_id = p_nurse_id, scheduled_start = v_new_start, scheduled_end = v_new_end, status = 'confirmed', updated_at = now()
  WHERE booking_request_id = p_request_id;

  INSERT INTO audit_log (actor, action, entity_type, entity_id, details)
  VALUES (p_actor, 'booking_rescheduled', 'booking_request', p_request_id,
          jsonb_build_object('nurse_id', p_nurse_id, 'new_start', v_new_start));

  RETURN QUERY SELECT 'ok'::text, 'Booking rescheduled';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.admin_assign_nurse(p_request_id uuid, p_nurse_id uuid, p_override boolean DEFAULT false, p_actor text DEFAULT 'admin')
RETURNS TABLE (status text, message text) AS $$
DECLARE
  v_req booking_requests%ROWTYPE;
  v_nurse nurses%ROWTYPE;
  v_valid boolean;
BEGIN
  SELECT * INTO v_req FROM booking_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN QUERY SELECT 'error'::text, 'Booking request not found'; RETURN; END IF;
  SELECT * INTO v_nurse FROM nurses WHERE id = p_nurse_id AND active;
  IF NOT FOUND THEN RETURN QUERY SELECT 'error'::text, 'Nurse not found or inactive'; RETURN; END IF;

  v_valid := EXISTS (SELECT 1 FROM nurse_services ns WHERE ns.nurse_id = p_nurse_id AND ns.service_id = v_req.service_id)
    AND lower(v_nurse.location) = lower(v_req.location);

  IF NOT v_valid AND NOT p_override THEN
    RETURN QUERY SELECT 'invalid'::text, 'Nurse is not eligible (qualification or location). Use override to assign anyway.'; RETURN;
  END IF;

  UPDATE booking_requests SET assigned_nurse_id = p_nurse_id, updated_at = now() WHERE id = p_request_id;

  INSERT INTO audit_log (actor, action, entity_type, entity_id, details)
  VALUES (p_actor,
          CASE WHEN p_override THEN 'nurse_assigned_override' ELSE 'nurse_assigned' END,
          'booking_request', p_request_id,
          jsonb_build_object('nurse_id', p_nurse_id, 'override', p_override, 'was_eligible', v_valid));

  RETURN QUERY SELECT 'ok'::text, 'Nurse assigned';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.admin_get_nurse_status(
  p_service_id uuid,
  p_location text,
  p_at timestamptz
) RETURNS TABLE (
  nurse_id uuid,
  nurse_name text,
  status text,
  next_free timestamptz
) AS $$
BEGIN
  RETURN QUERY
  SELECT n.id, n.full_name,
    CASE
      WHEN EXISTS (SELECT 1 FROM nurse_time_off t WHERE t.nurse_id = n.id AND p_at::date BETWEEN t.starts_on AND t.ends_on) THEN 'off_duty'
      WHEN NOT EXISTS (
        SELECT 1 FROM nurse_schedules s
        WHERE s.nurse_id = n.id AND s.weekday = EXTRACT(DOW FROM p_at)
          AND s.start_time <= p_at::time AND s.end_time >= p_at::time + make_interval(mins => svc.duration_minutes)
      ) THEN 'off_duty'
      WHEN EXISTS (
        SELECT 1 FROM appointments a
        WHERE a.nurse_id = n.id AND a.status IN ('confirmed','completed')
          AND tsrange(a.scheduled_start::timestamp - make_interval(mins => n.default_travel_minutes),
                      a.scheduled_end::timestamp + make_interval(mins => svc.buffer_minutes + n.default_travel_minutes))
                && tsrange(p_at::timestamp, p_at::timestamp + make_interval(mins => svc.duration_minutes + svc.buffer_minutes))
      ) OR EXISTS (
        SELECT 1 FROM slot_holds h
        WHERE h.nurse_id = n.id AND h.expires_at > now()
          AND tsrange(h.starts_at::timestamp, h.ends_at::timestamp) && tsrange(p_at::timestamp, p_at::timestamp + make_interval(mins => svc.duration_minutes))
      ) THEN 'busy'
      ELSE 'available'
    END::text,
    NULL::timestamptz
  FROM nurses n
  JOIN nurse_services ns ON ns.nurse_id = n.id
  CROSS JOIN (SELECT duration_minutes, buffer_minutes FROM services WHERE id = p_service_id) svc
  WHERE n.active AND ns.service_id = p_service_id AND lower(n.location) = lower(p_location)
  ORDER BY n.full_name;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;
