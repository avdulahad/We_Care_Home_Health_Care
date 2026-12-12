/*
# Allow one reminder row per appointment per recipient

1. Plain-English explanation
Each visit now sends two reminder emails — one to the patient and one to the assigned nurse. The tracking
table previously allowed only ONE row per appointment, so the second email could never be recorded. The
unique rule is now "one row per appointment + recipient", so both emails are tracked separately and each
is still sent only once.

2. Modified tables
- `appointment_reminders`: replaces UNIQUE (appointment_id) with UNIQUE (appointment_id, sent_to).
  Old rows keep their data; no columns removed.

3. Security
- No policy changes (table was already service-role only).
*/

ALTER TABLE appointment_reminders DROP CONSTRAINT IF EXISTS appointment_reminders_appointment_id_key;

-- clean duplicates if any exist before adding the new constraint
CREATE UNIQUE INDEX IF NOT EXISTS appointment_reminders_appt_recipient_uidx
  ON appointment_reminders (appointment_id, COALESCE(sent_to, ''));
