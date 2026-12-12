/*
# Remove zone matching from availability; manage nurse staff without zones

1. Plain-English explanation
Patients no longer pick a zone (Central/North/South). They just type their address, and the system considers every active nurse qualified for the requested service, regardless of zone. Each nurse still has their own travel time, which keeps the duration and buffer math intact.

The `location` parameters of the availability functions are kept (so existing callers don't break) but are now ignored in the nurse-matching conditions.

2. Functions replaced (behavior change: no location filter)
- public.find_available_slots: qualified-nurse filter no longer matches on location.
- public.count_nurse_availability: same.
- public.admin_get_nurse_status: same.

3. Security: unchanged (same grants and SECURITY DEFINER model).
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
      WHERE n.active = true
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
  WHERE n.active AND ns.service_id = p_service_id
  ORDER BY n.full_name;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;
