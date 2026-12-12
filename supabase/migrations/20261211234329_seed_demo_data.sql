/*
# Seed demo data (retry with alias fix)

1. Plain-English explanation
Same seed as before: services, nurses, qualifications, weekly schedules, approved leave, and two pre-existing appointments tomorrow. This retry fixes a column alias typo that blocked the schedules insert.

2. Tables modified (data only)
- INSERTs into services, nurses, nurse_services, nurse_schedules, nurse_time_off, appointments.

3. Security: none changed.
*/

INSERT INTO services (name, description, duration_minutes, buffer_minutes) VALUES
  ('Wound Care', 'Dressing changes and wound assessment at home', 45, 20),
  ('Elderly Care', 'Assistance with daily activities and companionship', 90, 30),
  ('Post-Operative Care', 'Post-surgery monitoring and support', 60, 25),
  ('Injection Administration', 'Medication injections at home', 20, 10),
  ('Physiotherapy Session', 'Guided rehabilitation exercises', 60, 20),
  ('Vitals Check', 'Blood pressure, pulse and general check-up', 30, 10)
ON CONFLICT (name) DO NOTHING;

INSERT INTO nurses (full_name, phone, location, default_travel_minutes) VALUES
  ('Amara Okafor', '555-0101', 'Central', 15),
  ('David Chen', '555-0102', 'Central', 20),
  ('Priya Raman', '555-0103', 'Central', 15),
  ('Sofia Marques', '555-0104', 'North', 25),
  ('Jonas Weber', '555-0105', 'North', 20),
  ('Leila Haddad', '555-0106', 'South', 20),
  ('Marcus Bell', '555-0107', 'South', 30),
  ('Hana Suzuki', '555-0108', 'South', 20)
ON CONFLICT DO NOTHING;

INSERT INTO nurse_services (nurse_id, service_id)
SELECT n.id, s.id
FROM (VALUES
  ('Amara Okafor', 'Wound Care'),
  ('Amara Okafor', 'Vitals Check'),
  ('Amara Okafor', 'Injection Administration'),
  ('David Chen', 'Wound Care'),
  ('David Chen', 'Post-Operative Care'),
  ('David Chen', 'Physiotherapy Session'),
  ('Priya Raman', 'Elderly Care'),
  ('Priya Raman', 'Vitals Check'),
  ('Sofia Marques', 'Elderly Care'),
  ('Sofia Marques', 'Wound Care'),
  ('Jonas Weber', 'Physiotherapy Session'),
  ('Jonas Weber', 'Post-Operative Care'),
  ('Leila Haddad', 'Injection Administration'),
  ('Leila Haddad', 'Vitals Check'),
  ('Marcus Bell', 'Post-Operative Care'),
  ('Marcus Bell', 'Elderly Care'),
  ('Hana Suzuki', 'Wound Care'),
  ('Hana Suzuki', 'Vitals Check'),
  ('Hana Suzuki', 'Physiotherapy Session')
) AS x(nurse_name, service_name)
JOIN nurses n ON n.full_name = x.nurse_name
JOIN services s ON s.name = x.service_name
ON CONFLICT DO NOTHING;

