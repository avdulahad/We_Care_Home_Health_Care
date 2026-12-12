/*
# Patient cancel booking function

1. Plain-English explanation
Patients can now cancel their own upcoming visit from the app, next to the existing reschedule option.
Because booking rows are doctor-protected, a secure database function performs the cancellation:
it verifies the signed-in patient owns the booking, marks it cancelled, cancels any linked confirmed
appointment (freeing the nurse's slot), and writes an audit entry. Anyone trying to cancel someone
else's booking gets refused.

2. New / replaced functions
- `patient_cancel_booking(p_request_id uuid)` — returns (status, message). Ownership check via auth.uid();
  refuses when the booking is not in 'booked' or 'pending' state (already cancelled/rejected).

3. Security (RLS)
- No new tables or policies. Function is SECURITY DEFINER; EXECUTE revoked from PUBLIC/anon and granted
  to authenticated only. Audit entry recorded with the caller's user id.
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
  WHERE booking_request_id = p_request_id AND status = 'confirmed';

  INSERT INTO audit_log (actor, action, entity_type, entity_id, details)
  VALUES (auth.uid()::text, 'booking_cancelled_by_patient', 'booking_request', p_request_id, NULL);

  RETURN QUERY SELECT 'ok'::text, 'Visit cancelled';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.patient_cancel_booking(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.patient_cancel_booking(uuid) TO authenticated;
