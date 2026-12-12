/*
# Nurse emails + richer suggested alternatives

1. Plain-English explanation
Two changes:

a) Nurse email addresses. Every nurse record now stores an email (`nurses.email`). The Add nurse form in
   the admin portal collects it. Nurse emails are used to notify a nurse when she is assigned to a visit.
   Existing nurses keep NULL until updated.

b) Better suggested alternatives. The suggestion list now names the nurses free at each suggested time,
   so patients see "who" is available, not just "when". `suggest_alternatives` had to be dropped and
   recreated because its output shape changed (new `available_nurses text[]` column).

2. Modified tables
- `nurses`: new nullable column `email text`.

3. Modified functions
- `suggest_alternatives` — recreated with new output column `available_nurses text[]` (up to 3 free nurse
  names per suggested slot). Same input signature.

4. Security
- No policy changes; nurses.email covered by existing nurses policies. Function grants unchanged
  (EXECUTE to anon + authenticated, as before).
*/

ALTER TABLE nurses ADD COLUMN IF NOT EXISTS email text;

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
    (SELECT array_agg(fs2.nurse_name) FROM (
       SELECT DISTINCT nurse_name
       FROM find_available_slots(p_service_id, p_location, pd.d, (pd.min_ts)::time, ((pd.min_ts) + make_interval(mins => v_duration))::time) fs2
     ) sub LIMIT 3)
  FROM per_day pd
  WHERE pd.n_slots > 0
  ORDER BY pd.d, pd.min_ts
  LIMIT 5;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.suggest_alternatives(uuid, text, date, time, time) TO anon, authenticated;