INSERT INTO nurse_schedules (nurse_id, weekday, start_time, end_time)
SELECT n.id, x.weekday, x.start_time::time, x.end_time::time
FROM (VALUES
  ('Amara Okafor', 1, '08:00', '16:00'),
  ('Amara Okafor', 2, '08:00', '16:00'),
  ('Amara Okafor', 3, '08:00', '16:00'),
  ('Amara Okafor', 4, '08:00', '16:00'),
  ('Amara Okafor', 5, '08:00', '16:00'),
  ('David Chen', 1, '09:00', '17:00'),
  ('David Chen', 2, '09:00', '17:00'),
  ('David Chen', 3, '09:00', '17:00'),
  ('David Chen', 4, '09:00', '17:00'),
  ('David Chen', 5, '09:00', '17:00'),
  ('Priya Raman', 1, '10:00', '18:00'),
  ('Priya Raman', 2, '10:00', '18:00'),
  ('Priya Raman', 3, '10:00', '18:00'),
  ('Priya Raman', 4, '10:00', '18:00'),
  ('Priya Raman', 5, '10:00', '18:00'),
  ('Sofia Marques', 1, '08:00', '15:00'),
  ('Sofia Marques', 2, '08:00', '15:00'),
  ('Sofia Marques', 3, '08:00', '15:00'),
  ('Sofia Marques', 4, '08:00', '15:00'),
  ('Sofia Marques', 5, '08:00', '15:00'),
  ('Jonas Weber', 1, '09:00', '17:00'),
  ('Jonas Weber', 2, '09:00', '17:00'),
  ('Jonas Weber', 3, '09:00', '17:00'),
  ('Jonas Weber', 4, '09:00', '17:00'),
  ('Jonas Weber', 5, '09:00', '17:00'),
  ('Jonas Weber', 6, '09:00', '13:00'),
  ('Leila Haddad', 1, '08:00', '16:00'),
  ('Leila Haddad', 2, '08:00', '16:00'),
  ('Leila Haddad', 3, '08:00', '16:00'),
  ('Leila Haddad', 4, '08:00', '16:00'),
  ('Leila Haddad', 5, '08:00', '16:00'),
  ('Marcus Bell', 1, '12:00', '20:00'),
  ('Marcus Bell', 2, '12:00', '20:00'),
  ('Marcus Bell', 3, '12:00', '20:00'),
  ('Marcus Bell', 4, '12:00', '20:00'),
  ('Marcus Bell', 5, '12:00', '20:00'),
  ('Hana Suzuki', 1, '09:00', '17:00'),
  ('Hana Suzuki', 2, '09:00', '17:00'),
  ('Hana Suzuki', 3, '09:00', '17:00'),
  ('Hana Suzuki', 4, '09:00', '17:00'),
  ('Hana Suzuki', 5, '09:00', '17:00')
) AS x(nurse_name, weekday, start_time, end_time)
JOIN nurses n ON n.full_name = x.nurse_name
ON CONFLICT DO NOTHING;

INSERT INTO nurse_time_off (nurse_id, starts_on, ends_on, reason)
SELECT n.id,
       (date_trunc('week', now() + interval '7 days')::date + 1),
       (date_trunc('week', now() + interval '7 days')::date + 3),
       'Approved annual leave'
FROM nurses n
WHERE n.full_name = 'Amara Okafor'
  AND NOT EXISTS (SELECT 1 FROM nurse_time_off t WHERE t.nurse_id = n.id);

WITH svc AS (SELECT id FROM services WHERE name = 'Wound Care'),
     nurse AS (SELECT id FROM nurses WHERE full_name = 'David Chen')
INSERT INTO appointments (nurse_id, service_id, scheduled_start, scheduled_end, location, status, notes)
SELECT nurse.id, svc.id,
       date_trunc('day', now()) + interval '1 day 10 hours',
       date_trunc('day', now()) + interval '1 day 10 hours 45 minutes',
       'Central', 'confirmed', 'Existing scheduled visit'
FROM svc, nurse
WHERE NOT EXISTS (
  SELECT 1 FROM appointments a
  WHERE a.nurse_id = nurse.id
    AND a.scheduled_start = date_trunc('day', now()) + interval '1 day 10 hours'
);

WITH svc AS (SELECT id FROM services WHERE name = 'Post-Operative Care'),
     nurse AS (SELECT id FROM nurses WHERE full_name = 'David Chen')
INSERT INTO appointments (nurse_id, service_id, scheduled_start, scheduled_end, location, status, notes)
SELECT nurse.id, svc.id,
       date_trunc('day', now()) + interval '1 day 13 hours',
       date_trunc('day', now()) + interval '1 day 14 hours',
       'Central', 'confirmed', 'Existing scheduled visit'
FROM svc, nurse
WHERE NOT EXISTS (
  SELECT 1 FROM appointments a
  WHERE a.nurse_id = nurse.id
    AND a.scheduled_start = date_trunc('day', now()) + interval '1 day 13 hours'
);
