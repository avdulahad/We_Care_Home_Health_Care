# CareSync — Technical Product Document (TPD)

**Product Name:** CareSync  
**Tagline:** *"When care is coordinated, confidence comes home."*  
**Document Type:** Technical Product Document  
**Architecture Reference:** [`ARCHITECTURE_DIAGRAM.md`](./ARCHITECTURE_DIAGRAM.md) · [`README.md`](./README.md)

---

## 1. Executive Summary

**CareSync** is a full-stack home healthcare coordination, clinical AI guidance, and nurse dispatch platform. It unifies patient self-service (AI symptom triage, real-time Care Chat, OCR prescription and lab report interpretation, visit booking, and medication/diet tracking) with clinical operations (zero-conflict nurse scheduling, doctor-authored care plans, and automated lifecycle email notifications).

CareSync runs as a unified Node.js + Express 5 server (`server.ts`) paired with a React 18 + TypeScript + Vite 7 + Tailwind CSS frontend on port `3000`, backed by Supabase PostgreSQL + Auth with an automatic zero-blocker `localStorage` fallback engine (`src/lib/mockSupabase.ts`).

---

## 2. Target Personas & Roles

| Persona | Primary Workflows | Access Model |
| :--- | :--- | :--- |
| **Patient** | Upload & interpret prescriptions/reports, run bilingual symptom checks, chat with Care Assistant, book/reschedule/cancel nurse visits, track medications & diet plans, trigger emergency alerts. | Authenticated patient session (`AuthScreen.tsx`) |
| **Homecare Nurse** | Receive instant assignment, reschedule, and cancellation emails with appointment reference & dashboard link; view patient medical documents only when explicitly consented. | Rostered nurse record + authenticated dashboard |
| **Doctor / Care Coordinator** | Manage nurse availability, assign/confirm/reject/reschedule/complete visits, author patient medications & diet plans, audit email delivery logs and consented reports. | Role-gated (`DoctorGate.tsx` via `claim_role_with_code`, default local code: `CARESYNC-DOCTOR`) |

---

## 3. Functional Requirements & Implemented Features

### 3.1 Home Command Hub & Emergency Alert (`HomePage.tsx`)
- Editorial homecare showcase, live network impact metrics, clinical announcements banner, and single-click navigation into every workflow.
- **One-Tap Emergency Alert**: Triggers `send_emergency_alert` with optional location and symptom notes to the patient's most recently assigned nurse, enforced with a 60-second anti-spam cooldown and prominent `911` emergency guidance.

### 3.2 AI Prescription & Medical Report Reader (`MedicalReportReader.tsx`)
- **Upload & Validation**: Drag-and-drop and file picker supporting `PDF`, `JPG`, `JPEG`, and `PNG` up to `10 MB`. Validated client-side and server-side (extension, MIME type, byte size, and binary magic bytes `%PDF-`, JPEG `FF D8 FF`, PNG `89 50 4E 47` in memory with zero disk persistence).
- **OCR Extraction**: Full text extraction supporting printed/handwritten prescriptions, lab reports, and discharge notes, paired with a collapsible raw OCR viewer and copy action.
- **Plain-Language AI Summary & Terminology Glossary**: Translates clinical abbreviations (`BID`, `TID`, `QHS`, `PRN`, `CBC`, `HbA1c`, `eGFR`, etc.) into clear patient-friendly English while flagging unreadable text as `Uncertain / Unclear` instead of guessing.
- **Editable Medicine Organization & Reminders**: Structures medicines into `Name`, `Dosage`, `Frequency`, `Duration`, `Instructions`, and `Clarity` (`clear` / `uncertain`), enables patient review/correction, and supports daily reminder time toggles.
- **Booking Integration**: Detects explicit follow-up dates (`YYYY-MM-DD`) and closest matching CareSync homecare service (`Wound Care`, `Elderly Care`, `Post-Operative Care`, `Injection Administration`, `Physiotherapy Session`, `Vitals Check`) to prefill `PatientBooking.tsx`.
- **Privacy Consent Toggle**: Reports remain private to the patient in local storage (`caresync-medical-documents-v1`) unless `shareWithAssignedNurse` is explicitly enabled.

### 3.3 AI Care Chat Assistant (`CareChatAssistant.tsx`)
- **Streaming SSE Conversation**: Uses `POST /api/chat` with `text/event-stream` streaming for low-latency multi-turn answers.
- **Context Grounding**: Automatically grounds responses in live CareSync nursing services, the patient's active/upcoming bookings, and their doctor-provided medications and diet plan (`include` vs `avoid` foods).

