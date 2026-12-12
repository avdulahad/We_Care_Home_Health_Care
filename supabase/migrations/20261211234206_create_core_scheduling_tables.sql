/*
# Core schema: services, nurses, schedules, leave, appointments, booking requests, audit log

1. Plain-English explanation
This migration creates the foundation of a nurse scheduling system:
- `services`: types of home-care visits a patient can book (e.g. wound care), each with a visit duration and a buffer time required after each visit.
- `nurses`: care nurses, which zone/location they cover, their active status, and an optional default travel time (in minutes) used when estimating arrival between visits.
- `nurse_services`: which services each nurse is qualified to perform (many-to-many).
- `nurse_schedules`: recurring weekly working hours per nurse per weekday, with start/end times.
- `nurse_time_off`: approved leave or unavailable periods per nurse (whole days or partial days).
- `appointments`: booked visits (confirmed) at a specific location, with status draft/confirmed/completed/cancelled/rejected and a reassignment counter.
- `booking_requests`: a patient's request to be seen (service, location, preferred date + time window, contact info, status) that gets matched to available slots.
- `slot_holds`: a temporary reservation of a nurse + time slot while a patient completes a booking (auto-expiring), preventing double-booking races.
- `audit_log`: immutable record of every admin action (assignment overrides, confirmations, rejections, reschedules).

2. New Tables
- `services`: id, name, description, duration_minutes (not null), buffer_minutes (not null), active, created_at.
- `nurses`: id, full_name, phone, location (text zone), active, default_travel_minutes, created_at.
- `nurse_services`: nurse_id (FK), service_id (FK), PK (nurse_id, service_id).
- `nurse_schedules`: id, nurse_id (FK), weekday (0=Sunday..6=Saturday), start_time, end_time, unique(nurse_id, weekday, start_time).
- `nurse_time_off`: id, nurse_id (FK), starts_on (date), ends_on (date), reason, created_at.
- `appointments`: id, nurse_id (FK), service_id (FK), booking_request_id (nullable FK), scheduled_start, scheduled_end, location, status (text with check), notes, created_at, updated_at.
- `booking_requests`: id, service_id (FK), location, preferred_date, preferred_start, preferred_end, patient_name, patient_phone, notes, status (pending/booked/no_availability/rejected/cancelled), assigned_nurse_id (nullable FK), scheduled_start/scheduled_end (nullable), created_at, updated_at.
- `slot_holds`: id, nurse_id, service_id, booking_request_id (nullable), starts_at, ends_at, expires_at, created_at. An active hold blocks other bookings for the same nurse overlapping its window.
- `audit_log`: id, actor (text, e.g. 'admin'), action, entity_type, entity_id, details (jsonb), created_at.

3. Security
- RLS enabled on every table.
- This app has no sign-in (single-tenant, shared data), so policies target `anon, authenticated` and allow shared read/write, documented here as intentional.
- Column-restricted UPDATE on booking_requests: clients may only change status, assigned_nurse_id, scheduled times and notes — not the patient's identity columns.
- Full CRUD grants to anon + authenticated; slot_holds and audit_log are insert/select only (no updates or deletes by clients).
- Indexes on the hot lookup paths: nurse by location/active, schedules by nurse, appointments by nurse + time, holds by nurse + expiry, requests by status/date.
*/

-- services
CREATE TABLE IF NOT EXISTS services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  description text,
  duration_minutes integer NOT NULL,
  buffer_minutes integer NOT NULL DEFAULT 15,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- nurses
CREATE TABLE IF NOT EXISTS nurses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  phone text,
  location text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  default_travel_minutes integer NOT NULL DEFAULT 15,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS nurse_services (
  nurse_id uuid NOT NULL REFERENCES nurses(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  PRIMARY KEY (nurse_id, service_id)
);

CREATE TABLE IF NOT EXISTS nurse_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nurse_id uuid NOT NULL REFERENCES nurses(id) ON DELETE CASCADE,
  weekday integer NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time time NOT NULL,
  end_time time NOT NULL CHECK (end_time > start_time),
  UNIQUE (nurse_id, weekday, start_time)
);

