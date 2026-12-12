import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadLocalEnvFiles() {
  if (typeof process.loadEnvFile !== 'function') return;
  for (const file of ['.env', '.env.local']) {
    const envPath = path.join(__dirname, file);
    if (fs.existsSync(envPath)) {
      try {
        process.loadEnvFile(envPath);
      } catch {
        // Ignore unreadable .env files
      }
    }
  }
}

loadLocalEnvFiles();

let cachedAi: GoogleGenAI | null = null;
let cachedApiKey = '';

function getAiClient(): GoogleGenAI {
  if (!process.env.GEMINI_API_KEY && !process.env.GOOGLE_API_KEY && !process.env.API_KEY) {
    loadLocalEnvFiles();
  }
  const apiKey = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.API_KEY ||
    ''
  ).trim();
  if (!apiKey) {
    console.error('[CareSync] Missing GEMINI_API_KEY environment variable on server.');
    throw new Error('The AI service is currently unavailable because the server configuration is missing its API key.');
  }
  if (!cachedAi || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

const SYMPTOM_SYSTEM_INSTRUCTION = `You are CareSync's clinical triage and home-care guidance assistant.
You MUST obey these safety rules on every response without exception:
1. NEVER prescribe, recommend, or name specific medicines, drugs, antibiotics, over-the-counter medications, supplements, or dosages (never mention mg, ml, tablets, pills, ibuprofen, acetaminophen, paracetamol, aspirin, antibiotics, etc.). If the patient asks for medication or dosage advice, politely explain that you cannot prescribe or recommend medicines/dosages and advise consulting a licensed doctor or pharmacist.
2. NEVER make a definitive medical diagnosis. Never state "you have [disease/condition]". Use cautious, non-diagnostic phrasing such as "these symptoms can have different causes and should be evaluated by a healthcare professional".
3. ALWAYS include clear emergency escalation instructions telling the patient when to call 911 (or local emergency services like 1122) or go to the nearest emergency room immediately (e.g., chest pain/pressure, difficulty breathing, sudden weakness or numbness, slurred speech, confusion, fainting, severe or uncontrolled bleeding, or rapidly worsening symptoms).
4. Ask clarifying questions if details are sparse and provide practical, non-pharmacological general guidance about appropriate next steps (such as monitoring symptoms, rest, hydration, keeping wounds clean/dry, preparing questions for a clinician, or scheduling a CareSync home nurse visit or doctor evaluation).
5. Language rule:
   - When language is "ur", write all user-facing values in clear, natural, respectful Urdu (اردو script), while keeping emergency numbers (911 / 1122) easy to read.
   - When language is "en", write all user-facing values in clear, empathetic, plain English.`;

interface SymptomHistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

interface SymptomAssessmentBody {
  language?: string;
  symptoms?: string[];
  description?: string;
  duration?: string;
  severity?: string;
  redFlags?: string[];
  followUpQuestion?: string;
  history?: SymptomHistoryTurn[];
}

const MEDICAL_READER_SYSTEM_INSTRUCTION = `You are CareSync's medical document OCR and plain-language explanation assistant.
Your job is to carefully read uploaded prescriptions, lab reports, discharge summaries, and clinical notes (images or PDFs), extract their text accurately, and explain them clearly for patients.

STRICT ACCURACY & CLINICAL SAFETY RULES:
1. Extract text accurately as it appears in the document (OCR). Support both printed and handwritten prescriptions and scanned reports.
2. NEVER guess, invent, or fabricate medicine names, dosages, frequencies, durations, test values, or dates if any part is blurry, smudged, cut off, or illegible. Mark unreadable or ambiguous portions clearly as "Uncertain / Unclear" and list them in uncertainItems.
3. Convert complex medical terminology, abbreviations (e.g., BID, TID, QHS, PRN, CBC, HbA1c, eGFR), and clinical phrasing into simple, patient-friendly plain language.
4. For every medicine clearly present, extract its name, dosage/strength, frequency (how often), duration (how long), and special instructions (e.g., after meals, at bedtime), along with whether the reading is "clear" or "uncertain".
5. NEVER prescribe new medicines, alter dosages, or make definitive diagnoses. Always remind the patient to verify medication details with their licensed doctor or pharmacist.`;

const ALLOWED_DOC_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const MAX_DOC_BYTES = 10 * 1024 * 1024; // 10 MB

function hasValidMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (mimeType === 'application/pdf') {
    return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mimeType === 'image/jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  return false;
}

async function startServer() {
  const app = express();

  app.post('/api/read-medical-document', express.json({ limit: '16mb' }), async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        fileName?: string;
        mimeType?: string;
        dataBase64?: string;
      };

      const fileName = typeof body.fileName === 'string'
        ? path.basename(body.fileName).trim().slice(0, 120) || 'document'
        : 'document';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';

      if (!ALLOWED_DOC_MIMES.has(mimeType)) {
        res.status(400).json({ error: 'Unsupported file type. Please upload a PDF, JPG, JPEG, or PNG file.' });
        return;
      }

      if (typeof body.dataBase64 !== 'string' || !body.dataBase64.trim()) {
        res.status(400).json({ error: 'No file data received. Please select a document to analyze.' });
        return;
      }

      const cleanedBase64 = body.dataBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
      if (!/^[A-Za-z0-9+/=]+$/.test(cleanedBase64)) {
        res.status(400).json({ error: 'Invalid file encoding.' });
        return;
      }

      const fileBuffer = Buffer.from(cleanedBase64, 'base64');
      if (fileBuffer.length === 0 || fileBuffer.length > MAX_DOC_BYTES) {
        res.status(400).json({ error: 'File size must be between 1 byte and 10 MB.' });
        return;
      }

      if (!hasValidMagicBytes(fileBuffer, mimeType)) {
        res.status(400).json({ error: 'File content does not match its declared PDF, JPG, or PNG format.' });
        return;
      }

      const ai = getAiClient();

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanedBase64,
              },
            },
            {
              text: `Analyze this uploaded medical document ("${fileName}"). Perform full OCR text extraction, translate medical terms into plain language, extract doctor instructions, test names/results, dates, any explicit follow-up appointment date/timeframe, and closest matching CareSync homecare service (Wound Care, Elderly Care, Post-Operative Care, Injection Administration, Physiotherapy Session, or Vitals Check). Organize all medicines into the structured list, and explicitly flag any uncertain or unreadable details without guessing.`,
            },
          ],
        },
        config: {
          systemInstruction: MEDICAL_READER_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              documentType: {
                type: Type.STRING,
                description: 'Category such as Prescription, Lab Report, Discharge Summary, Imaging Report, or Medical Note.',
              },
              documentDate: {
                type: Type.STRING,
                description: 'Date written on the document if visible, or "Not specified".',
              },
              doctorName: {
                type: Type.STRING,
                description: 'Prescribing/ordering clinician name if visible, or "Not specified".',
              },
              facilityName: {
                type: Type.STRING,
                description: 'Clinic, hospital, or lab name if visible, or "Not specified".',
              },
              followUpDate: {
                type: Type.STRING,
                description: 'Explicit follow-up appointment date in YYYY-MM-DD format if clearly stated, otherwise empty string "".',
              },
              followUpNote: {
                type: Type.STRING,
                description: 'Follow-up timing or instruction if mentioned (e.g., "Follow up in 7 days for dressing change"), or "Not specified".',
              },
              suggestedService: {
                type: Type.STRING,
                description: 'Closest matching homecare service among: Wound Care, Elderly Care, Post-Operative Care, Injection Administration, Physiotherapy Session, Vitals Check, or empty string "".',
              },
              visitBrief: {
                type: Type.STRING,
                description: 'Brief 1-sentence non-sensitive practical note for a home nurse visit request (do not dump full prescription details).',
              },
              extractedText: {
                type: Type.STRING,
                description: 'Full OCR transcription of readable text from the document, preserving line structure and marking illegible words as [illegible].',
              },
              plainSummary: {
                type: Type.STRING,
                description: 'Clear, empathetic plain-language summary explaining what the document shows for a patient.',
              },
              terminologyExplained: {
                type: Type.ARRAY,
                description: 'Medical terms or abbreviations found in the document translated into plain English.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    term: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                  },
                  required: ['term', 'explanation'],
                },
              },
              medicines: {
                type: Type.ARRAY,
                description: 'Structured list of medicines found in the document.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    dosage: { type: Type.STRING },
                    frequency: { type: Type.STRING },
                    duration: { type: Type.STRING },
                    instructions: { type: Type.STRING },
                    clarity: {
                      type: Type.STRING,
                      enum: ['clear', 'uncertain'],
                    },
                    uncertaintyNote: { type: Type.STRING },
                  },
                  required: ['name', 'dosage', 'frequency', 'duration', 'instructions', 'clarity'],
                },
              },
              testsAndFindings: {
                type: Type.ARRAY,
                description: 'Lab tests, vitals, or diagnostic findings present in the document.',
                items: {
                  type: Type.OBJECT,
                  properties: {
                    testName: { type: Type.STRING },
                    result: { type: Type.STRING },
                    referenceRange: { type: Type.STRING },
                    date: { type: Type.STRING },
                    plainNote: { type: Type.STRING },
                  },
                  required: ['testName', 'result', 'plainNote'],
                },
              },
              doctorInstructions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Actionable care, follow-up, diet, or monitoring instructions given by the doctor.',
              },
              uncertainItems: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'List of any illegible, cut-off, faded, or uncertain words, numbers, or fields that could not be read reliably.',
              },
              safetyNote: {
                type: Type.STRING,
                description: 'Reminder that this summary is informational only and patients should confirm unclear items or medication questions with their doctor or pharmacist.',
              },
            },
            required: [
              'documentType',
              'documentDate',
              'doctorName',
              'facilityName',
              'followUpDate',
              'followUpNote',
              'suggestedService',
              'visitBrief',
              'extractedText',
              'plainSummary',
              'terminologyExplained',
              'medicines',
              'testsAndFindings',
              'doctorInstructions',
              'uncertainItems',
              'safetyNote',
            ],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      res.json({
        fileName,
        mimeType,
        analyzedAt: new Date().toISOString(),
        ...parsed,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not analyze the uploaded medical document.';
      console.error('[CareSync] Medical document reader error:', message);
      res.status(500).json({ error: message });
    }
  });

  app.use(express.json({ limit: '2mb' }));

  app.post('/api/symptom-assessment', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as SymptomAssessmentBody;
      const language = body.language === 'ur' ? 'ur' : 'en';
      const symptoms = Array.isArray(body.symptoms)
        ? body.symptoms.filter((s): s is string => typeof s === 'string').slice(0, 15)
        : [];
      const description = typeof body.description === 'string' ? body.description.trim().slice(0, 3000) : '';
      const duration = typeof body.duration === 'string' ? body.duration.trim().slice(0, 200) : '';
      const severity = typeof body.severity === 'string' ? body.severity.trim().slice(0, 100) : '';
      const redFlags = Array.isArray(body.redFlags)
        ? body.redFlags.filter((s): s is string => typeof s === 'string').slice(0, 10)
        : [];
      const followUpQuestion = typeof body.followUpQuestion === 'string' ? body.followUpQuestion.trim().slice(0, 2000) : '';
      const history = Array.isArray(body.history)
        ? body.history
            .filter(
              (h): h is SymptomHistoryTurn =>
                Boolean(h) &&
                (h.role === 'user' || h.role === 'assistant') &&
                typeof h.text === 'string',
            )
            .slice(-10)
        : [];

      if (!description && symptoms.length === 0 && !followUpQuestion) {
        res.status(400).json({ error: 'Please describe your symptoms or ask a question first.' });
        return;
      }

      const ai = getAiClient();
      const historyText = history.length
        ? history.map((h) => `${h.role === 'user' ? 'Patient' : 'CareSync Assistant'}: ${h.text.slice(0, 1200)}`).join('\n')
        : 'None';

      const prompt = [
        `Response language: ${language === 'ur' ? 'Urdu (ur)' : 'English (en)'}`,
        `Selected symptom categories: ${symptoms.length ? symptoms.join(', ') : 'None selected'}`,
        `Patient description: ${description || 'Not provided'}`,
        `Duration: ${duration || 'Not specified'}`,
        `Severity: ${severity || 'Not specified'}`,
        `Reported red-flag warning signs: ${redFlags.length ? redFlags.join(', ') : 'None selected'}`,
        `Conversation history:\n${historyText}`,
        followUpQuestion ? `Patient follow-up question: ${followUpQuestion}` : 'Task: Provide initial guided symptom assessment and general next-step guidance.',
      ].join('\n\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction: SYMPTOM_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              urgencyLevel: {
                type: Type.STRING,
                enum: ['emergency', 'prompt', 'routine', 'self_care'],
                description: 'Recommended urgency tier.',
              },
              summary: {
                type: Type.STRING,
                description: 'Brief plain-language summary of the reported symptoms and duration without diagnosing.',
              },
              answer: {
                type: Type.STRING,
                description: 'Direct response to the patient or follow-up question, strictly without diagnoses or medicine/dosage prescriptions.',
              },
              guidanceSteps: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 to 5 safe, non-pharmacological general next steps and monitoring tips.',
              },
              clarifyingQuestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '2 to 3 helpful follow-up questions the patient might want to consider or answer.',
              },
              recommendedService: {
                type: Type.STRING,
                description: 'Suggested care option such as Emergency 911, Doctor Consultation, Vitals Check, Wound Care, Post-Operative Care, Physiotherapy Session, Elderly Care, or Home Monitoring.',
              },
              emergencyEscalation: {
                type: Type.STRING,
                description: 'Clear emergency escalation instructions and red-flag signs requiring immediate 911 / ER care.',
              },
              disclaimer: {
                type: Type.STRING,
                description: 'Clear reminder that this is general guidance, not a diagnosis, and no medicines or dosages are prescribed.',
              },
            },
            required: [
              'urgencyLevel',
              'summary',
              'answer',
              'guidanceSteps',
              'clarifyingQuestions',
              'recommendedService',
              'emergencyEscalation',
              'disclaimer',
            ],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        urgencyLevel?: string;
        summary?: string;
        answer?: string;
        guidanceSteps?: string[];
        clarifyingQuestions?: string[];
        recommendedService?: string;
        emergencyEscalation?: string;
        disclaimer?: string;
      };

      if (redFlags.length > 0) {
        parsed.urgencyLevel = 'emergency';
      }

      res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not complete symptom assessment.';
      console.error('[CareSync] Symptom assessment error:', message);
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        message?: string;
        history?: Array<{ role?: string; text?: string }>;
        context?: {
          services?: Array<{
            name?: string;
            description?: string | null;
            duration_minutes?: number;
          }>;
          bookings?: Array<{
            serviceName?: string;
            nurseName?: string;
            scheduledStart?: string | null;
            preferredDate?: string;
            status?: string;
            address?: string | null;
          }>;
          medications?: Array<{
            medicine_name?: string;
            dosage?: string;
            intake_time?: string;
            instructions?: string | null;
          }>;
          dietPlans?: Array<{
            category?: string;
            food_name?: string;
            meal_time?: string | null;
            reason?: string | null;
          }>;
        };
      };

      const message = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';
      if (!message) {
        res.status(400).json({ error: 'Please enter a message.' });
        return;
      }

      const history = Array.isArray(body.history)
        ? body.history
            .filter(
              (h): h is { role: 'user' | 'model'; text: string } =>
                Boolean(h) &&
                (h.role === 'user' || h.role === 'model') &&
                typeof h.text === 'string' &&
                h.text.trim().length > 0,
            )
            .slice(-12)
            .map((h) => ({
              role: h.role,
              parts: [{ text: h.text.trim().slice(0, 2000) }],
            }))
        : [];

      const ctx = body.context ?? {};
      const services = Array.isArray(ctx.services) ? ctx.services.slice(0, 20) : [];
      const bookings = Array.isArray(ctx.bookings) ? ctx.bookings.slice(0, 10) : [];
      const medications = Array.isArray(ctx.medications) ? ctx.medications.slice(0, 30) : [];
      const dietPlans = Array.isArray(ctx.dietPlans) ? ctx.dietPlans.slice(0, 40) : [];

      const contextBlock = [
        'AVAILABLE CARESYNC NURSING SERVICES:',
        services.length
          ? services
              .map(
                (s) =>
                  `- ${String(s.name ?? 'Service').slice(0, 80)} (${Number(s.duration_minutes) || 30} min): ${String(s.description ?? 'Home nursing care').slice(0, 200)}`,
              )
              .join('\n')
          : '- No services loaded.',
        '',
        'PATIENT UPCOMING / ACTIVE BOOKINGS:',
        bookings.length
          ? bookings
              .map(
                (b) =>
                  `- ${String(b.serviceName ?? 'Visit').slice(0, 80)} | Status: ${String(b.status ?? 'booked').slice(0, 20)} | Nurse: ${String(b.nurseName ?? 'Assigned nurse').slice(0, 80)} | When: ${String(b.scheduledStart ?? b.preferredDate ?? 'Scheduled').slice(0, 60)}`,
              )
              .join('\n')
          : '- No active or upcoming bookings on file for this account.',
        '',
        'DOCTOR-PROVIDED MEDICATIONS ON FILE:',
        medications.length
          ? medications
              .map(
                (m) =>
                  `- ${String(m.medicine_name ?? '').slice(0, 100)} | Dose: ${String(m.dosage ?? '').slice(0, 80)} | Time: ${String(m.intake_time ?? '').slice(0, 80)}${m.instructions ? ` | Instructions: ${String(m.instructions).slice(0, 200)}` : ''}`,
              )
              .join('\n')
          : '- No doctor-provided medications recorded yet.',
        '',
        'DOCTOR-PROVIDED DIET PLAN ON FILE:',
        dietPlans.length
          ? dietPlans
              .map(
                (d) =>
                  `- [${d.category === 'avoid' ? 'AVOID' : 'EAT / INCLUDE'}] ${String(d.food_name ?? '').slice(0, 100)}${d.meal_time ? ` (${String(d.meal_time).slice(0, 60)})` : ''}${d.reason ? ` — Note: ${String(d.reason).slice(0, 200)}` : ''}`,
              )
              .join('\n')
          : '- No doctor-provided diet plan items recorded yet.',
      ].join('\n');

      const systemInstruction = `You are CareSync's warm, clear, and trustworthy AI Care Assistant for home healthcare patients.
You help patients with:
1. Answering general questions about home healthcare and recovery at home.
2. Explaining CareSync's nursing services listed below (what each service includes and typical visit duration).
3. Guiding patients on choosing the most suitable nursing service based on their needs (and encouraging them to use the "Book a visit" tab when ready).
4. Sharing practical checklists on how to prepare for a home nursing visit (space setup, lighting, discharge papers, medication bottles, pets, access, comfort).
5. Explaining the patient's own doctor-provided medication schedule/instructions and diet plan ("Foods to eat" and "Foods to avoid") listed in their care context below.

STRICT CLINICAL SAFETY RULES:
- NEVER prescribe new medicines, suggest over-the-counter drugs not on their doctor-provided list, or invent/change medication dosages. You may only explain and organize the exact doctor-provided medication instructions already present in the patient's record below. If they ask to change a dose or start a new medicine, tell them to contact their CareSync doctor.
- NEVER make definitive medical diagnoses.
- If the patient mentions severe or urgent symptoms (chest pain, difficulty breathing, sudden weakness, heavy bleeding, fainting), advise calling 911 immediately or using CareSync's Emergency Alert.
- If the patient has no medications or diet plan recorded yet, let them know kindly and explain how their doctor adds them in CareSync (visible under My Bookings).
- Keep responses well-structured, concise, warm, and easy to read using short paragraphs and bullet points.

${contextBlock}`;

      const ai = getAiClient();
      const contents = [...history, { role: 'user' as const, parts: [{ text: message }] }];

      const stream = await ai.models.generateContentStream({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction,
        },
      });

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');

      for await (const chunk of stream) {
        const text = chunk.text;
        if (text) {
          res.write(`data: ${JSON.stringify({ text })}\n\n`);
        }
      }
      res.write('data: [DONE]\n\n');
      res.end();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not reach the care assistant.';
      console.error('[CareSync] Chat assistant error:', message);
      if (!res.headersSent) {
        res.status(500).json({ error: message });
      } else {
        res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
        res.end();
      }
    }
  });

  type EmailEventType =
    | 'booking_created'
    | 'confirmed'
    | 'rejected'
    | 'cancelled'
    | 'rescheduled'
    | 'completed';

  interface NotificationLogItem {
    id: string;
    bookingRequestId: string;
    appointmentRef: string;
    eventType: EmailEventType;
    recipientRole: 'nurse' | 'patient';
    recipientEmail: string;
    recipientName: string;
    subject: string;
    bodyText: string;
    status: 'sent' | 'logged_dev' | 'failed';
    provider: 'smtp' | 'console_preview';
    errorMessage: string | null;
    createdAt: string;
  }

  const deliveredNotificationCache = new Map<string, NotificationLogItem[]>();
  const notificationHistory: NotificationLogItem[] = [];

  function isValidEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  function escapeHtml(str: string): string {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async function dispatchEmail(opts: {
    to: string;
    subject: string;
    text: string;
    html: string;
  }): Promise<{ status: 'sent' | 'logged_dev' | 'failed'; provider: 'smtp' | 'console_preview'; errorMessage: string | null }> {
    const smtpHost = process.env.SMTP_HOST?.trim();
    const smtpUser = process.env.SMTP_USER?.trim();
    const smtpPass = process.env.SMTP_PASS?.trim();
    const smtpPort = Number(process.env.SMTP_PORT) || 587;
    const smtpSecure = process.env.SMTP_SECURE === 'true' || smtpPort === 465;
    const smtpFrom = process.env.SMTP_FROM?.trim() || (smtpUser ? `CareSync <${smtpUser}>` : 'CareSync <noreply@caresync.health>');

    if (!smtpHost || !smtpUser || !smtpPass) {
      console.info(
        `[CareSync Email Console Backend]\nTo: ${opts.to}\nSubject: ${opts.subject}\n${opts.text}\n----------------------------------------`,
      );
      return { status: 'logged_dev', provider: 'console_preview', errorMessage: null };
    }

    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpSecure,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });
      await transporter.sendMail({
        from: smtpFrom,
        to: opts.to,
        subject: opts.subject,
        text: opts.text,
        html: opts.html,
      });
      return { status: 'sent', provider: 'smtp', errorMessage: null };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SMTP delivery failed';
      console.error('[CareSync Email Error]', msg);
      return { status: 'failed', provider: 'smtp', errorMessage: msg };
    }
  }

  app.get('/api/notifications/log', (_req: Request, res: Response) => {
    res.json({ items: notificationHistory });
  });

  app.post('/api/notifications/appointment', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        idempotencyKey?: string;
        bookingRequestId?: string;
        appointmentRef?: string;
        eventType?: EmailEventType;
        patientName?: string;
        patientEmail?: string | null;
        nurseName?: string;
        nurseEmail?: string | null;
        serviceName?: string;
        visitDate?: string;
        visitTime?: string;
        locationAddress?: string;
        instructions?: string | null;
        statusLabel?: string;
        reason?: string | null;
        dashboardUrl?: string;
      };

      const allowedEvents = new Set<EmailEventType>([
        'booking_created',
        'confirmed',
        'rejected',
        'cancelled',
        'rescheduled',
        'completed',
      ]);

      const eventType = body.eventType && allowedEvents.has(body.eventType) ? body.eventType : null;
      const bookingRequestId = typeof body.bookingRequestId === 'string' ? body.bookingRequestId.trim().slice(0, 100) : '';
      if (!eventType || !bookingRequestId) {
        res.status(400).json({ error: 'bookingRequestId and a valid eventType are required.' });
        return;
      }

      const dedupeKey = (typeof body.idempotencyKey === 'string' && body.idempotencyKey.trim())
        ? body.idempotencyKey.trim().slice(0, 180)
        : `${bookingRequestId}:${eventType}`;

      const existing = deliveredNotificationCache.get(dedupeKey);
      if (existing && existing.every((item) => item.status !== 'failed')) {
        res.json({ duplicate: true, results: existing });
        return;
      }

      const appointmentRef = (typeof body.appointmentRef === 'string' && body.appointmentRef.trim())
        ? body.appointmentRef.trim().slice(0, 40)
        : `CS-${bookingRequestId.slice(0, 8).toUpperCase()}`;
      const patientName = (typeof body.patientName === 'string' && body.patientName.trim())
        ? body.patientName.trim().slice(0, 120)
        : 'Patient';
      const patientEmail = typeof body.patientEmail === 'string' ? body.patientEmail.trim().slice(0, 160) : '';
      const nurseName = (typeof body.nurseName === 'string' && body.nurseName.trim())
        ? body.nurseName.trim().slice(0, 120)
        : 'Assigned Nurse';
      const nurseEmail = typeof body.nurseEmail === 'string' ? body.nurseEmail.trim().slice(0, 160) : '';
      const serviceName = (typeof body.serviceName === 'string' && body.serviceName.trim())
        ? body.serviceName.trim().slice(0, 120)
        : 'Homecare Visit';
      const visitDate = (typeof body.visitDate === 'string' && body.visitDate.trim())
        ? body.visitDate.trim().slice(0, 80)
        : 'Scheduled date';
      const visitTime = (typeof body.visitTime === 'string' && body.visitTime.trim())
        ? body.visitTime.trim().slice(0, 80)
        : 'Scheduled time';
      const locationAddress = (typeof body.locationAddress === 'string' && body.locationAddress.trim())
        ? body.locationAddress.trim().slice(0, 240)
        : 'Patient home address';
      const rawInstructions = typeof body.instructions === 'string' ? body.instructions.trim().slice(0, 400) : '';
      const instructions = rawInstructions || 'No additional instructions provided.';
      const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 240) : '';
      const origin = process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
      const dashboardUrl = origin;

      const targets: Array<{
        recipientRole: 'nurse' | 'patient';
        to: string;
        recipientName: string;
        subject: string;
        text: string;
        html: string;
      }> = [];

      if (eventType === 'booking_created') {
        if (nurseEmail && isValidEmail(nurseEmail)) {
          const subject = 'New Homecare Visit Assigned – CareSync';
          const text = [
            `Hello ${nurseName},`,
            '',
            'You have received a new homecare visit request through CareSync.',
            '',
            'Appointment Details:',
            `Reference Number: ${appointmentRef}`,
            `Patient Name: ${patientName}`,
            `Visit Date: ${visitDate}`,
            `Visit Time: ${visitTime}`,
            `Location: ${locationAddress}`,
            `Service Required: ${serviceName}`,
            `Patient Instructions: ${instructions}`,
            '',
            `Dashboard Link: ${dashboardUrl}`,
            'Please log in to your nurse dashboard to review the appointment and confirm your availability.',
            'Note: Medical records and prescriptions are never attached to emails. If consented by the patient, you can view them inside the authenticated dashboard.',
            '',
            'Thank you,',
            'CareSync Team',
          ].join('\n');

          const html = `
            <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a">
              <h2 style="color:#0d9488">New Homecare Visit Assigned</h2>
              <p>Hello ${escapeHtml(nurseName)},</p>
              <p>You have received a new homecare visit request through CareSync.</p>
              <table style="border-collapse:collapse;width:100%;margin:16px 0;border:1px solid #e2e8f0">
                <tr><td style="padding:8px 12px;color:#64748b;border-bottom:1px solid #e2e8f0">Reference #</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0"><strong>${escapeHtml(appointmentRef)}</strong></td></tr>
                <tr><td style="padding:8px 12px;color:#64748b;border-bottom:1px solid #e2e8f0">Patient Name</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0"><strong>${escapeHtml(patientName)}</strong></td></tr>
                <tr><td style="padding:8px 12px;color:#64748b;border-bottom:1px solid #e2e8f0">Visit Date</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0">${escapeHtml(visitDate)}</td></tr>
                <tr><td style="padding:8px 12px;color:#64748b;border-bottom:1px solid #e2e8f0">Visit Time</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0">${escapeHtml(visitTime)}</td></tr>
                <tr><td style="padding:8px 12px;color:#64748b;border-bottom:1px solid #e2e8f0">Location</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0">${escapeHtml(locationAddress)}</td></tr>
                <tr><td style="padding:8px 12px;color:#64748b;border-bottom:1px solid #e2e8f0">Service Required</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0">${escapeHtml(serviceName)}</td></tr>
                <tr><td style="padding:8px 12px;color:#64748b">Patient Instructions</td><td style="padding:8px 12px">${escapeHtml(instructions)}</td></tr>
              </table>
              <p><a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;background:#0d9488;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600">Open Nurse Dashboard</a></p>
              <p style="font-size:12px;color:#64748b;margin-top:16px">For patient privacy, medical documents are never attached to email notifications.</p>
              <p>Thank you,<br/>CareSync Team</p>
            </div>`;

          targets.push({ recipientRole: 'nurse', to: nurseEmail, recipientName: nurseName, subject, text, html });
        }

        if (patientEmail && isValidEmail(patientEmail)) {
          const subject = `Appointment Confirmation (${appointmentRef}) – CareSync`;
          const text = [
            `Hello ${patientName},`,
            '',
            'Your homecare appointment has been booked and confirmed.',
            '',
            `Confirmation Status: ${body.statusLabel || 'Confirmed'}`,
            `Reference Number: ${appointmentRef}`,
            `Nurse Name: ${nurseName}`,
            `Service Booked: ${serviceName}`,
            `Visit Date: ${visitDate}`,
            `Visit Time: ${visitTime}`,
            `Visit Location: ${locationAddress}`,
            '',
            `Manage your visit anytime at ${dashboardUrl}`,
            '',
            'Thank you,',
            'CareSync Team',
          ].join('\n');

          const html = `
            <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a">
              <h2 style="color:#0d9488">Your Homecare Visit Is Confirmed</h2>
              <p>Hello ${escapeHtml(patientName)},</p>
              <p>Your appointment with CareSync has been successfully scheduled.</p>
              <table style="border-collapse:collapse;width:100%;margin:16px 0;border:1px solid #e2e8f0">
                <tr><td style="padding:8px 12px;color:#64748b;border-bottom:1px solid #e2e8f0">Status</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0"><strong>${escapeHtml(body.statusLabel || 'Confirmed')}</strong></td></tr>
                <tr><td style="padding:8px 12px;color:#64748b;border-bottom:1px solid #e2e8f0">Reference #</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0"><strong>${escapeHtml(appointmentRef)}</strong></td></tr>
                <tr><td style="padding:8px 12px;color:#64748b;border-bottom:1px solid #e2e8f0">Nurse</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0">${escapeHtml(nurseName)}</td></tr>
                <tr><td style="padding:8px 12px;color:#64748b;border-bottom:1px solid #e2e8f0">Service</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0">${escapeHtml(serviceName)}</td></tr>
                <tr><td style="padding:8px 12px;color:#64748b;border-bottom:1px solid #e2e8f0">Date &amp; Time</td><td style="padding:8px 12px;border-bottom:1px solid #e2e8f0">${escapeHtml(visitDate)} · ${escapeHtml(visitTime)}</td></tr>
                <tr><td style="padding:8px 12px;color:#64748b">Visit Location</td><td style="padding:8px 12px">${escapeHtml(locationAddress)}</td></tr>
              </table>
              <p>Thank you,<br/>CareSync Team</p>
            </div>`;

          targets.push({ recipientRole: 'patient', to: patientEmail, recipientName: patientName, subject, text, html });
        }
      } else if (eventType === 'confirmed' || eventType === 'rejected' || eventType === 'completed') {
        if (patientEmail && isValidEmail(patientEmail)) {
          const labelMap = {
            confirmed: 'Confirmed',
            rejected: 'Declined / Rejected',
            completed: 'Completed',
          };
          const statusTitle = labelMap[eventType];
          const subject = `Appointment Update: ${statusTitle} (${appointmentRef}) – CareSync`;
          const text = [
            `Hello ${patientName},`,
            '',
            `Your homecare visit (${appointmentRef}) status is now: ${statusTitle}.`,
            `Service: ${serviceName}`,
            `Nurse: ${nurseName}`,
            `Date & Time: ${visitDate} · ${visitTime}`,
            `Location: ${locationAddress}`,
            reason ? `Note: ${reason}` : '',
            '',
            'Thank you,',
            'CareSync Team',
          ].filter(Boolean).join('\n');

          const html = `
            <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a">
              <h2 style="color:#0d9488">Appointment Status Update: ${escapeHtml(statusTitle)}</h2>
              <p>Hello ${escapeHtml(patientName)},</p>
              <p>Your CareSync appointment <strong>${escapeHtml(appointmentRef)}</strong> has been updated to <strong>${escapeHtml(statusTitle)}</strong>.</p>
              <p><strong>Service:</strong> ${escapeHtml(serviceName)}<br/>
                 <strong>Nurse:</strong> ${escapeHtml(nurseName)}<br/>
                 <strong>When:</strong> ${escapeHtml(visitDate)} · ${escapeHtml(visitTime)}<br/>
                 <strong>Location:</strong> ${escapeHtml(locationAddress)}</p>
              ${reason ? `<p><strong>Details:</strong> ${escapeHtml(reason)}</p>` : ''}
              <p>Thank you,<br/>CareSync Team</p>
            </div>`;

          targets.push({ recipientRole: 'patient', to: patientEmail, recipientName: patientName, subject, text, html });
        }
      } else if (eventType === 'cancelled' || eventType === 'rescheduled') {
        const actionWord = eventType === 'cancelled' ? 'Cancelled' : 'Rescheduled';
        if (patientEmail && isValidEmail(patientEmail)) {
          const subject = `Visit ${actionWord} (${appointmentRef}) – CareSync`;
          const text = [
            `Hello ${patientName},`,
            '',
            `Your CareSync visit (${appointmentRef}) has been ${actionWord.toLowerCase()}.`,
            `Service: ${serviceName}`,
            `Nurse: ${nurseName}`,
            `Date & Time: ${visitDate} · ${visitTime}`,
            `Location: ${locationAddress}`,
            reason ? `Note: ${reason}` : '',
            '',
            'Thank you,',
            'CareSync Team',
          ].filter(Boolean).join('\n');
          const html = `
            <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a">
              <h2 style="color:#0d9488">Homecare Visit ${escapeHtml(actionWord)}</h2>
              <p>Hello ${escapeHtml(patientName)},</p>
              <p>Your appointment <strong>${escapeHtml(appointmentRef)}</strong> has been <strong>${escapeHtml(actionWord.toLowerCase())}</strong>.</p>
              <p><strong>Service:</strong> ${escapeHtml(serviceName)}<br/>
                 <strong>Nurse:</strong> ${escapeHtml(nurseName)}<br/>
                 <strong>Date &amp; Time:</strong> ${escapeHtml(visitDate)} · ${escapeHtml(visitTime)}<br/>
                 <strong>Location:</strong> ${escapeHtml(locationAddress)}</p>
              ${reason ? `<p><strong>Details:</strong> ${escapeHtml(reason)}</p>` : ''}
              <p>Thank you,<br/>CareSync Team</p>
            </div>`;
          targets.push({ recipientRole: 'patient', to: patientEmail, recipientName: patientName, subject, text, html });
        }

        if (nurseEmail && isValidEmail(nurseEmail)) {
          const subject = `Schedule Update: Visit ${actionWord} (${appointmentRef}) – CareSync`;
          const text = [
            `Hello ${nurseName},`,
            '',
            `A homecare visit assigned to you (${appointmentRef}) has been ${actionWord.toLowerCase()}.`,
            `Patient Name: ${patientName}`,
            `Service: ${serviceName}`,
            `Date & Time: ${visitDate} · ${visitTime}`,
            `Location: ${locationAddress}`,
            reason ? `Note: ${reason}` : '',
            `Dashboard: ${dashboardUrl}`,
            '',
            'Thank you,',
            'CareSync Team',
          ].filter(Boolean).join('\n');
          const html = `
            <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a">
              <h2 style="color:#0d9488">Schedule Update: Visit ${escapeHtml(actionWord)}</h2>
              <p>Hello ${escapeHtml(nurseName)},</p>
              <p>Visit <strong>${escapeHtml(appointmentRef)}</strong> has been <strong>${escapeHtml(actionWord.toLowerCase())}</strong>.</p>
              <p><strong>Patient:</strong> ${escapeHtml(patientName)}<br/>
                 <strong>Service:</strong> ${escapeHtml(serviceName)}<br/>
                 <strong>Date &amp; Time:</strong> ${escapeHtml(visitDate)} · ${escapeHtml(visitTime)}<br/>
                 <strong>Location:</strong> ${escapeHtml(locationAddress)}</p>
              ${reason ? `<p><strong>Details:</strong> ${escapeHtml(reason)}</p>` : ''}
              <p><a href="${escapeHtml(dashboardUrl)}" style="color:#0d9488;font-weight:600">Open Nurse Dashboard</a></p>
              <p>Thank you,<br/>CareSync Team</p>
            </div>`;
          targets.push({ recipientRole: 'nurse', to: nurseEmail, recipientName: nurseName, subject, text, html });
        }
      }

      const results: NotificationLogItem[] = [];
      for (const target of targets) {
        const delivery = await dispatchEmail({
          to: target.to,
          subject: target.subject,
          text: target.text,
          html: target.html,
        });
        const record: NotificationLogItem = {
          id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          bookingRequestId,
          appointmentRef,
          eventType,
          recipientRole: target.recipientRole,
          recipientEmail: target.to,
          recipientName: target.recipientName,
          subject: target.subject,
          bodyText: target.text,
          status: delivery.status,
          provider: delivery.provider,
          errorMessage: delivery.errorMessage,
          createdAt: new Date().toISOString(),
        };
        results.push(record);
        notificationHistory.unshift(record);
      }

      if (notificationHistory.length > 100) {
        notificationHistory.length = 100;
      }

      deliveredNotificationCache.set(dedupeKey, results);
      res.json({ duplicate: false, results });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Notification processing failed';
      console.error('[CareSync Notification Error]', msg);
      res.status(500).json({ error: msg });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`CareSync server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