### 3.4 Bilingual AI Symptom Assessment (`SymptomAssessment.tsx`)
- **Dual-Language Triage (`en` / `ur`)**: Supports full English and Urdu (`اردو`) intake and structured guidance.
- **Structured Output & Follow-Up Q&A**: Returns `urgencyLevel` (`emergency`, `prompt`, `routine`, `self_care`), summary, non-diagnostic answer, 3–5 non-pharmacological guidance steps, clarifying questions, recommended service, and emergency escalation (`911` / `1122`). Any selected red-flag warning sign forces `urgencyLevel: 'emergency'`.

### 3.5 Zero-Conflict Nurse Scheduling & Patient Portal (`PatientBooking.tsx`, `MyBookings.tsx`, `BookingDetail.tsx`)
- **Slot Engine**: Computes open slots across weekly nurse shifts, approved time off, travel buffers (`buffer_minutes` + `default_travel_minutes`), and existing appointments (`find_available_slots`), returning alternative dates/times (`suggest_alternatives`) when requested slots are full.
- **Booking Lifecycle Statuses**: `pending`, `booked` (confirmed), `rejected`, `cancelled`, `completed`, `no_availability`.
- **Reference Numbering**: Generates standardized appointment references formatted as `CS-<FIRST_8_HEX>`.

