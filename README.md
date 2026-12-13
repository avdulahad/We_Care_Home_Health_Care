# CareSync — AI-Powered Home Healthcare & Nurse Scheduling Platform

> **"When care is coordinated, confidence comes home."**

**CareSync** is a full-stack home healthcare scheduling, clinical communication, and patient recovery platform. It connects patients, home-care nurses, and doctors through zero-conflict nurse dispatch, AI-assisted symptom guidance, an interactive Care Chat assistant, an OCR Prescription & Medical Report Reader, synchronized medication and diet plans, and automated appointment email notifications.

---

## Table of Contents

1. [Key Features](#1-key-features)
2. [Architecture & Data Flow](#2-architecture--data-flow)
3. [AI Technologies Used](#3-ai-technologies-used)
4. [Tech Stack & Project Structure](#4-tech-stack--project-structure)
5. [Getting Started](#5-getting-started)
6. [Environment Variables](#6-environment-variables)
7. [Server API Reference](#7-server-api-reference)
8. [Security, Privacy & Clinical Safety](#8-security-privacy--clinical-safety)
9. [Available Scripts](#9-available-scripts)

---

## 1. Key Features

### Home Command Hub
- **Homecare Showcase & Quick Navigation**: Editorial photo slider, animated network impact metrics, live clinical announcements, and single-click navigation across every patient and doctor workflow.
- **One-Tap Emergency Alert**: Sends an urgent alert with optional location and symptom notes to the patient's most recently assigned nurse (with a 60-second anti-spam cooldown and prominent `911` guidance).
- **Light & Dark Theme + Floating Actions**: System-wide dual theme and quick-access **Care Chat** and **Contact the Doctor** floating buttons.

### AI Prescription & Medical Report Reader
- **Drag-and-Drop Medical Upload**: Supports `PDF`, `JPG`, `JPEG`, and `PNG` documents up to `10 MB` with client and server validation (MIME type + file signature check).
- **OCR Text Extraction**: Extracts readable text from scanned prescriptions, lab panels, and discharge notes, with a collapsible OCR viewer and one-click copy.
- **Plain-Language AI Summary & Terminology Glossary**: Translates clinical abbreviations and jargon into clear, patient-friendly language while explicitly flagging blurry or unreadable fields instead of guessing.
- **Editable Medicine Table & Daily Reminders**: Organizes extracted medicines (`Name`, `Dosage`, `Frequency`, `Duration`, `Instructions`, `Clarity`), lets patients review and correct details, and toggles daily reminder times.
- **Follow-Up Detection & One-Click Booking**: Detects explicit follow-up dates and suggested homecare services to prefill **Book a Visit**.
- **Consent-Gated Privacy**: Uploaded prescriptions and medical reports stay private by default and are **never attached to notification emails**; patients choose whether to share a report with their assigned care team inside the authenticated dashboard.

### AI Care Chat Assistant
- **Streaming Conversational Guidance**: Real-time Server-Sent Events (SSE) chat powered by Google Gemini (`gemini-4-hydrogen`).
- **Context-Aware Help**: Explains CareSync nursing services, helps patients pick a suitable visit, shares home-visit preparation checklists, and walks through the patient's own doctor-provided medications and diet plan (`Foods to eat` / `Foods to avoid`).

### Bilingual AI Symptom Assessment (`English` / `اردو`)
- **Guided Intake**: Collects symptom categories, descriptions, duration, severity, and emergency red flags.
- **Triage & Follow-Up Q&A**: Returns structured next-step guidance, clarifying questions, recommended care options, and urgent `911` / `1122` escalation instructions without making diagnoses or prescribing medicines.

### Zero-Conflict Nurse Scheduling & Patient Portal
- **Smart Slot Resolution**: Computes real nurse availability across weekly shifts, approved time off, travel buffers, and existing visits—and suggests alternative dates/times when a window is full.
- **Patient Visit Management (`My Bookings`)**: View confirmed/pending visits with appointment reference numbers (`CS-XXXXXXXX`), reschedule or cancel visits, and review doctor-prescribed medications and diet plans.

### Automated Nurse & Patient Email Notifications
- **Lifecycle Triggers**: Automatically dispatches idempotent emails on:
  - **Booking Created**: Sends assignment details + dashboard link to the nurse and confirmation details to the patient.
  - **Confirmed / Rejected / Completed**: Notifies the patient of status updates.
  - **Cancelled / Rescheduled**: Notifies both the patient and the assigned nurse.
- **Duplicate Prevention & Graceful Delivery**: Uses per-event idempotency keys so duplicate emails are never sent, and falls back to console + in-app **Emails & Docs** preview logging when SMTP credentials are not configured—ensuring appointments are never lost if email delivery fails.

### Doctor / Care Operations Dashboard
- Role-gated workspace (`DoctorGate`) with 7 tabs:
  1. **Availability** — Live nurse status per service and date (`Available`, `Busy`, `Off duty`).
  2. **Requests** — Assign nurses, confirm, reject, reschedule, or mark visits completed.
  3. **Schedule** — Chronological daily appointment view with status updates.
  4. **Nurse Team** — Manage nurses, schedules, time off, and on-duty toggles.
  5. **Care Plans** — Add doctor-prescribed medications and diet plan items linked to patient bookings.
  6. **Emails & Docs** — Live email notification delivery log and patient-consented medical reports.
  7. **Activity** — Chronological operational audit feed.

---

## 2. Architecture & Data Flow

CareSync runs as a unified Node.js + Express (`server.ts`) full-stack application serving the REST/SSE backend routes and the React + Vite frontend on port `3000`.

```mermaid
flowchart TB
    subgraph Client["Frontend SPA — React 18 + TypeScript + Vite + Tailwind CSS"]
        direction LR
        subgraph PatientUI["Patient Portal"]
            HP["HomePage & Emergency Alert"]
            SA["SymptomAssessment (EN / UR)"]
            CC["CareChatAssistant (SSE)"]
            MR["MedicalReportReader (OCR)"]
            PB["PatientBooking & MyBookings"]
        end
        subgraph DoctorUI["Doctor & Operations Portal"]
            DG["DoctorGate"]
            AD["AdminDashboard (7 Tabs)"]
            NM["NurseManager & MedicationManager"]
        end
        subgraph ClientData["Resilient Data & Notification Bridge"]
            SB["src/lib/supabase.ts (Proxy)"]
            MS["src/lib/mockSupabase.ts (localStorage Fallback)"]
            CB["src/lib/careSyncBridge.ts (Idempotent Bridge)"]
        end
    end

    subgraph Server["Backend — Node.js 22 + Express 5 (server.ts :3000)"]
        direction TB
        DOC["POST /api/read-medical-document<br/>MIME + Magic-Byte Validation"]
        CHAT["POST /api/chat<br/>Context-Grounded SSE Stream"]
        SYMP["POST /api/symptom-assessment<br/>Clinical Guardrails + Triage"]
        MAILAPI["POST /api/notifications/appointment<br/>GET /api/notifications/log"]
    end

    subgraph Services["AI, Messaging & Persistence Layer"]
        direction TB
        GEMINI["Google Gemini API (gemini-4-hydrogen)<br/>@google/genai · Multimodal OCR · JSON Schema · SSE"]
        SMTP["Nodemailer Dispatch<br/>SMTP Server or Console/In-App Outbox"]
        SUPA["Supabase PostgreSQL + Auth<br/>RLS + RPCs + send-reminders Edge Function"]
    end

    CC -->|"SSE Stream"| CHAT
    SA -->|"JSON"| SYMP
    MR -->|"Base64 PDF/JPG/PNG"| DOC
    PB & AD -->|"Lifecycle Events"| CB -->|"JSON"| MAILAPI

    PatientUI & DoctorUI --> SB
    SB -->|"Configured"| SUPA
    SB -.->|"Offline / Unconfigured Fallback"| MS

    DOC & CHAT & SYMP -->|"@google/genai"| GEMINI
    MAILAPI -->|"Idempotent Dispatch"| SMTP
```

- **Zero-Blocker Local Mode**: If `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are omitted or unreachable, `src/lib/supabase.ts` seamlessly falls back to `src/lib/mockSupabase.ts`, a `localStorage`-persisted store pre-seeded with services, 8 nurses, weekly shifts, sample schedules, and announcements.
- **Default Doctor Access Code (Local Mode)**: `CARESYNC-DOCTOR` (unlocks the **Admin** workspace from `DoctorGate`).

---

## 3. AI Technologies Used

All AI features run server-side inside `server.ts` using **Google Gemini (`gemini-4-hydrogen`)** via the official **`@google/genai`** TypeScript SDK (your `GEMINI_API_KEY` never reaches the browser).

| Feature | Endpoint | AI Technology & Pattern | What It Does |
| :--- | :--- | :--- | :--- |
| **AI Prescription & Medical Report Reader** | `POST /api/read-medical-document` | **Multimodal Document & Vision OCR** (`inlineData`) + **Structured JSON Schema** (`responseSchema`) | Reads uploaded `PDF`, `JPG`, `JPEG`, and `PNG` files in memory for OCR transcription, plain-language explanation, medical glossary translation, editable medicine tables, lab findings, and follow-up date detection. |
| **AI Care Chat Assistant** | `POST /api/chat` | **Server-Sent Events (SSE) Streaming** (`generateContentStream`) + **Context Grounding** | Streams real-time answers grounded in CareSync's nursing services, the patient's active bookings, and doctor-provided medications and diet plans. |
| **Bilingual Symptom Assessment** | `POST /api/symptom-assessment` | **Structured JSON Schema** (`responseSchema`) + **Multilingual Prompting** (`en` / `ur`) | Guides patients in English or Urdu through symptom intake, urgency tiers, clarifying questions, and next-step care options. |

### Safety & Clinical Guardrails
- **System-Instruction Guardrails**: Every AI endpoint enforces strict clinical rules prohibiting diagnoses or medication/dosage prescriptions.
- **No-Guessing OCR Policy**: Blurry, cut-off, or ambiguous text in uploaded documents is explicitly flagged as `Uncertain / Unclear` instead of fabricated.
- **Emergency Red-Flag Escalation**: High-risk symptoms trigger immediate `911` / `1122` emergency care instructions.

---

## 4. Tech Stack & Project Structure

- **Frontend**: React 18, TypeScript, Vite 7, Tailwind CSS 3, Lucide React
- **Backend**: Node.js 22, Express 5 (`server.ts`), `@google/genai`, `nodemailer`, `tsx`
- **Database & Auth**: Supabase (`@supabase/supabase-js`) with automatic local fallback

```text
├── .env.example                      # Environment variable template
├── index.html                        # App entry HTML & favicon
├── metadata.json                     # App capabilities metadata
├── package.json                      # Scripts & dependencies
├── server.ts                         # Express server, Vite dev middleware, Gemini & email routes
├── supabase/
│   ├── functions/send-reminders/     # Edge function for 24h reminder emails
│   └── migrations/                   # PostgreSQL schema, RPCs, and RLS policies
└── src/
    ├── App.tsx                       # App shell, navigation, dark mode, floating actions
    ├── index.css                     # Tailwind utilities & dark-theme styling
    ├── lib/
    │   ├── careSyncBridge.ts         # Idempotent email client & consent-gated report helpers
    │   ├── format.ts                 # Date/time formatting utilities
    │   ├── mockSupabase.ts           # Full local fallback DB + RPC engine
    │   ├── supabase.ts               # Resilient Supabase client with fallback proxy
    │   └── types.ts                  # Shared TypeScript interfaces
    └── components/
        ├── AboutPage.tsx             # Mission & clinical pillars
        ├── AdminDashboard.tsx        # 7-tab doctor/care operations dashboard
        ├── AuthScreen.tsx            # Sign-in & sign-up screen
        ├── BookingDetail.tsx         # Confirmation receipt & email status preview
        ├── CareChatAssistant.tsx     # Streaming AI patient chat assistant
        ├── DoctorGate.tsx            # Clinic access code verification
        ├── HomePage.tsx              # Slider, quick links, metrics, emergency alert
        ├── MedicalReportReader.tsx   # OCR report reader, medicine table, reminders & consent
        ├── MedicationManager.tsx     # Doctor medication & diet plan editor
        ├── MyBookings.tsx            # Patient visits, rescheduling, cancellation, care plans
        ├── MyMedications.tsx         # Patient medication checklist view
        ├── NurseManager.tsx          # Nurse roster, schedules & leave management
        ├── PatientBooking.tsx        # 4-step nurse visit booking flow
        └── SymptomAssessment.tsx     # Bilingual guided symptom assessment
```

---

## 5. Getting Started

### Prerequisites
- **Node.js 20+** (Node 22 recommended)
- A **Google Gemini API key** from [Google AI Studio](https://aistudio.google.com/apikey)

### Installation & Local Development
```bash
npm install
cp .env.example .env
```
Add your `GEMINI_API_KEY` to `.env` (or in **Settings > Secrets** if running in AI Studio), then start the full-stack server:

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

### Production Build & Start
```bash
npm run build
NODE_ENV=production npm start
```

---

## 6. Environment Variables

Never commit `.env` files or secrets to version control. Configure secrets in `.env` locally or in **Settings > Secrets** when deploying.

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | **Yes** (for AI features) | — | Server-side key for Care Chat, Symptom Assessment, and Report Reader |
| `PORT` | No | `3000` | HTTP server port |
| `APP_URL` | No | Request origin | Base URL used inside nurse & patient notification email links |
| `SMTP_HOST` | No | *(console preview)* | SMTP hostname (e.g., `smtp.gmail.com`) |
| `SMTP_PORT` | No | `587` | SMTP port (`587` for STARTTLS, `465` for SSL) |
| `SMTP_SECURE` | No | `false` | Set `true` for port `465` |
| `SMTP_USER` | No | — | SMTP username / email address |
| `SMTP_PASS` | No | — | SMTP password or Gmail App Password |
| `SMTP_FROM` | No | `CareSync <noreply@caresync.health>` | Sender display name and address |
| `VITE_SUPABASE_URL` | No | *(local fallback)* | Supabase project URL (`https://<ref>.supabase.co`) |
| `VITE_SUPABASE_ANON_KEY` | No | *(local fallback)* | Supabase public anon key |

---

## 7. Server API Reference

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/symptom-assessment` | Bilingual (`en` / `ur`) guided symptom triage returning structured JSON guidance |
| `POST` | `/api/chat` | SSE streaming AI assistant grounded in CareSync services and patient care context |
| `POST` | `/api/read-medical-document` | Validates PDF/JPG/PNG uploads and extracts OCR text, summary, medicines, labs & follow-ups |
| `POST` | `/api/notifications/appointment` | Dispatches idempotent nurse and patient emails for booking lifecycle events |
| `GET` | `/api/notifications/log` | Returns recent server-side email delivery statuses and previews |

---

## 8. Security, Privacy & Clinical Safety

- **Server-Only Secrets**: `GEMINI_API_KEY` and SMTP credentials stay strictly inside `server.ts` and are never exposed to client bundles.
- **Strict Upload Validation**: Uploaded documents are checked for file extension, MIME type, `10 MB` max size, and binary file magic bytes (`%PDF-`, JPEG, PNG) in memory without writing files to disk.
- **Privacy by Default**: Medical documents and prescriptions are never attached to nurse notification emails; nurses can view reports in the dashboard only when the patient explicitly grants consent.
- **Clinical Guardrails**: AI Symptom Assessment, Care Chat, and Report Reader never diagnose diseases, prescribe medications, or guess illegible prescription details—they highlight uncertain fields and instruct patients to consult a licensed doctor/pharmacist or call `911` for emergencies.

---

## 9. Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Express + Vite full-stack dev server on port `3000` |
| `npm run build` | Builds the production React bundle into `dist/` |
| `NODE_ENV=production npm start` | Serves the production API and built `dist/` bundle via `server.ts` |
| `npm run lint` | Runs ESLint across the project |
| `npm run typecheck` | Runs TypeScript type checking (`tsc --noEmit`) |
