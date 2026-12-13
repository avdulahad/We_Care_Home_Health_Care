# CareSync — AI-Powered Home Healthcare Platform

> **"When care is coordinated, confidence comes home."**

**CareSync** is an AI-powered home healthcare platform designed to make healthcare more accessible, organized, and patient-centered. It connects patients, doctors, and home-care nurses through intelligent scheduling, AI-driven healthcare assistance, medical document understanding, personalized care plans, and automated notifications.

Powered by **Google Gemini AI**, CareSync combines conversational AI with practical healthcare workflows to simplify the patient journey — from understanding medical documents and finding suitable nurses to managing appointments and following doctor-prescribed care plans.

---

## 🌟 Key Features

### 🤖 1. AI-Powered Care Chat Assistant

CareSync includes an intelligent conversational assistant powered by **Google Gemini AI**.

- Provides real-time responses to general healthcare and platform-related questions.
- Helps patients understand their doctor-provided medication and diet plans.
- Guides patients through available home healthcare services.
- Assists with appointment-related questions and visit preparation.
- Supports conversational healthcare guidance in a simple, understandable format.
- Uses patient-specific care context where authorized.

### 🩺 2. Bilingual AI Symptom Assessment

An interactive AI-powered symptom assessment system designed to help patients communicate their health concerns.

- Supports English and Urdu.
- Collects symptom descriptions, duration, and severity.
- Asks relevant follow-up questions.
- Identifies potential emergency warning signs.
- Provides general next-step guidance and appropriate care recommendations.
- Directs patients toward emergency services when serious warning signs are identified.

**Clinical safety:** The system does not provide definitive diagnoses or prescribe medicines.

### 📄 3. AI Prescription & Medical Report Reader

Uses Gemini's multimodal capabilities to help patients understand medical documents.

- Upload prescriptions and medical reports in PDF, JPG, JPEG, and PNG formats.
- Extracts readable medical text using AI-powered document processing.
- Converts complicated medical terminology into understandable explanations.
- Organizes extracted medication information into editable tables.
- Identifies possible follow-up dates and relevant homecare services.
- Highlights unclear or unreadable information instead of guessing.
- Provides privacy controls for sharing documents with authorized care providers.

### 👩‍⚕️ 4. Intelligent Nurse Scheduling & Matching

A smart scheduling system that connects patients with suitable home-care nurses.

- Matches nurses according to qualifications and assigned healthcare services.
- Checks working hours, duty status, and existing appointments.
- Considers approved leave, visit duration, travel time, and scheduling buffers.
- Displays suitable appointment slots.
- Recommends alternative dates and times when a slot is unavailable.
- Prevents overlapping appointments and double-booking.
- Allows doctors to assign or reassign nurses through the operations dashboard.

### 💊 5. Personalized Medication & Diet Plans

A connected care-plan system that keeps patients informed about their doctor-approved instructions.

- Doctors can add, edit, and remove medication entries.
- Medication information can include name, dosage, frequency, duration, and instructions.
- Doctors can create personalized diet plans.
- Patients can access their medication and diet information through their portal.
- Patients can organize and review medication schedules.
- Medication reminders can be configured using the available schedule information.

### 📅 6. Appointment Management & Notifications

A connected appointment-management system that keeps patients and nurses informed.

- Patients can book, view, reschedule, and cancel appointments.
- Appointment reference numbers help identify individual visits.
- Patients receive booking and appointment status updates.
- Assigned nurses receive visit details and scheduling notifications.
- Email events support booking creation, confirmation, rejection, cancellation, rescheduling, and completion.
- Duplicate email prevention helps avoid repeated notifications.
- In-app email previews and delivery logs support development and testing.

### 🚨 7. Emergency Alert System

- Provides a one-tap emergency alert option.
- Allows patients to include location and symptom information.
- Sends an alert to the patient's most recently assigned nurse.
- Includes emergency-service guidance.

### 🏥 8. Doctor & Care Operations Dashboard

A dedicated workspace for healthcare professionals.

- Monitor nurse availability and schedules.
- Review and manage appointment requests.
- Assign and reassign nurses.
- Manage nurse profiles, qualifications, working hours, and leave.
- Create and manage patient medication and diet plans.
- Review authorized, patient-consented medical documents.
- Monitor operational activity and notification delivery.

---

## 🧠 AI Technologies & Google Integration

CareSync uses Google's Gemini ecosystem to provide intelligent healthcare assistance.

| Technology | Application |
|---|---|
| **Google Gemini API** | AI chat, symptom assessment, medical document understanding |
| **Google GenAI SDK** | Server-side Gemini integration |
| **Gemini Multimodal AI** | Prescription and medical report processing |
| **Structured JSON Responses** | Consistent symptom assessment and extracted medical information |
| **Streaming AI Responses** | Real-time conversational experience |
| **Context-Grounded AI** | Responses based on authorized CareSync information |

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite |
| Styling | Tailwind CSS |
| Backend | Node.js, Express |
| Artificial Intelligence | Google Gemini API, `@google/genai` |
| Database | Supabase / PostgreSQL |
| Authentication | Supabase Auth |
| Notifications | Nodemailer, SMTP |
| Development | Git, GitHub, npm |

---

## 🔐 Security, Privacy & Healthcare Safety

CareSync is designed with patient privacy and responsible AI use in mind.

- Gemini API keys and SMTP credentials remain server-side.
- Authenticated access protects patient-specific information.
- Medical documents are private by default.
- Medical reports are not attached to notification emails.
- Patient consent is required before sharing reports with the care team.
- AI does not replace qualified medical professionals.
- AI does not independently diagnose diseases or prescribe medication.
- Unclear medical document information is flagged rather than fabricated.
- Emergency warning signs trigger appropriate escalation guidance.

---

## 🎯 Our Vision

Our vision is to make home healthcare more accessible, connected, and intelligent.

By combining artificial intelligence with practical healthcare management, CareSync aims to reduce administrative complexity, improve coordination between patients and healthcare professionals, and help patients stay informed throughout their care journey.

**CareSync — Bringing smarter healthcare closer to home.**