### 3.6 Automated Nurse & Patient Email Notifications (`server.ts`, `careSyncBridge.ts`)
- **Lifecycle Events**:
  - `booking_created` -> Sends assignment email (patient name, date, time, location, service, instructions, reference #, dashboard link) to the nurse and confirmation email to the patient.
  - `confirmed`, `rejected`, `completed` -> Sends status update email to the patient.
  - `cancelled`, `rescheduled` -> Notifies both the patient and assigned nurse.
- **Idempotency & Resilience**: Deduplicates per-event keys (`${bookingRequestId}:${eventType}` or caller-supplied `idempotencyKey`) in `deliveredNotificationCache` so duplicate clicks or retries never dispatch duplicate emails. Email delivery failures never roll back or lose booking records.
- **Dual Transport**: Uses `nodemailer` SMTP when `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS` are configured; otherwise records a full preview in server console logs and the in-app **Emails & Docs** panel (`logged_dev` / `console_preview`).

### 3.7 Doctor / Care Operations Dashboard (`AdminDashboard.tsx`)
Provides 7 operational workspaces:
1. **Availability**: Nurse counts (`available`, `busy`, `off_duty`) and next-free timestamps.
2. **Requests**: Assign nurses, confirm, reject, reschedule, or mark visits completed.
3. **Schedule**: Chronological daily schedule view.
4. **Nurse Team (`NurseManager.tsx`)**: Manage nurses, shifts, leave windows, and duty status.
5. **Care Plans (`MedicationManager.tsx`)**: Author patient medications and diet items linked to bookings.
6. **Emails & Docs**: Live email notification audit trail and strictly patient-consented medical documents.
7. **Activity**: Chronological operational audit feed.

---

## 4. Technical Stack

| Layer | Technologies & Libraries |
| :--- | :--- |
| **Frontend** | React `18.3.1`, TypeScript `5.5.3`, Vite `7.3.7`, Tailwind CSS `3.4.1`, Lucide React `0.446.0` |
| **Backend** | Node.js, Express `5.3.0`, TypeScript runtime via `tsx` `4.23.15` |
| **AI SDK & Model** | `@google/genai` `^3.9.0`, Google Gemini (`gemini-4-hydrogen`) |
| **Email** | `nodemailer` `^10.6.6` (`@types/nodemailer` `^8.0.2`) |
| **Database & Auth** | `@supabase/supabase-js` `^2.57.4`, Supabase PostgreSQL migrations + Edge Function (`send-reminders`), automatic `localStorage` mock engine (`src/lib/mockSupabase.ts`) |

---

## 5. AI Engineering & Clinical Guardrails

All AI calls execute strictly inside `server.ts` using `getAiClient()` (loading `GEMINI_API_KEY`, `GOOGLE_API_KEY`, or `API_KEY` from environment/local `.env` files, never exposed to client JS).

| Capability | Pattern | Safety & Accuracy Controls |
| :--- | :--- | :--- |
| **Medical Document Reader** | Multimodal `inlineData` + `responseSchema` | Strictly prohibits fabricating unclear fields; marks illegible portions `"Uncertain / Unclear"`; reminds patient to verify with a doctor/pharmacist. |
| **Care Chat Assistant** | `generateContentStream` over SSE + context prompt | Only explains CareSync services and medications already recorded by the patient's doctor; refuses to prescribe or alter dosages. |
| **Symptom Assessment** | `responseSchema` + bilingual system prompt | Never states diagnoses or recommends specific medications/dosages; always provides emergency escalation triggers (`911` / `1122`). |

---

## 6. Server API Reference (`server.ts`)

| Method | Path | Request / Validation | Response |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/read-medical-document` | JSON `{ fileName, mimeType, dataBase64 }`; validates `PDF/JPG/PNG`, `<= 10 MB`, magic bytes (`16mb` JSON body limit). | Structured JSON (`documentType`, `extractedText`, `plainSummary`, `terminologyExplained`, `medicines`, `testsAndFindings`, `doctorInstructions`, `uncertainItems`, `followUpDate`, `suggestedService`, `visitBrief`, `safetyNote`). |
| `POST` | `/api/chat` | JSON `{ message, history, context }` (`2mb` body limit); trims & caps history/context lengths. | `text/event-stream` SSE chunks `{ text }` ending with `data: [DONE]`. |
| `POST` | `/api/symptom-assessment` | JSON `{ language, symptoms, description, duration, severity, redFlags, followUpQuestion, history }`. | Structured JSON triage object (`urgencyLevel`, `summary`, `answer`, `guidanceSteps`, `clarifyingQuestions`, `recommendedService`, `emergencyEscalation`, `disclaimer`). |
| `POST` | `/api/notifications/appointment` | JSON `{ idempotencyKey, bookingRequestId, appointmentRef, eventType, patientName, patientEmail, nurseName, nurseEmail, serviceName, visitDate, visitTime, locationAddress, instructions, statusLabel, reason }`. | `{ duplicate: boolean, results: EmailNotificationRecord[] }`. |
| `GET` | `/api/notifications/log` | None. | `{ items: NotificationLogItem[] }` (up to 100 recent records). |

---

## 7. Data Layer & RPC Engine

`src/lib/supabase.ts` wraps `@supabase/supabase-js` in a delegating `Proxy`: if `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` are absent or network requests fail, it seamlessly switches to `src/lib/mockSupabase.ts`.

### Key Database Entities
- `services` — Service catalog with `duration_minutes` and `buffer_minutes`
- `nurses` — Roster, contact info (`email`, `phone`), `on_duty`, `default_travel_minutes`
- `booking_requests` — Patient visits, addresses, emails, `status`, `assigned_nurse_id`, scheduled timestamps
- `appointments` — Confirmed nurse schedule blocks
- `medications` & `diet_plan_items` — Doctor-authored care instructions linked to `booking_request_id`
- `emergency_alerts` & `announcements` — Urgent patient alerts and clinic notices

### Implemented RPC Operations
- **Patient & Availability:** `find_available_slots`, `count_nurse_availability`, `suggest_alternatives`, `create_booking_with_hold`, `patient_reschedule_booking`, `patient_cancel_booking`, `send_emergency_alert`
- **RBAC & Operations:** `get_my_role`, `claim_role_with_code`, `set_admin_access_code`, `admin_set_nurse_duty`, `admin_get_nurse_status`, `admin_assign_nurse`, `admin_confirm_booking`, `admin_reject_booking`, `admin_complete_booking`, `admin_reschedule_booking`

---

## 8. Security & Privacy Architecture

1. **Zero Client Secret Exposure**: `GEMINI_API_KEY` and `SMTP_*` credentials exist only in `server.ts` environment variables and `.gitignore` excludes `.env` and `*.local`.
2. **In-Memory Document Processing**: Uploaded medical files are validated via MIME type and binary magic bytes in memory and never written to server disk.
3. **Email Privacy Boundary**: Patient prescriptions and medical reports are **never attached** to nurse or patient email notifications; nurses only view reports in `AdminDashboard.tsx` when `shareWithAssignedNurse === true`.
4. **HTML Escaping**: All dynamic values interpolated into HTML notification templates pass through `escapeHtml()` in `server.ts`.

---

## 9. Environment & Operations

### Required & Optional Environment Variables
- `GEMINI_API_KEY` *(Required for AI endpoints)* — Server-side Google Gemini API key
- `PORT` *(Default `3000`)* — Express HTTP server port
- `APP_URL` *(Optional)* — Canonical origin for dashboard links in emails
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` *(Optional)* — Enables live SMTP delivery via Nodemailer
- `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` *(Optional)* — Connects live Supabase backend

### Build & Quality Commands
- `npm run dev` — Starts Express + Vite middleware dev server (`tsx server.ts`) on port `3000`
- `npm run build` — Compiles production frontend bundle into `dist/`
- `NODE_ENV=production npm start` — Serves API routes and production `dist/` assets
- `npm run typecheck` — Runs strict TypeScript validation (`tsc --noEmit -p tsconfig.app.json`)
- `npm run lint` — Runs ESLint across the repository
