/*
# Fix nurse-name subquery alias in suggest_alternatives

1. Plain-English explanation
The previous fix referenced the alias `fs2` outside its subquery, so calling the function failed with
"missing FROM-clause entry". The nurse-name aggregation is rewritten as a self-contained scalar subquery
over the slots function. Behavior unchanged otherwise.

2. Modified functions
- `suggest_alternatives` — recreated with corrected aliasing; output shape unchanged.
*/

DROP FUNCTION IF EXISTS public.suggest_alternatives(uuid, text, date, time, time);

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
  nurse_count bigint,
  available_nurses text[]
) AS $$
DECLARE
  v_duration integer;
BEGIN
  SELECT duration_minutes INTO v_duration FROM services WHERE id = p_service_id;

  RETURN QUERY
  WITH days AS (
    SELECT (p_date + gs.idx) AS d
    FROM generate_series(1, 7) AS gs(idx)
  ),
  per_day AS (
    SELECT d, min(fs.slot_start) AS min_ts, count(*) AS n_slots
    FROM days
    CROSS JOIN LATERAL (
      SELECT slot_start
      FROM find_available_slots(p_service_id, p_location, d, time '08:00', time '18:00') fs
      WHERE fs.slot_start::time >= p_start
    ) fs_slots
    CROSS JOIN LATERAL find_available_slots(p_service_id, p_location, d, time '08:00', time '18:00') fs
    GROUP BY d
  )
  SELECT
    pd.d,
    (pd.min_ts)::time,
    ((pd.min_ts) + make_interval(mins => v_duration))::time,
    pd.n_slots,
    (
      SELECT array_agg(DISTINCT names.nurse_name)
      FROM (
        SELECT fs3.nurse_name
        FROM find_available_slots(
          p_service_id, p_location, pd.d,
          (pd.min_ts)::time,
          ((pd.min_ts) + make_interval(mins => v_duration))::time
        ) fs3
      ) names
      LIMIT 3
    )
  FROM per_day pd
  WHERE pd.n_slots > 0
  ORDER BY pd.d, pd.min_ts
  LIMIT 5;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.suggest_alternatives(uuid, text, date, time, time) TO anon, authenticated;
