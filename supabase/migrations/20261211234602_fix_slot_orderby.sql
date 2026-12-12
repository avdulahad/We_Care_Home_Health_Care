/*
# Fix ORDER BY with DISTINCT in find_available_slots

1. Plain-English explanation
The slot search used SELECT DISTINCT with an ORDER BY column not in the select list, which Postgres rejects. Restructured: the inner query no longer uses DISTINCT (candidates are unique anyway per nurse+time), and the outer query orders by the output columns. No logic change.

2. Functions replaced
- public.find_available_slots (same signature).

3. Security: unchanged.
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
  SELECT n_id, n_name, cand, (cand + make_interval(mins => v_duration))::timestamptz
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
      WHERE n.active = true
        AND ns.service_id = p_service_id
        AND lower(n.location) = lower(p_location)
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
