# CareSync — Architecture Diagram

> Visual and Mermaid architecture reference for the **CareSync** home healthcare scheduling, AI guidance, OCR prescription reader, and automated nurse notification platform.

---

## 1. Visual System Architecture

![CareSync System Architecture](./src/assets/images/caresync_system_architecture_1797163217561.jpg)

---

## 2. Layered System Architecture (Mermaid)

```mermaid
flowchart TB
    subgraph Client["Frontend SPA — React 18 + TypeScript + Vite 7 + Tailwind CSS"]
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
        DOC["POST /api/read-medical-document<br/>MIME, Size & Magic-Byte Validation"]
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
    MR -->|"Base64 PDF / JPG / PNG"| DOC
    PB & AD -->|"Lifecycle Events"| CB -->|"JSON"| MAILAPI

    PatientUI & DoctorUI --> SB
    SB -->|"Configured"| SUPA
    SB -.->|"Offline / Unconfigured Fallback"| MS

    DOC & CHAT & SYMP -->|"@google/genai"| GEMINI
    MAILAPI -->|"Idempotent Dispatch"| SMTP
```

---

## 3. Prescription Reader & Nurse Notification Sequence

```mermaid
sequenceDiagram
    autonumber
    actor Patient
    participant UI as MedicalReportReader & PatientBooking
    participant API as Express Server (server.ts)
    participant AI as Google Gemini (gemini-4-hydrogen)
    participant DB as Supabase / Local Fallback
    participant Mail as Nodemailer (SMTP / Outbox)
    actor Nurse

    Patient->>UI: Upload Prescription / Lab Report (PDF, JPG, PNG)
    UI->>API: POST /api/read-medical-document
    API->>API: Validate MIME type, 10 MB limit & magic bytes in memory
    API->>AI: Multimodal OCR + Structured JSON Schema
    AI-->>API: OCR text, summary, glossary, medicines, follow-up date
    API-->>UI: Structured JSON response
    Patient->>UI: Review/edit medicines, set reminders & choose consent toggle

    Patient->>UI: Book Homecare Visit (prefilled date & service)
    UI->>DB: book_appointment (zero-conflict slot assignment)
    DB-->>UI: Booking confirmed (reference CS-XXXXXXXX)
    UI->>API: POST /api/notifications/appointment (booking_created)
    API->>Mail: Dispatch idempotent Nurse & Patient emails (no medical attachments)
    Mail-->>Nurse: Assignment email + dashboard link
    Mail-->>Patient: Booking confirmation email
```

---

## 4. Layer Responsibilities

| Layer | Key Files / Modules | Responsibility |
| :--- | :--- | :--- |
| **Frontend UI** | `src/App.tsx`, `src/components/*` | Patient booking, bilingual symptom triage, streaming care chat, OCR report review, and 7-tab doctor/operations dashboard. |
| **Data Resilience** | `src/lib/supabase.ts`, `src/lib/mockSupabase.ts` | Routes auth, slot checks, bookings, and care plans to Supabase with automatic `localStorage` fallback when offline or unconfigured. |
| **Notification Bridge** | `src/lib/careSyncBridge.ts` | Coordinates idempotent lifecycle email triggers (`booking_created`, `confirmed`, `rejected`, `cancelled`, `rescheduled`, `completed`) and consent-gated report sharing. |
| **Express Server** | `server.ts` | Serves Vite/static assets on port `3000`, enforces upload validation, holds server-only `GEMINI_API_KEY` & SMTP secrets, and prevents duplicate emails. |
| **AI Services** | `@google/genai` (`gemini-4-hydrogen`) | Multimodal OCR + structured JSON extraction, SSE care chat streaming, and non-diagnostic clinical triage with safety guardrails. |
| **Email Transport** | `nodemailer` | Sends real SMTP emails when configured, or falls back safely to console + in-app **Emails & Docs** preview logs. |
