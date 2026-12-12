/*
# Patient accounts + appointment reminder tracking + hourly reminder schedule

1. Plain-English explanation
Patients can now have their own account (email + password). Bookings made while signed in are linked to that account, so the patient sees their visits and medications automatically — no name typing.

For email reminders:
- New columns: `booking_requests.patient_user_id` (links a booking to the signed-in patient) and `booking_requests.patient_email` (the address reminders are sent to, taken from the account or typed by the patient).
- New table `appointment_reminders` records that a reminder email was sent for an appointment (one row per appointment), so reminders are never sent twice.
- An hourly database schedule (pg_cron) calls the `send-reminders` edge function, which emails patients whose confirmed appointment starts within the next 24 hours.

2. Modified tables
- `booking_requests`: new nullable columns `patient_user_id` (uuid, references auth.users, defaults to the signed-in user) and `patient_email` (text).

3. New Tables
- `appointment_reminders`: id, appointment_id (unique FK to appointments, cascade delete), sent_to (email), status ('sent' or 'failed'), error (text), created_at.

4. Security
- RLS enabled on `appointment_reminders`; no client policies — only server-side code (service role) touches it. Clients cannot read or write it.
- `booking_requests.patient_user_id` defaults to `auth.uid()` so signed-in bookings link automatically.
- Extensions pg_net and pg_cron enabled to run the hourly schedule. The schedule calls the edge function with the public anon key (the function itself decides what to send; it does not expose data).

5. Important notes
- Existing broad read policies on booking_requests remain (the admin dashboard has no sign-in yet and shares this data intentionally).
- The edge function sends via Resend when a RESEND_API_KEY secret is configured; otherwise it records a 'failed' reminder with a clear reason.
*/

ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS patient_user_id uuid DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS patient_email text;

CREATE TABLE IF NOT EXISTS appointment_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
  sent_to text,
  status text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','failed')),
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE appointment_reminders ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON appointment_reminders TO service_role;
GRANT INSERT ON appointment_reminders TO service_role;

CREATE INDEX IF NOT EXISTS idx_booking_requests_user ON booking_requests(patient_user_id);

-- hourly reminder schedule (calls the send-reminders edge function)
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pg_cron;

SELECT cron.schedule(
  'send-appointment-reminders-hourly',
  '0 * * * *',
  $$SELECT net.http_post(
    url := 'https://titizaaavkfqucivhmxf.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRpdGl6YWFhdmtmcXVjaXZobXhmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwMDU3NzQsImV4cCI6MjExMjU4MTc3NH0.OytZWNvi84wCeaV8Rlrd8kvJYlcpAidWHST4Tn6gNEU'
    ),
    body := '{}'::jsonb
  )$$
) WHERE NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'send-appointment-reminders-hourly');