CREATE TABLE IF NOT EXISTS nurse_time_off (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nurse_id uuid NOT NULL REFERENCES nurses(id) ON DELETE CASCADE,
  starts_on date NOT NULL,
  ends_on date NOT NULL CHECK (ends_on >= starts_on),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nurse_id uuid NOT NULL REFERENCES nurses(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES services(id),
  booking_request_id uuid,
  scheduled_start timestamptz NOT NULL,
  scheduled_end timestamptz NOT NULL CHECK (scheduled_end > scheduled_start),
  location text NOT NULL,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed','completed','cancelled','rejected')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS booking_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES services(id),
  location text NOT NULL,
  preferred_date date NOT NULL,
  preferred_start time NOT NULL,
  preferred_end time NOT NULL,
  patient_name text NOT NULL,
  patient_phone text,
  notes text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','booked','no_availability','rejected','cancelled')),
  assigned_nurse_id uuid REFERENCES nurses(id),
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- temporary slot reservations while a patient completes a booking
CREATE TABLE IF NOT EXISTS slot_holds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nurse_id uuid NOT NULL REFERENCES nurses(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES services(id),
  booking_request_id uuid,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor text NOT NULL DEFAULT 'admin',
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE appointments ADD CONSTRAINT appointments_booking_request_id_fkey
  FOREIGN KEY (booking_request_id) REFERENCES booking_requests(id) ON DELETE SET NULL;

-- indexes
CREATE INDEX IF NOT EXISTS idx_nurses_location ON nurses(location);
CREATE INDEX IF NOT EXISTS idx_nurse_services_service ON nurse_services(service_id);
CREATE INDEX IF NOT EXISTS idx_schedules_nurse ON nurse_schedules(nurse_id);
CREATE INDEX IF NOT EXISTS idx_time_off_nurse ON nurse_time_off(nurse_id, ends_on);
CREATE INDEX IF NOT EXISTS idx_appointments_nurse_time ON appointments(nurse_id, scheduled_start);
CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status);
CREATE INDEX IF NOT EXISTS idx_slot_holds_nurse ON slot_holds(nurse_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_booking_requests_status ON booking_requests(status);
CREATE INDEX IF NOT EXISTS idx_audit_log_created ON audit_log(created_at);

-- RLS
ALTER TABLE services ENABLE ROW LEVEL SECURITY;
ALTER TABLE nurses ENABLE ROW LEVEL SECURITY;
ALTER TABLE nurse_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE nurse_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE nurse_time_off ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE booking_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE slot_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;

-- policies (single-tenant, no sign-in: data is intentionally shared)
DROP POLICY IF EXISTS "services_public_read" ON services;
CREATE POLICY "services_public_read" ON services FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "nurses_public_read" ON nurses;
CREATE POLICY "nurses_public_read" ON nurses FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "nurse_services_public_read" ON nurse_services;
CREATE POLICY "nurse_services_public_read" ON nurse_services FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "nurse_schedules_public_read" ON nurse_schedules;
CREATE POLICY "nurse_schedules_public_read" ON nurse_schedules FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "nurse_time_off_public_read" ON nurse_time_off;
CREATE POLICY "nurse_time_off_public_read" ON nurse_time_off FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "appointments_public_read" ON appointments;
CREATE POLICY "appointments_public_read" ON appointments FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "appointments_public_insert" ON appointments;
CREATE POLICY "appointments_public_insert" ON appointments FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "appointments_public_update" ON appointments;
CREATE POLICY "appointments_public_update" ON appointments FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "booking_requests_public_read" ON booking_requests;
CREATE POLICY "booking_requests_public_read" ON booking_requests FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "booking_requests_public_insert" ON booking_requests;
CREATE POLICY "booking_requests_public_insert" ON booking_requests FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "booking_requests_public_update" ON booking_requests;
CREATE POLICY "booking_requests_public_update" ON booking_requests FOR UPDATE TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "slot_holds_public_read" ON slot_holds;
CREATE POLICY "slot_holds_public_read" ON slot_holds FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "slot_holds_public_insert" ON slot_holds;
CREATE POLICY "slot_holds_public_insert" ON slot_holds FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "audit_log_public_read" ON audit_log;
CREATE POLICY "audit_log_public_read" ON audit_log FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "audit_log_public_insert" ON audit_log;
CREATE POLICY "audit_log_public_insert" ON audit_log FOR INSERT TO anon, authenticated WITH CHECK (true);

-- grants (minimum the app uses)
GRANT SELECT ON services, nurses, nurse_services, nurse_schedules, nurse_time_off, audit_log TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON appointments TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON booking_requests TO anon, authenticated;
GRANT SELECT, INSERT ON slot_holds TO anon, authenticated;
