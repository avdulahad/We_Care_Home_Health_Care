/*
# Fix patient_cancel_booking ambiguous status column

1. Plain-English explanation
The cancel function's UPDATE on appointments failed because the "status" column name collided with the
function's own output parameter of the same name. Column references are now fully qualified
(appointments.status, appointments.booking_request_id, appointments.updated_at) so the cancellation runs.
No tables, policies, or permissions changed.

2. Modified functions
- `patient_cancel_booking(p_request_id uuid)` — same behavior as before; SQL rewritten with qualified names.
*/

CREATE OR REPLACE FUNCTION public.patient_cancel_booking(p_request_id uuid)
RETURNS TABLE (status text, message text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_req booking_requests%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN QUERY SELECT 'error'::text, 'Sign in first'; RETURN;
  END IF;

  SELECT * INTO v_req FROM booking_requests WHERE id = p_request_id;
  IF NOT FOUND OR v_req.patient_user_id IS DISTINCT FROM auth.uid() THEN
    RETURN QUERY SELECT 'error'::text, 'You can only cancel your own bookings'; RETURN;
  END IF;

  IF v_req.status NOT IN ('pending', 'booked') THEN
    RETURN QUERY SELECT 'error'::text, 'This booking can no longer be cancelled'; RETURN;
  END IF;

  UPDATE booking_requests SET status = 'cancelled', updated_at = now() WHERE id = p_request_id;
  UPDATE appointments SET status = 'cancelled', updated_at = now()
  WHERE appointments.booking_request_id = patient_cancel_booking.p_request_id AND appointments.status = 'confirmed';

  INSERT INTO audit_log (actor, action, entity_type, entity_id, details)
  VALUES (auth.uid()::text, 'booking_cancelled_by_patient', 'booking_request', p_request_id, NULL);

  RETURN QUERY SELECT 'ok'::text, 'Visit cancelled';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.patient_cancel_booking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.patient_cancel_booking(uuid) TO authenticated;
