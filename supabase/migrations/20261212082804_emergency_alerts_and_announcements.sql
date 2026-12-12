/*
# Emergency alerts (patient SOS to nurse) + announcements

1. Plain-English explanation
Patients get a red "Emergency" button on the home page. Pressing it opens a confirmation popup; on confirm,
an emergency alert is stored and an email is sent to the patient's assigned nurse (from their most recent
booked visit) — same email pipeline as visit reminders. If no nurse is on file, the alert is still stored
(so the clinic sees it) but no email goes out. Each press is rate-limited to one open alert per minute to
prevent accidental spam.

Also adds a lightweight `announcements` table so the home page "New announcement" button can list clinic
notices; doctors (admins) manage them later if needed.

2. New Tables
- `emergency_alerts`: id, patient_user_id (who pressed), patient_email, patient_name, address, message,
  nurse_id (their assigned nurse, nullable), status ('open'|'resolved'), created_at.
- `announcements`: id, title, body, created_at, active.

3. New functions
- `public.send_emergency_alert(p_message text, p_address text)` — SECURITY DEFINER, authenticated-only.
  Finds the patient's latest booked visit's nurse, stores the alert, returns nurse name (or null).

4. Security (RLS)
- emergency_alerts: RLS on. Patients can insert their own alert (user_id defaults to auth.uid()) and read
  their own; doctors can read all. No updates/deletes by patients.
- announcements: RLS on. Everyone signed-in can read; doctors-only write (insert/update/delete).
- Grants: service_role SELECT/INSERT on emergency_alerts (edge function reads + inserts),
  SELECT on announcements to authenticated; write functions for announcements handled via table policies.
*/

CREATE TABLE IF NOT EXISTS emergency_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  patient_email text,
  patient_name text,
  address text,
  message text,
  nurse_id uuid REFERENCES nurses(id),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  body text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE emergency_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "emergency_insert_own" ON emergency_alerts;
CREATE POLICY "emergency_insert_own" ON emergency_alerts FOR INSERT
TO authenticated WITH CHECK (auth.uid() = patient_user_id);

DROP POLICY IF EXISTS "emergency_read_own" ON emergency_alerts;
CREATE POLICY "emergency_read_own" ON emergency_alerts FOR SELECT
TO authenticated USING (auth.uid() = patient_user_id);

DROP POLICY IF EXISTS "emergency_read_doctor" ON emergency_alerts;
CREATE POLICY "emergency_read_doctor" ON emergency_alerts FOR SELECT
TO authenticated USING (public.is_doctor());

DROP POLICY IF EXISTS "announcements_read" ON announcements;
CREATE POLICY "announcements_read" ON announcements FOR SELECT
TO anon, authenticated USING (active = true);

DROP POLICY IF EXISTS "announcements_doctor_insert" ON announcements;
CREATE POLICY "announcements_doctor_insert" ON announcements FOR INSERT
TO authenticated WITH CHECK (public.is_doctor());

DROP POLICY IF EXISTS "announcements_doctor_update" ON announcements;
CREATE POLICY "announcements_doctor_update" ON announcements FOR UPDATE
TO authenticated USING (public.is_doctor()) WITH CHECK (public.is_doctor());

DROP POLICY IF EXISTS "announcements_doctor_delete" ON announcements;
CREATE POLICY "announcements_doctor_delete" ON announcements FOR DELETE
TO authenticated USING (public.is_doctor());

CREATE OR REPLACE FUNCTION public.send_emergency_alert(p_message text, p_address text)
RETURNS TABLE (status text, message text, nurse_name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user uuid := auth.uid();
  v_nurse uuid;
  v_nurse_name text;
  v_email text;
  v_name text;
  v_recent_open timestamptz;
BEGIN
  IF v_user IS NULL THEN
    RETURN QUERY SELECT 'error'::text, 'Sign in first', NULL::text; RETURN;
  END IF;

  -- rate limit: at most one open alert per minute per patient
  SELECT max(created_at) INTO v_recent_open FROM emergency_alerts
  WHERE patient_user_id = v_user AND created_at > now() - interval '1 minute';
  IF v_recent_open IS NOT NULL THEN
    RETURN QUERY SELECT 'error'::text, 'Emergency already sent just now', NULL::text; RETURN;
  END IF;

  -- latest booked visit's nurse for this patient
  SELECT br.assigned_nurse_id INTO v_nurse
  FROM booking_requests br
  WHERE br.patient_user_id = v_user AND br.status = 'booked' AND br.assigned_nurse_id IS NOT NULL
  ORDER BY br.scheduled_start DESC NULLS LAST
  LIMIT 1;

  SELECT n.full_name, n.email INTO v_nurse_name, v_email
  FROM nurses n WHERE n.id = v_nurse;

  SELECT COALESCE(u.email, '') INTO v_name FROM auth.users u WHERE u.id = v_user;

  INSERT INTO emergency_alerts (patient_user_id, patient_email, patient_name, address, message, nurse_id)
  VALUES (v_user, v_name, v_name, NULLIF(p_address, ''), NULLIF(p_message, ''), v_nurse);

  INSERT INTO audit_log (actor, action, entity_type, entity_id, details)
  VALUES (v_user::text, 'emergency_alert_sent', 'emergency_alert', v_user,
          jsonb_build_object('nurse_id', v_nurse));

  RETURN QUERY SELECT 'ok'::text,
    CASE WHEN v_nurse IS NOT NULL THEN 'Emergency sent to your nurse' ELSE 'Emergency recorded — your care team will see it' END,
    v_nurse_name;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.send_emergency_alert(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_emergency_alert(text, text) TO authenticated;

GRANT SELECT, INSERT ON emergency_alerts TO service_role;
GRANT SELECT ON announcements TO service_role;
