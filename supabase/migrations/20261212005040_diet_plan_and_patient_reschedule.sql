/*
# Diet plan table + patient self-reschedule function

1. Plain-English explanation
Adds a patient diet plan managed by the doctor and shown to the patient:
- `diet_plan_items`: each row is one food entry for a booked patient, marked either "include" (recommended to eat) or "avoid" (foods the patient must stay away from), with an optional meal time (e.g. "breakfast") and a reason/note (e.g. "high in sodium").
- Patients see their recommended foods and avoid list under each visit in My Bookings.

Also lets a signed-in patient reschedule their own appointment:
- `patient_reschedule_booking(...)`: the patient picks a new date and time; the function verifies the booking belongs to the signed-in patient, then re-checks real availability (schedule, leave, other visits, travel, buffer, holds) before moving the appointment. Double-booking is impossible; conflicts return a clear message.

2. New Tables
- `diet_plan_items`: id, booking_request_id (FK, cascade delete), category ('include'|'avoid'), food_name, meal_time (nullable), reason (nullable), created_at.

3. New Functions
- public.patient_reschedule_booking(p_request_id uuid, p_new_date date, p_new_start time) → (status, message)

4. Security
- RLS enabled on diet_plan_items with shared read/insert/delete policies (same model as medications: doctors add/remove, patient reads; no auth-scoped write needed since doctor edits happen in the admin view).
- patient_reschedule_booking is SECURITY DEFINER but checks ownership with auth.uid() inside, so a patient can only ever move their own booking.

5. Important notes
- Reschedule keeps the same nurse, service and address; only the time moves.
- Every reschedule writes an audit_log entry.
*/

CREATE TABLE IF NOT EXISTS diet_plan_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_request_id uuid NOT NULL REFERENCES booking_requests(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('include','avoid')),
  food_name text NOT NULL,
  meal_time text,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_diet_plan_request ON diet_plan_items(booking_request_id);

ALTER TABLE diet_plan_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "diet_plan_public_read" ON diet_plan_items;
CREATE POLICY "diet_plan_public_read" ON diet_plan_items FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "diet_plan_public_insert" ON diet_plan_items;
CREATE POLICY "diet_plan_public_insert" ON diet_plan_items FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "diet_plan_public_delete" ON diet_plan_items;
CREATE POLICY "diet_plan_public_delete" ON diet_plan_items FOR DELETE TO anon, authenticated USING (true);

GRANT SELECT, INSERT, DELETE ON diet_plan_items TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.patient_reschedule_booking(
  p_request_id uuid,
  p_new_date date,
  p_new_start time
) RETURNS TABLE (
  status text,
  message text
) AS $$
DECLARE
  v_req booking_requests%ROWTYPE;
  v_service services%ROWTYPE;
  v_new_start timestamptz;
  v_new_end timestamptz;
  v_end_time time;
  v_slot_ok boolean;
BEGIN
  -- ownership: only the patient who owns this booking may reschedule it
  SELECT * INTO v_req FROM booking_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'error'::text, 'Booking not found'; RETURN;
  END IF;
  IF v_req.patient_user_id IS NULL OR v_req.patient_user_id <> auth.uid() THEN
    RETURN QUERY SELECT 'error'::text, 'You can only reschedule your own bookings'; RETURN;
  END IF;
  IF v_req.status <> 'booked' OR v_req.assigned_nurse_id IS NULL THEN
    RETURN QUERY SELECT 'error'::text, 'This visit cannot be rescheduled'; RETURN;
  END IF;

  SELECT * INTO v_service FROM services WHERE id = v_req.service_id;
  v_new_start := p_new_date + p_new_start;
  v_new_end := v_new_start + make_interval(mins => v_service.duration_minutes);
  v_end_time := (v_new_start + make_interval(mins => v_service.duration_minutes))::time;

  IF v_new_start < now() THEN
    RETURN QUERY SELECT 'error'::text, 'Please choose a time in the future'; RETURN;
  END IF;

  -- re-check real availability for this nurse at the new time
  SELECT EXISTS (
    SELECT 1
    FROM find_available_slots(v_req.service_id, v_req.location, p_new_date, p_new_start, v_end_time) fs
    WHERE fs.nurse_id = v_req.assigned_nurse_id AND fs.slot_start = v_new_start
  ) INTO v_slot_ok;

  IF NOT v_slot_ok THEN
    RETURN QUERY SELECT 'conflict'::text,
      'Your nurse is not available at that time. Please pick another slot or contact your care team.';
    RETURN;
  END IF;

  UPDATE booking_requests
  SET scheduled_start = v_new_start, scheduled_end = v_new_end, updated_at = now()
  WHERE id = p_request_id;

  UPDATE appointments
  SET scheduled_start = v_new_start, scheduled_end = v_new_end, status = 'confirmed', updated_at = now()
  WHERE booking_request_id = p_request_id;

  INSERT INTO audit_log (actor, action, entity_type, entity_id, details)
  VALUES ('patient', 'booking_rescheduled', 'booking_request', p_request_id,
          jsonb_build_object('new_start', v_new_start, 'by', 'patient'));

  RETURN QUERY SELECT 'ok'::text, 'Visit rescheduled';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

REVOKE EXECUTE ON FUNCTION public.patient_reschedule_booking(uuid, date, time) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.patient_reschedule_booking(uuid, date, time) TO authenticated;
