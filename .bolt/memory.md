# Project memory

## Product intent & audience

- Home healthcare booking app "CareSync" (Vite + React): patients book nurse visits; doctors/admins manage care, staff, and operations.
- Patients have accounts (email/password, no email confirmation); signed in, they see their own bookings, medications, and diet plans via "My Bookings".
- Patients can have multiple medications (name, dose, time, optional instructions).
- Doctors/admins manage bookings, medications, per-patient diet plans, announcements, and nurse staff. Nurses matched by qualification + availability (no zones).
- Admin portal is doctor-only via RBAC; patients cannot access or invoke admin actions.
- Hackathon-style evaluation: problem clarity/innovation (20), functionality/tech incl. Google-ecosystem use (35), event-day challenge (15), UI/UX (15), demo video & real-world potential (15). Features must stay demonstrable end-to-end.

## Brand personality & voice

- Friendly, plain-language healthcare tone ("My Medications", "Nurse team", "Cancel visit").
- Warm, professional identity; deep-teal shade hierarchy is the brand palette. Logo: teal rounded square with white heart-pulse line (also the favicon).

## Visual design & UX direction

- Deep-teal hierarchy drives all UI; both themes derive from teal shades — avoid unrelated colors.
- Light mode uses a very pale teal site background (not white); dark mode unchanged. Theme persists via top-bar toggle.
- Contrast rule: grey/teal body text, status chips, red alerts, and muted labels must use a bright light-teal in dark mode so card/table/panel descriptions stay readable in both themes. Apply this pattern to any new muted text.
- Performance pattern: slider first image loads eagerly, others lazy/preloaded in background; preconnect to image host; lightweight sign-in background image. Keep new media optimized.
- Floating "Contact the doctor" button fixed bottom-right on all screens (incl. sign-in): panel with call, email, WhatsApp options + 911 reminder.
- Home page: image slider (4 photos, auto-rotate 5s, arrows/dots/captions), announcements panel, quick-link buttons, impact-metrics cards that count up from zero on load and expand details on tap (nurses, partner institutions, patients supported).
- Sign-in: full-screen nurse photo with dark teal overlay; robo-doctor mascot positioned to the right of the login box on desktop (below-right on small screens, no overlap with form). Animation: double-shake welcome wave with pulsing ripple ring on hand, bobs, blinks, waves faster on hover, pulsing heart, rising sparks, greeting line; readable card; signed-in email shown with sign-out.
- Admin portal: responsive workspace switcher, one section per concern (Nurse availability, Booking requests, Daily schedule, Nurse team, Care plans, Recent admin activity); modal list patterns; verified desktop/tablet/mobile.
- About page: interactive mission + values + motto ("When care is coordinated, confidence comes home.").
- My Bookings: visit cards with medications table and color-coded diet boxes (green eat / red avoid); friendly empty states; Reschedule and "Cancel visit" with confirmation popup.
- Booking form: free-text address only; suggested alternative times → pick-a-nurse → confirm.
- Emergency: red pulsing home card → popup (situation + location, 911 reminder); emails nurse from most recent visit.
- Tailwind, lucide-react icons, `@/` alias (per `.bolt/prompt`).

## Decisions, constraints & rationale

- RBAC enforced at DB level; admin mutations refuse non-doctors even on direct API calls. Clinic access code checked in DB grants doctor role; doctors can rotate it. Never store codes/secrets in memory or code.
- Emergency alert reuses reminder email pipeline; rate-limited to one per minute per patient.
- Nurse duty: per-nurse on_duty flag; off-duty nurses excluded from slot search; audit-logged.
- Nurse management: name, phone, email (required for new rows), travel time, service qualifications, weekly hours; deactivate/reactivate, never delete; drag-reorder display-only.
- Reminders: pg_cron hourly job emails patients with confirmed visits within 24h; assigned nurse also notified; tracking table = one row per recipient per appointment.
- Medications/diet plans keyed to booked patients; patients read-only on diet.
- Self-reschedule validates nurse availability server-side; self-cancel verified server-side, frees slot, audit-logged; cross-account mutations refused.
- Favicon served as the provided teal heart-pulse logo.
- Testing via real app/API paths or direct SQL; test data cleaned up afterward.
- Dark-mode text contrast fix applied and verified (typecheck + build pass); light-mode contrast tweaks pending review.

## Open questions & assumptions

- Email delivery not live: needs Resend API key as a project secret (never in code/memory); emails record as "failed" until then.
- Emergency visibility/acknowledgement flow for doctors undefined (nurse-only now?).
- Announcements: seeded welcome notice; edit/delete/expiry rules undefined.
- Clinic access code: one shared code vs. individual doctor accounts?
- Assumption: zone-free matching is final; confirm travel-time/duty-roster upkeep.
- Medication-time reminders not implemented.
- Cancel UX: should cancelled visits stay visible? Doctor cancellation notification/override?
- Legacy nurse rows may lack valid emails — behavior at reminder/emergency time undefined.
- Contact-the-doctor details (which doctor, real phone/email/WhatsApp number) use placeholder values — needs real clinic info.
- Impact-metrics numbers are display data — source of truth (seeded vs. computed) not yet defined.
- Home slider uses stock photos; clinic-specific imagery undecided.
- Theme persistence mechanism (localStorage vs. server pref) not finalized.
- Possible remaining faint text blocks in light mode not yet audited.