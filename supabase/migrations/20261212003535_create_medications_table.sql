/*
# Medications table + patient medication access

1. Plain-English explanation
Adds a medications list that doctors (via the admin view) attach to a patient's booking:
- Each medication records the medicine name, dosage ("how many", e.g. "1 tablet"), the time(s) of day to take it, and optional instructions.
- Medications belong to a booking request, so the patient can look them up by their name or phone number.
- Doctors can add or remove medications; the audit log records every change.

2. New Tables
- `medications`: id, booking_request_id (FK to booking_requests, cascade delete), medicine_name, dosage, intake_time (text, e.g. "08:00" or "morning and evening"), instructions, created_at.

3. Security
- RLS enabled; policies target `anon, authenticated` (no sign-in in this app, shared data by design).
- Clients may INSERT, SELECT and DELETE medications (add/remove by doctor), but not update — edits are remove + re-add, keeping the trail simple.
- Grant SELECT, INSERT, DELETE to anon + authenticated.
- Index on booking_request_id for fast lookups.
*/

CREATE TABLE IF NOT EXISTS medications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_request_id uuid NOT NULL REFERENCES booking_requests(id) ON DELETE CASCADE,
  medicine_name text NOT NULL,
  dosage text NOT NULL,
  intake_time text NOT NULL,
  instructions text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_medications_request ON medications(booking_request_id);

ALTER TABLE medications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "medications_public_read" ON medications;
CREATE POLICY "medications_public_read" ON medications FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "medications_public_insert" ON medications;
CREATE POLICY "medications_public_insert" ON medications FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "medications_public_delete" ON medications;
CREATE POLICY "medications_public_delete" ON medications FOR DELETE TO anon, authenticated USING (true);

GRANT SELECT, INSERT, DELETE ON medications TO anon, authenticated;
