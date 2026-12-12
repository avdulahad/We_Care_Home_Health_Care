/*
# Store the patient's typed address in create_booking_with_hold

1. Plain-English explanation
The booking function now also accepts the patient's full typed address (free text) and saves it alongside the nurse coverage zone. Doctors and nurses see the exact address in the admin view.

2. Functions replaced
- public.create_booking_with_hold: new p_address parameter (last argument); writes it to booking_requests.address.

3. Security: unchanged (SECURITY DEFINER, execute granted to anon + authenticated only).
*/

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
  p_slot_start timestamptz,
  p_address text DEFAULT NULL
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

  INSERT INTO booking_requests (service_id, location, address, preferred_date, preferred_start, preferred_end,
                                patient_name, patient_phone, notes, status, assigned_nurse_id, scheduled_start, scheduled_end)
  VALUES (p_service_id, p_location, p_address, p_date, p_start, p_end, p_patient_name, p_patient_phone, p_notes,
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

REVOKE EXECUTE ON FUNCTION public.create_booking_with_hold(uuid, text, date, time, time, text, text, text, uuid, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_booking_with_hold(uuid, text, date, time, time, text, text, text, uuid, timestamptz, text) TO anon, authenticated;
