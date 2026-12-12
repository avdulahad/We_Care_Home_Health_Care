/*
# Add patient address column to booking requests

1. Plain-English explanation
The location field is now free text, so a patient can type their full address or area. The system still matches them to a nurse zone (Central / North / South) for availability, and the exact typed address is stored separately so the nurse knows where to go.

2. Modified tables
- `booking_requests`: new nullable `address` column (the patient's typed location text).

3. Security
- RLS unchanged; the existing booking_requests grants already cover the new column.
*/

ALTER TABLE booking_requests ADD COLUMN IF NOT EXISTS address text;
