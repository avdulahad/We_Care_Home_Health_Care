/*
# Doctor-only admin portal (RBAC) + nurse on-duty/off-duty toggle

1. Plain-English explanation
Introduces user roles and locks the admin portal to doctors:
- `user_roles`: stores each signed-in user's role ('doctor' or 'patient'). Users can read their own role; nobody can write it directly.
- New signed-up accounts are 'patient' by default. Becoming a doctor requires an access code entered in the app (`claim_role_with_code`), verified server-side against a private settings table.
- All admin actions (confirm/reject/reschedule bookings, assign nurses, view the nurse status board, manage nurses, medications, diet plans) now require the doctor role — enforced inside the functions and by table policies, not just hidden in the UI.
- Doctors can change the access code with `set_admin_access_code`.

Nurse duty status:
- New `nurses.on_duty` column (true by default). Doctors toggle each nurse between on duty and off duty from the admin portal; every change is audit-logged.
- Off-duty nurses are excluded from patient slot search and counts, but still appear on the admin status board labelled 'off duty'.

2. New Tables
- `user_roles`: user_id (PK, FK to auth.users), role ('doctor'|'patient'), created_at.
- `app_settings`: key (PK), value (text). Private — no client policies at all.

3. Modified tables
- `nurses`: new `on_duty` boolean NOT NULL DEFAULT true.

4. New / replaced functions
- public.is_doctor() — helper, SECURITY DEFINER.
- public.get_my_role() — returns caller's role ('patient' fallback).
- public.claim_role_with_code(p_code text) — grants the doctor role when the code matches.
- public.set_admin_access_code(p_code text) — doctor-only; updates the access code.
- public.admin_set_nurse_duty(p_nurse_id, p_on_duty) — doctor-only duty toggle, audit-logged.
- Availability: find_available_slots excludes off-duty nurses; count_nurse_availability labels them 'off_duty'; admin_get_nurse_status labels them 'off_duty'.
- Guarded admin functions: admin_confirm_booking, admin_reject_booking, admin_reschedule_booking, admin_assign_nurse, admin_get_nurse_status now return an error for non-doctors.

5. Security (RLS)
- user_roles: SELECT own row only; no client writes.
- app_settings: no policies (fully locked; only SECURITY DEFINER functions touch it).
- Nurse tables (nurses, nurse_services, nurse_schedules, nurse_time_off): writes now restricted to doctors; SELECT stays open (booking needs nurse names/schedules via SECURITY DEFINER functions and direct reads for the UI).
- medications, diet_plan_items: INSERT/DELETE restricted to doctors; SELECT stays open (patients read their own plans).
- appointments: UPDATE restricted to doctors; INSERT stays open for the booking RPC (SECURITY DEFINER) flow.
- booking_requests: UPDATE restricted to doctors.
- slot_holds: unchanged.
- Executed is revoked from PUBLIC on all new functions; granted only to the roles that need them (claim/get to authenticated; set-code/duty/admin fns to authenticated as well — the role check happens inside).
*/

-- ===== new tables =====
CREATE TABLE IF NOT EXISTS user_roles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('doctor','patient')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_settings (
  key text PRIMARY KEY,
  value text NOT NULL
);

INSERT INTO app_settings (key, value)
VALUES ('admin_access_code', 'CARESYNC-DOCTOR')
ON CONFLICT (key) DO NOTHING;

ALTER TABLE nurses ADD COLUMN IF NOT EXISTS on_duty boolean NOT NULL DEFAULT true;

-- ===== RLS =====
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_roles_read_own" ON user_roles;
CREATE POLICY "user_roles_read_own" ON user_roles FOR SELECT
TO authenticated USING (auth.uid() = user_id);

-- app_settings: intentionally no policies -> fully locked to clients

-- helper functions
CREATE OR REPLACE FUNCTION public.is_doctor() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM user_roles WHERE user_id = auth.uid() AND role = 'doctor');
$$;

