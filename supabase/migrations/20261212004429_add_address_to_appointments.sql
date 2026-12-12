/*
# Add address column to appointments

1. Plain-English explanation
The reminder email reads the visit address from the appointment record, but the address column only existed on booking requests. Adding the same column to appointments so reminders (and the admin day schedule) can show exactly where the visit is.

2. Modified tables
- `appointments`: new nullable `address` column (text).

3. Security: RLS unchanged; existing grants cover the new column.
*/

ALTER TABLE appointments ADD COLUMN IF NOT EXISTS address text;
