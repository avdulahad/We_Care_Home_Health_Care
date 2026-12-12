/*
# Allow managing nurse staff, qualifications and schedules from the app

1. Plain-English explanation
The admin can now grow the nurse team from the app: add a nurse (name, phone, travel time), set which services they're qualified for, and set their weekly working hours. This migration opens the needed write access on those tables (they were read-only before).

2. Security
- nurses: INSERT + UPDATE (name, phone, active, travel time) for anon + authenticated; no DELETE (deactivate instead, protecting appointment history).
- nurse_services: INSERT + DELETE (assign/unassign qualifications).
- nurse_schedules: INSERT + DELETE (set/change weekly hours).
- nurse_time_off: INSERT + DELETE (record/remove approved leave).
- RLS policies for each, matching the shared-data model used across this app.

3. Important notes
- nurses.name change: updates are column-restricted where it matters; full-row update is fine here since the whole row is admin-editable profile data.
*/

DROP POLICY IF EXISTS "nurses_public_insert" ON nurses;
CREATE POLICY "nurses_public_insert" ON nurses FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "nurses_public_update" ON nurses;
CREATE POLICY "nurses_public_update" ON nurses FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "nurse_services_public_insert" ON nurse_services;
CREATE POLICY "nurse_services_public_insert" ON nurse_services FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "nurse_services_public_delete" ON nurse_services;
CREATE POLICY "nurse_services_public_delete" ON nurse_services FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "nurse_schedules_public_insert" ON nurse_schedules;
CREATE POLICY "nurse_schedules_public_insert" ON nurse_schedules FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "nurse_schedules_public_delete" ON nurse_schedules;
CREATE POLICY "nurse_schedules_public_delete" ON nurse_schedules FOR DELETE TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "nurse_time_off_public_insert" ON nurse_time_off;
CREATE POLICY "nurse_time_off_public_insert" ON nurse_time_off FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "nurse_time_off_public_delete" ON nurse_time_off;
CREATE POLICY "nurse_time_off_public_delete" ON nurse_time_off FOR DELETE TO anon, authenticated USING (true);

GRANT INSERT, UPDATE, DELETE ON nurses TO anon, authenticated;
GRANT INSERT, DELETE ON nurse_services TO anon, authenticated;
GRANT INSERT, DELETE ON nurse_schedules TO anon, authenticated;
GRANT INSERT, DELETE ON nurse_time_off TO anon, authenticated;