CREATE OR REPLACE FUNCTION public.get_my_role() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT role FROM user_roles WHERE user_id = auth.uid()), 'patient');
$$;

CREATE OR REPLACE FUNCTION public.claim_role_with_code(p_code text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_stored text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN 'error: sign in first';
  END IF;

  SELECT value INTO v_stored FROM app_settings WHERE key = 'admin_access_code';
  IF v_stored IS NULL OR p_code <> v_stored THEN
    INSERT INTO audit_log (actor, action, entity_type, entity_id, details)
    VALUES (COALESCE(auth.uid()::text, 'unknown'), 'doctor_claim_failed', 'user_roles', auth.uid(), NULL);
    RETURN 'error: invalid access code';
  END IF;

  INSERT INTO user_roles (user_id, role) VALUES (auth.uid(), 'doctor')
  ON CONFLICT (user_id) DO UPDATE SET role = 'doctor';

  INSERT INTO audit_log (actor, action, entity_type, entity_id, details)
  VALUES (auth.uid()::text, 'doctor_role_granted', 'user_roles', auth.uid(), NULL);

  RETURN 'doctor';
END;
$$;

CREATE OR REPLACE FUNCTION public.set_admin_access_code(p_code text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_doctor() THEN
    RETURN 'error: doctors only';
  END IF;
  IF p_code IS NULL OR length(trim(p_code)) < 6 THEN
    RETURN 'error: code must be at least 6 characters';
  END IF;
  UPDATE app_settings SET value = trim(p_code) WHERE key = 'admin_access_code';
  RETURN 'ok';
END;
$$;

-- ===== tighten nurse-table writes to doctors =====
DROP POLICY IF EXISTS "nurses_public_insert" ON nurses;
CREATE POLICY "nurses_doctor_insert" ON nurses FOR INSERT
TO authenticated WITH CHECK (public.is_doctor());

DROP POLICY IF EXISTS "nurses_public_update" ON nurses;
CREATE POLICY "nurses_doctor_update" ON nurses FOR UPDATE
TO authenticated USING (public.is_doctor()) WITH CHECK (public.is_doctor());

DROP POLICY IF EXISTS "nurse_services_public_insert" ON nurse_services;
CREATE POLICY "nurse_services_doctor_insert" ON nurse_services FOR INSERT
TO authenticated WITH CHECK (public.is_doctor());

DROP POLICY IF EXISTS "nurse_services_public_delete" ON nurse_services;
CREATE POLICY "nurse_services_doctor_delete" ON nurse_services FOR DELETE
TO authenticated USING (public.is_doctor());

DROP POLICY IF EXISTS "nurse_schedules_public_insert" ON nurse_schedules;
CREATE POLICY "nurse_schedules_doctor_insert" ON nurse_schedules FOR INSERT
TO authenticated WITH CHECK (public.is_doctor());

DROP POLICY IF EXISTS "nurse_schedules_public_delete" ON nurse_schedules;
CREATE POLICY "nurse_schedules_doctor_delete" ON nurse_schedules FOR DELETE
TO authenticated USING (public.is_doctor());

DROP POLICY IF EXISTS "nurse_time_off_public_insert" ON nurse_time_off;
CREATE POLICY "nurse_time_off_doctor_insert" ON nurse_time_off FOR INSERT
TO authenticated WITH CHECK (public.is_doctor());

DROP POLICY IF EXISTS "nurse_time_off_public_delete" ON nurse_time_off;
CREATE POLICY "nurse_time_off_doctor_delete" ON nurse_time_off FOR DELETE
TO authenticated USING (public.is_doctor());

-- medications / diet plans: only doctors may add or remove
DROP POLICY IF EXISTS "medications_public_insert" ON medications;
CREATE POLICY "medications_doctor_insert" ON medications FOR INSERT
TO authenticated WITH CHECK (public.is_doctor());

DROP POLICY IF EXISTS "medications_public_delete" ON medications;
CREATE POLICY "medications_doctor_delete" ON medications FOR DELETE
TO authenticated USING (public.is_doctor());

DROP POLICY IF EXISTS "diet_plan_public_insert" ON diet_plan_items;
CREATE POLICY "diet_plan_doctor_insert" ON diet_plan_items FOR INSERT
TO authenticated WITH CHECK (public.is_doctor());

DROP POLICY IF EXISTS "diet_plan_public_delete" ON diet_plan_items;
CREATE POLICY "diet_plan_doctor_delete" ON diet_plan_items FOR DELETE
TO authenticated USING (public.is_doctor());

-- appointments: doctors may cancel/update directly; inserts flow through the booking RPC
DROP POLICY IF EXISTS "appointments_public_update" ON appointments;
CREATE POLICY "appointments_doctor_update" ON appointments FOR UPDATE
TO authenticated USING (public.is_doctor()) WITH CHECK (public.is_doctor());

-- booking_requests: doctors may update directly (status changes happen via RPCs otherwise)
DROP POLICY IF EXISTS "booking_requests_public_update" ON booking_requests;
CREATE POLICY "booking_requests_doctor_update" ON booking_requests FOR UPDATE
TO authenticated USING (public.is_doctor()) WITH CHECK (public.is_doctor());

-- ===== duty toggle =====
CREATE OR REPLACE FUNCTION public.admin_set_nurse_duty(p_nurse_id uuid, p_on_duty boolean)
RETURNS TABLE (status text, message text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_doctor() THEN
    RETURN QUERY SELECT 'error'::text, 'Doctors only'; RETURN;
  END IF;
  UPDATE nurses SET on_duty = p_on_duty WHERE id = p_nurse_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'error'::text, 'Nurse not found'; RETURN;
  END IF;
  INSERT INTO audit_log (actor, action, entity_type, entity_id, details)
  VALUES (auth.uid()::text,
          CASE WHEN p_on_duty THEN 'nurse_set_on_duty' ELSE 'nurse_set_off_duty' END,
          'nurse', p_nurse_id, NULL);
  RETURN QUERY SELECT 'ok'::text, CASE WHEN p_on_duty THEN 'Nurse is on duty' ELSE 'Nurse is off duty' END;
END;
$$;

-- ===== availability: exclude off-duty nurses from booking =====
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
  SELECT n_id, n_name, cand::timestamptz, (cand + make_interval(mins => v_duration))::timestamptz
  FROM (
    WITH RECURSIVE candidates AS (
      SELECT (p_date + p_start) AS cand_start
      UNION ALL
      SELECT cand_start + interval '30 minutes'
      FROM candidates
      WHERE cand_start + interval '30 minutes' + make_interval(mins => v_duration) <= (p_date + p_end)
    ),
    qualified_nurses AS (
      SELECT n.id, n.full_name, n.default_travel_minutes
      FROM nurses n
      JOIN nurse_services ns ON ns.nurse_id = n.id
      WHERE n.active = true AND n.on_duty = true
        AND ns.service_id = p_service_id
    )
    SELECT
      qn.id AS n_id,
      qn.full_name AS n_name,
      c.cand_start AS cand
    FROM candidates c
    JOIN qualified_nurses qn ON true
    WHERE
      EXISTS (
        SELECT 1 FROM nurse_schedules s
        WHERE s.nurse_id = qn.id
          AND s.weekday = EXTRACT(DOW FROM p_date)
          AND s.start_time <= c.cand_start::time
          AND s.end_time >= (c.cand_start + make_interval(mins => v_duration))::time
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
                && tsrange(c.cand_start - make_interval(mins => qn.default_travel_minutes),
                           c.cand_start + make_interval(mins => v_duration + v_buffer))
      )
      AND NOT EXISTS (
        SELECT 1 FROM slot_holds h
        WHERE h.nurse_id = qn.id
          AND h.expires_at > now()
          AND tsrange(h.starts_at::timestamp, h.ends_at::timestamp)
                && tsrange(c.cand_start, c.cand_start + make_interval(mins => v_duration))
      )
      AND NOT EXISTS (
        SELECT 1 FROM booking_requests br
        WHERE br.assigned_nurse_id = qn.id
          AND br.status = 'booked'
          AND tsrange(br.scheduled_start::timestamp - make_interval(mins => qn.default_travel_minutes),
                      br.scheduled_end::timestamp + make_interval(mins => v_buffer + qn.default_travel_minutes))
                && tsrange(c.cand_start - make_interval(mins => qn.default_travel_minutes),
                           c.cand_start + make_interval(mins => v_duration + v_buffer))
      )
  ) results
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
  WHERE n.active AND ns.service_id = p_service_id;

  SELECT
    count(*) FILTER (WHERE status = 'available'),
    count(*) FILTER (WHERE status = 'busy'),
    count(*) FILTER (WHERE status IN ('off_duty','unavailable'))
  INTO v_avail, v_busy, v_off
  FROM (
    SELECT CASE
      WHEN NOT n.on_duty THEN 'off_duty'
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
    WHERE n.active AND ns.service_id = p_service_id
  ) statuses;

  RETURN QUERY SELECT v_avail, v_busy, v_off, v_total;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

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
  IF NOT public.is_doctor() THEN
    RETURN; -- empty result for non-doctors
  END IF;

  RETURN QUERY
  SELECT n.id, n.full_name,
    CASE
      WHEN NOT n.on_duty THEN 'off_duty'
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
  WHERE n.active AND ns.service_id = p_service_id
  ORDER BY n.full_name;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- ===== guard the admin booking functions =====
CREATE OR REPLACE FUNCTION public.admin_confirm_booking(p_request_id uuid, p_actor text DEFAULT 'admin')
RETURNS TABLE (status text, message text) AS $$
DECLARE
  v_req booking_requests%ROWTYPE;
  v_service services%ROWTYPE;
BEGIN
  IF NOT public.is_doctor() THEN
    RETURN QUERY SELECT 'error'::text, 'Doctors only'; RETURN;
  END IF;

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
  IF NOT public.is_doctor() THEN
    RETURN QUERY SELECT 'error'::text, 'Doctors only'; RETURN;
  END IF;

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
  IF NOT public.is_doctor() THEN
    RETURN QUERY SELECT 'error'::text, 'Doctors only'; RETURN;
  END IF;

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
  IF NOT public.is_doctor() THEN
    RETURN QUERY SELECT 'error'::text, 'Doctors only'; RETURN;
  END IF;

  SELECT * INTO v_req FROM booking_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN QUERY SELECT 'error'::text, 'Booking request not found'; RETURN; END IF;
  SELECT * INTO v_nurse FROM nurses WHERE id = p_nurse_id AND active;
  IF NOT FOUND THEN RETURN QUERY SELECT 'error'::text, 'Nurse not found or inactive'; RETURN; END IF;

  v_valid := EXISTS (SELECT 1 FROM nurse_services ns WHERE ns.nurse_id = p_nurse_id AND ns.service_id = v_req.service_id);

  IF NOT v_valid AND NOT p_override THEN
    RETURN QUERY SELECT 'invalid'::text, 'Nurse is not qualified for this service. Use override to assign anyway.'; RETURN;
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

-- ===== grants =====
REVOKE EXECUTE ON FUNCTION public.is_doctor() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_doctor() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.get_my_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated;

REVOKE EXECUTE ON FUNCTION public.claim_role_with_code(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_role_with_code(text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.set_admin_access_code(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_admin_access_code(text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.admin_set_nurse_duty(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_nurse_duty(uuid, boolean) TO authenticated;

GRANT SELECT ON user_roles TO service_role;
