# CareSync — Smart Nurse Scheduling & Home Healthcare Platform

> **"When care is coordinated, confidence comes home."**

**CareSync** is a full-stack home healthcare dispatch, clinical scheduling, and patient recovery platform. Built for post-discharge continuity, it connects patients, registered nurses, and medical directors through zero-conflict visit scheduling, synchronized medication plans, one-tap urgent nurse escalation, and a responsive multi-role operations portal.

---

## Table of Contents

1. [Why CareSync? (Problem vs. Solution)](#1-why-caresync-problem-vs-solution)
2. [System Architecture & Data Flow](#2-system-architecture--data-flow)
3. [Core Capabilities](#3-core-capabilities)
4. [UI/UX & Accessibility Engineering](#4-uiux--accessibility-engineering)
5. [Hackathon Rubric Alignment](#5-hackathon-rubric-alignment)
6. [Tech Stack & Project Structure](#6-tech-stack--project-structure)
7. [Quick Start & Deployment](#7-quick-start--deployment)
8. [REST API Reference & Examples](#8-rest-api-reference--examples)
9. [5-Minute Demo Walkthrough](#9-5-minute-demo-walkthrough)
10. [Real-World Scalability Roadmap](#10-real-world-scalability-roadmap)

---

## 1. Why CareSync? (Problem vs. Solution)

Hospital discharge is one of the highest-risk transitions in healthcare. When home nursing schedules, medication changes, and urgent symptom escalations live across disconnected phone calls and spreadsheets, patients miss critical care windows and avoidable readmissions climb.

| Friction Point | Traditional Home Care | CareSync Platform |
| :--- | :--- | :--- |
| **Nurse Scheduling** | Manual phone trees, double-booked shifts, and slow rescheduling | **Smart Conflict Engine** checks nurse shift matrices live and suggests open alternative slots automatically |
| **Urgent Escalation** | Patients wait on generic clinic hold lines without nurse context | **Emergency Alert Dispatch** routes location and symptom alerts straight to the patient's most recently assigned nurse |
| **Medication Tracking** | Paper discharge sheets that go stale after day one | **Synced Care Plans** link Admin updates directly to the patient's interactive daily checklist |
| **Coordinator Workflow** | Cluttered tables that break on tablets and phones | **6-Section Responsive Admin Workspace** with a drag-and-drop nurse priority queue |
| **Theme & Readability** | Low-contrast overlays that strain older patients or night-shift staff | **Dual-Theme Deep-Teal System** engineered for legible contrast in both Light and Dark modes |

---

## 2. System Architecture & Data Flow

CareSync runs as a unified Node.js + Express full-stack application (`server.ts`) serving both the REST API and the React 19 Vite client on port `3000`.

```mermaid
flowchart LR
    UI["React 19 + Tailwind CSS v4 Client"] -->|REST JSON| API["Express API Server (server.ts)"]
    API --> Conflict["Conflict & Alt-Slot Resolver"]
    API --> Guard["60s Emergency Cooldown & Nurse Lookup"]
    API --> Roster["Drag-and-Drop Priority & Shift Matrix"]
    Conflict --> Store[("JSON Store\ndata/caresync-store.json")]
    Guard --> Store
    Roster --> Store
    API -->|Optional RESEND_API_KEY| Resend["Resend Email Dispatch\n(Demo Fallback: logged_demo)"]
```

### Key Architectural Decisions
- **Zero-Blocker Hackathon & Demo Execution**: Pre-seeded with realistic nurses, hospital partners, bookings, announcements, and care plans on first boot (`data/caresync-store.json`), requiring zero external database or API keys to run end-to-end.
- **Graceful Email Pipeline**: If `RESEND_API_KEY` is configured, booking confirmations and emergency alerts dispatch real emails via Resend; if omitted, the system cleanly records `logged_demo` in the tracking ledger without interrupting any workflow.
- **Role-Aware Experience**: Supports instant switching across **Patient Portal**, **Nurse Staff**, and **Doctor / Admin** personas from the sign-in screen.

---

## 3. Core Capabilities

### A. Pre-Auth Sign-In & Interactive Robo-Doc Assistant
- Full-bleed home healthcare photography backdrop paired with a measured deep-teal contrast scrim.
- Quick-select role presets (**Patient Portal**, **Nurse Staff**, **Doctor / Admin**) for rapid testing and demonstrations.
- **Animated Robo-Doc SVG Assistant** positioned beside the sign-in card with a waving welcome hand gesture, pulsing heart telemetry, and interactive workflow tips on click.

### B. Home Command Hub (`Home`)
- **Home Healthcare Editorial Slider**: 4 high-resolution scenes covering post-operative recovery, medication reconciliation, mobility rehab, and telecare, with eager first-slide loading, auto-rotation, arrow/dot controls, and readable scrim captions.
- **Quick-Link Action Bar**: Single-tap shortcuts to **Book a Visit**, **My Bookings**, **Admin Portal**, **Our Mission**, and **Emergency Alert**.
- **Animated Clinical Network Impact**: Counting metric buttons (*Certified Nurse Teams*, *Partner Institutions*, *Patients Supported*) using `tabular-nums` that expand on click to show specialty and hospital partner breakdowns.
- **Clinical Announcements**: Live feed where doctors and coordinators publish operational updates (`POST /api/announcements`).
- **Emergency Nurse Dispatch Modal**: Captures patient location and symptoms, enforces a **60-second anti-spam cooldown** per patient, displays a prominent **911 reminder** for life-threatening situations, and dispatches the alert to the nurse linked to the patient's latest active booking.

### C. Smart Visit Scheduler (`Book a Visit`)
- Select care service type, home address, preferred date, time window (`08:00 AM` – `06:00 PM`), and preferred clinician ordered by Admin dispatch priority.
- **Automatic Conflict Detection**: Submitting a booked nurse/slot returns `HTTP 409` along with up to 4 verified **Smart Alternative Slots** for the same date, each bookable in one click.

### D. Patient Visit Ledger & Care Plan (`My Bookings`)
- Filter visits by `All`, `Confirmed`, `Pending`, `Completed`, or `Cancelled`.
- Inspect assigned nurse details, reminder delivery status, and cancel visits with an optional reason.
- **Interactive Medication Checklist**: Check off daily prescribed doses (`PATCH /api/care-plans/:id/toggle-med`) synced with the Admin Care Plans editor.

### E. Responsive Admin Workspace (`Admin`)
Organized into a 6-tab switcher so desktop, tablet, and mobile screens remain structured and scannable:
1. **Nurse Availability**: Real-time shift matrix to toggle individual time windows open or closed per nurse.
2. **Booking Requests**: Approve pending visits, reassign nurses, mark visits complete, or cancel.
3. **Daily Schedule**: Chronological dispatch view filterable by clinician.
4. **Nurse Team (Drag-and-Drop Priority Queue)**: Compact nurse rows with native HTML5 drag-and-drop handles and accessible up/down buttons (`PUT /api/nurses/reorder`), plus an **Onboard Registered Nurse** modal.
5. **Care Plans**: View active patient care plans and push new medications directly to patient checklists.
6. **Recent Activity**: Chronological audit trail covering bookings, shift edits, roster reorders, announcements, and emergency alerts.

### F. Mission & Interactive Pillars (`About`)
- Centers on CareSync's clinical motto: *"When care is coordinated, confidence comes home."*
- Interactive 4-pillar architecture cards (*Zero-Conflict Nurse Dispatch*, *Direct Clinical Escalation*, *Unified Medication & Recovery Plans*, *Built for Real Clinical Workflows*) with verified contrast on hover and selection in both themes.

---

## 4. UI/UX & Accessibility Engineering

- **Ordered Single-Row Top Bar**: `Home` → `Book a Visit` → `My Bookings` → `Admin` → `About`, paired with Light/Dark toggle and Sign Out.
- **Class-Based Dual Theme (`@custom-variant dark`)**: Pale-teal light background (`#f0faf8`) and deep obsidian-teal dark mode (`#041517`) with explicit light/dark surface and text pairings (zero `!important` color overrides).
- **Floating Contact Doctor Widget**: Accessible from every screen (including sign-in) with direct **Call**, **Email**, **WhatsApp**, a **Callback Request** form logged to Admin Activity, and a 911 disclaimer.
- **Motion & Typography**: Respects `prefers-reduced-motion`, enforces `tabular-nums` (`JetBrains Mono`) on counters and schedules, and pairs `Plus Jakarta Sans` headings with `DM Sans` body copy.

---

## 5. Hackathon Rubric Alignment

| Evaluation Area | How CareSync Delivers |
| :--- | :--- |
| **Problem Understanding, Solution & Innovation** | Solves post-discharge home-care fragmentation with smart alternative slot resolution, latest-nurse emergency routing, and synced patient-admin medication checklists. |
| **Functionality & Technical Implementation** | Full-stack TypeScript + Express + React 19 architecture with 11 live REST endpoints, persistent JSON store, rate-limited emergency dispatch, and optional Resend email delivery. |
| **UI/UX & User Experience** | Deep-teal visual hierarchy, dual-theme contrast discipline, responsive 6-section Admin switcher, draggable nurse roster, animated Robo-Doc onboarding, and custom brand favicon. |
| **Real-World Potential & Scalability** | Clean domain models (`src/types.ts`) and modular API routes ready to swap file storage for PostgreSQL/Cloud SQL or Firestore without rewriting frontend workflows. |

---

## 6. Tech Stack & Project Structure

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide React
- **Backend**: Node.js, Express 4 (`server.ts`), `dotenv`, `tsx`
- **Storage & Assets**: File-backed JSON store (`data/caresync-store.json`), local generated healthcare photography (`src/assets/images/`), custom SVG brand favicon (`public/favicon.svg`)

```text
├── index.html                        # Fonts, SEO meta tags, CareSync favicon
├── public/favicon.svg                # Teal rounded-square heart-pulse logo
├── server.ts                         # Express server, Vite middleware, REST APIs
├── src/
│   ├── App.tsx                       # App shell, dual-theme toggle, auth & navigation
│   ├── index.css                     # Tailwind v4 @custom-variant dark & animations
│   ├── types.ts                      # Shared TypeScript interfaces
│   ├── assets/images/                # Local home-healthcare photography
│   └── components/
│       ├── SignInView.tsx            # Backdrop photo, role presets, Robo-Doc assistant
│       ├── TopBar.tsx                # Ordered navigation, theme switcher, sign out
│       ├── HomeView.tsx              # Slider, quick links, counters, announcements, SOS
│       ├── BookVisitView.tsx         # Scheduling form & smart alternative slot engine
│       ├── MyBookingsView.tsx        # Visit ledger, cancellation & med checklist
│       ├── AdminView.tsx             # 6-tab workspace & draggable nurse priority list
│       ├── AboutView.tsx             # Mission, motto & interactive clinical pillars
│       └── ContactDoctorWidget.tsx   # Floating physician call/email/callback panel
└── package.json
```

---

## 7. Quick Start & Deployment

### Local Development
```bash
npm install
npm run dev
```
The Express + Vite dev server starts at `http://localhost:3000`.

### Typecheck & Production Build
```bash
npm run lint    # Runs tsc --noEmit
npm run build   # Builds optimized Vite bundle into dist/
NODE_ENV=production npm start
```

### Optional Environment Variables
| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `PORT` | `3000` | HTTP server port |
| `RESEND_API_KEY` | *(unset)* | Enables live outbound email delivery for confirmations and emergency nurse alerts |
| `REMINDER_FROM_EMAIL` | `CareSync <onboarding@resend.dev>` | Verified Resend sender address |

---

## 8. REST API Reference & Examples

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/bootstrap` | Loads priority-sorted nurses, bookings, announcements, care plans, activity log, emergencies, and impact counts |
| `POST` | `/api/bookings` | Creates a visit; returns `409` with `alternatives[]` if nurse/slot is unavailable |
| `PATCH` | `/api/bookings/:id` | Updates status (`confirmed`, `completed`, `cancelled`) or reassigns nurse |
| `POST` | `/api/nurses` | Onboards a new nurse to the roster and increments team count |
| `PUT` | `/api/nurses/reorder` | Saves reordered nurse `priorityOrder` from drag-and-drop |
| `PATCH` | `/api/nurses/:id/availability` | Toggles a shift slot (`08:00 AM` – `06:00 PM`) open or off |
| `POST` | `/api/announcements` | Publishes a clinical or scheduling notice |
| `POST` | `/api/emergency` | Sends urgent alert to latest assigned nurse (enforces 60s cooldown) |
| `POST` | `/api/care-plans` | Adds a medication entry to a patient's care plan |
| `PATCH` | `/api/care-plans/:id/toggle-med` | Toggles today's dose completion state |
| `POST` | `/api/contact-doctor` | Records a physician callback request in the activity feed |

#### Example: Smart Conflict Response (`POST /api/bookings` → `409 Conflict`)
```json
{
  "error": "Sarah Jenkins, RN is unavailable at 10:30 AM on 2026-12-12.",
  "alternatives": [
    { "nurseId": "nurse-3", "nurseName": "Amara Okafor, RN", "timeSlot": "10:30 AM" },
    { "nurseId": "nurse-4", "nurseName": "Daniel Chen, RN", "timeSlot": "08:00 AM" }
  ]
}
```

---

## 9. 5-Minute Demo Walkthrough

1. **Sign In**: Select **Patient Portal**, observe the waving Robo-Doc assistant, and click **Continue to CareSync**.
2. **Home Hub**: Cycle through the home-care image slider, click the **Clinical Network Impact** counters to inspect hospital partners, and test **Emergency Alert** to watch an urgent dispatch log immediately.
3. **Conflict Resolution**: Open **Book a Visit**, keep **Sarah Jenkins, RN** at **10:30 AM** for today, submit to trigger conflict detection, and click a suggested **Smart Alternative Slot** to confirm in one tap.
4. **Medication Sync**: Open **My Bookings** and toggle a daily dose on the Medication & Care Plan checklist.
5. **Admin Operations**: Open **Admin**, toggle a nurse's shift window in **Nurse Availability**, drag rows in **Nurse Team** to reprioritize dispatch order, and inspect the **Recent Activity** audit trail.
6. **Dual-Theme Verification**: Toggle **Light / Dark** in the top bar and visit **About** to inspect high-contrast interactive cards across both modes.

---

## 10. Real-World Scalability Roadmap

- **Managed Relational / Cloud Persistence**: Swap `data/caresync-store.json` in `server.ts` for PostgreSQL (Cloud SQL) or Firestore with role-based security rules.
- **Multi-Channel Notifications**: Extend the Resend email hook with Twilio SMS and push notifications for 1-hour pre-visit arrival reminders.
- **Route & Zone Optimization**: Integrate geospatial travel-time clustering across nurse zones (`Northside`, `Westwood`, `Downtown`, `Eastgate`, `Highland Park`) to minimize transit gaps between home visits.
- **EHR / FHIR Interoperability**: Connect hospital discharge summaries via HL7 FHIR `CarePlan` and `MedicationRequest` resources.
