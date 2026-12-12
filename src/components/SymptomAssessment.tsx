import { useState } from 'react';
import {
  Activity, AlertTriangle, ArrowRight, CalendarPlus, CheckCircle2, Clock,
  Globe, Loader2, RotateCcw, Send, ShieldAlert, Siren, Sparkles, Stethoscope,
} from 'lucide-react';

type UiLang = 'en' | 'ur';

interface SymptomAssessmentProps {
  onBookVisit: () => void;
  onGoHome: () => void;
}

interface AssessmentResponse {
  urgencyLevel: 'emergency' | 'prompt' | 'routine' | 'self_care';
  summary: string;
  answer: string;
  guidanceSteps: string[];
  clarifyingQuestions: string[];
  recommendedService: string;
  emergencyEscalation: string;
  disclaimer: string;
}

interface FollowUpTurn {
  role: 'user' | 'assistant';
  text: string;
}

const SYMPTOM_OPTIONS: Array<{ id: string; en: string; ur: string }> = [
  { id: 'fever', en: 'Fever or chills', ur: 'بخار یا سردی لگنا' },
  { id: 'cough', en: 'Cough or congestion', ur: 'کھانسی یا زکام' },
  { id: 'breathing', en: 'Shortness of breath', ur: 'سانس لینے میں دشواری' },
  { id: 'wound', en: 'Wound redness or pain', ur: 'زخم میں سرخی یا درد' },
  { id: 'dizziness', en: 'Dizziness or weakness', ur: 'چکر یا کمزوری' },
  { id: 'stomach', en: 'Nausea or stomach pain', ur: 'متلی یا پیٹ درد' },
  { id: 'pain', en: 'Body or joint pain', ur: 'جسم یا جوڑوں کا درد' },
  { id: 'swelling', en: 'Swelling or mobility issue', ur: 'سوجن یا چلنے میں مشکل' },
];

const DURATION_OPTIONS: Array<{ id: string; en: string; ur: string }> = [
  { id: 'Less than 24 hours', en: 'Less than 24 hours', ur: '24 گھنٹے سے کم' },
  { id: '1–3 days', en: '1–3 days', ur: '1 سے 3 دن' },
  { id: '4–7 days', en: '4–7 days', ur: '4 سے 7 دن' },
  { id: 'More than 1 week', en: 'More than 1 week', ur: '1 ہفتے سے زیادہ' },
  { id: 'Sudden onset just now', en: 'Started suddenly just now', ur: 'ابھی اچانک شروع ہوا' },
];

const SEVERITY_OPTIONS: Array<{ id: string; en: string; ur: string }> = [
  { id: 'Mild — manageable at home', en: 'Mild', ur: 'ہلکی تکلیف' },
  { id: 'Moderate — affecting daily comfort', en: 'Moderate', ur: 'درمیانی تکلیف' },
  { id: 'Severe — getting worse or hard to tolerate', en: 'Severe', ur: 'شدید تکلیف' },
];

const RED_FLAG_OPTIONS: Array<{ id: string; en: string; ur: string }> = [
  { id: 'Chest pain or pressure', en: 'Chest pain or pressure', ur: 'سینے میں درد یا دباؤ' },
  { id: 'Severe difficulty breathing', en: 'Severe trouble breathing', ur: 'سانس لینے میں شدید مشکل' },
  { id: 'Sudden weakness, numbness, or trouble speaking', en: 'Sudden numbness, weakness, or slurred speech', ur: 'اچانک کمزوری، سن ہونا یا بولنے میں دشواری' },
  { id: 'Heavy or uncontrolled bleeding', en: 'Heavy or uncontrolled bleeding', ur: 'زیادہ یا نہ رکنے والا خون' },
  { id: 'Confusion or fainting', en: 'Confusion or fainting', ur: 'غشی یا شدید الجھن' },
];

export default function SymptomAssessment({ onBookVisit, onGoHome }: SymptomAssessmentProps) {
  const [lang, setLang] = useState<UiLang>('en');
  const [selectedSymptoms, setSelectedSymptoms] = useState<string[]>([]);
  const [description, setDescription] = useState('');
  const [duration, setDuration] = useState('1–3 days');
  const [severity, setSeverity] = useState('Moderate — affecting daily comfort');
  const [redFlags, setRedFlags] = useState<string[]>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [assessment, setAssessment] = useState<AssessmentResponse | null>(null);

  const [followUpInput, setFollowUpInput] = useState('');
  const [followUpLoading, setFollowUpLoading] = useState(false);
  const [thread, setThread] = useState<FollowUpTurn[]>([]);

  const isUrdu = lang === 'ur';

  function toggleItem(list: string[], setList: (v: string[]) => void, value: string) {
    setList(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  }

  async function runAssessment(e: React.FormEvent) {
    e.preventDefault();
    if (!description.trim() && selectedSymptoms.length === 0) {
      setError(
        isUrdu
          ? 'براہ کرم کم از کم ایک علامت منتخب کریں یا اپنی تکلیف لکھیں/بولیں۔'
          : 'Please select at least one symptom or describe what you are experiencing.',
      );
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const resp = await fetch('/api/symptom-assessment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: lang,
          symptoms: selectedSymptoms,
          description: description.trim(),
          duration,
          severity,
          redFlags,
        }),
      });
      const data = (await resp.json()) as AssessmentResponse & { error?: string };
      if (!resp.ok) {
        setError(data.error || 'Could not complete symptom assessment.');
        setLoading(false);
        return;
      }
      setAssessment(data);
      setThread([]);
    } catch {
      setError('Could not connect to the symptom guidance service. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  async function sendFollowUp(questionText?: string) {
    const q = (questionText ?? followUpInput).trim();
    if (!q || followUpLoading || !assessment) return;

    setFollowUpLoading(true);
    setError(null);
    const nextThread: FollowUpTurn[] = [...thread, { role: 'user', text: q }];
    setThread(nextThread);
    if (!questionText) setFollowUpInput('');

    try {
      const resp = await fetch('/api/symptom-assessment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language: lang,
          symptoms: selectedSymptoms,
          description: description.trim(),
          duration,
          severity,
          redFlags,
          followUpQuestion: q,
          history: [
            { role: 'assistant', text: `${assessment.summary} ${assessment.answer}` },
            ...thread,
          ],
        }),
      });
      const data = (await resp.json()) as AssessmentResponse & { error?: string };
      if (!resp.ok) {
        setError(data.error || 'Could not get a response to your question.');
        setFollowUpLoading(false);
        return;
      }
      setThread([...nextThread, { role: 'assistant', text: data.answer }]);
      if (data.urgencyLevel === 'emergency') {
        setAssessment((prev) => (prev ? { ...prev, urgencyLevel: 'emergency', emergencyEscalation: data.emergencyEscalation } : prev));
      }
    } catch {
      setError('Could not connect to the symptom guidance service. Please try again.');
    } finally {
      setFollowUpLoading(false);
    }
  }

  function resetAssessment() {
    setAssessment(null);
    setThread([]);
    setFollowUpInput('');
    setError(null);
  }

  const urgencyBadge = (level: AssessmentResponse['urgencyLevel']) => {
    if (level === 'emergency') {
      return {
        cls: 'border-red-300 bg-red-50 text-red-900',
        badge: 'bg-red-600 text-white',
        label: isUrdu ? 'فوری ایمرجنسی توجہ درکار ہے' : 'Emergency — Seek Immediate Care',
      };
    }
    if (level === 'prompt') {
      return {
        cls: 'border-amber-200 bg-amber-50 text-amber-900',
        badge: 'bg-amber-600 text-white',
        label: isUrdu ? 'آج ہی ڈاکٹر یا نرس سے معائنہ کروائیں' : 'Prompt Clinical Evaluation Recommended',
      };
    }
    if (level === 'routine') {
      return {
        cls: 'border-teal-200 bg-teal-50 text-teal-900',
        badge: 'bg-teal-600 text-white',
        label: isUrdu ? 'معمول کے مطابق نرس یا ڈاکٹر سے مشورہ' : 'Routine Nurse or Doctor Visit Suggested',
      };
    }
    return {
      cls: 'border-sky-200 bg-sky-50 text-sky-900',
      badge: 'bg-sky-600 text-white',
      label: isUrdu ? 'گھر پر نگرانی اور عمومی احتیاط' : 'General Home Monitoring',
    };
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header & Language Toggle */}
      <div className="card">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" /> Guided Care Triage
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-900">
              {isUrdu ? 'علامات کی رہنمائی' : 'AI Symptom Assessment'}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {isUrdu
                ? 'اپنی علامات اور دورانیہ بتائیں اور اگلے محفوظ قدم کے بارے میں عمومی رہنمائی حاصل کریں۔'
                : 'Share your symptoms and how long they have lasted for general next-step guidance.'}
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 shrink-0">
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                lang === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Globe className="w-3.5 h-3.5" /> English
            </button>
            <button
              type="button"
              onClick={() => setLang('ur')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                lang === 'ur' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              اردو (Urdu)
            </button>
          </div>
        </div>

        <div
          dir={isUrdu ? 'rtl' : 'ltr'}
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
        >
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>
            {isUrdu
              ? 'اہم اطلاع: یہ سہولت صرف عمومی صحت کی رہنمائی کے لیے ہے — یہ حتمی تشخیص نہیں کرتی اور نہ ہی کوئی دوا یا خوراک تجویز کرتی ہے۔ سنگین علامات کی صورت میں فوراً 911 یا 1122 پر کال کریں۔'
              : 'Safety notice: This tool offers general next-step guidance only. It never makes medical diagnoses and never prescribes medicines or dosages. For life-threatening emergencies, call 911 immediately.'}
          </span>
        </div>
      </div>

      {error && (
        <div
          dir={isUrdu ? 'rtl' : 'ltr'}
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 text-red-500" />
          <span>{error}</span>
        </div>
      )}

      {!assessment ? (
        <form onSubmit={runAssessment} className="card space-y-6" dir={isUrdu ? 'rtl' : 'ltr'}>
          {/* 1. Symptom Quick Select */}
          <div>
            <p className="label">
              <Stethoscope className="w-4 h-4 text-teal-600" />
              {isUrdu ? '1. آپ کو کون سی علامات محسوس ہو رہی ہیں؟' : '1. Which symptoms are you experiencing?'}
            </p>
            <div className="flex flex-wrap gap-2 mt-2">
              {SYMPTOM_OPTIONS.map((opt) => {
                const active = selectedSymptoms.includes(opt.en);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleItem(selectedSymptoms, setSelectedSymptoms, opt.en)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? 'border-teal-600 bg-teal-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300 hover:bg-teal-50'
                    }`}
                  >
                    {isUrdu ? opt.ur : opt.en}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Describe Symptoms */}
          <div>
            <label htmlFor="symptom-desc" className="label">
              {isUrdu
                ? '2. اپنی علامات یا سوال کی تفصیل لکھیں'
                : '2. Describe your symptoms or ask a question'}
            </label>
            <textarea
              id="symptom-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              dir={isUrdu ? 'rtl' : 'ltr'}
              className="input min-h-28"
              placeholder={
                isUrdu
                  ? 'مثال: مجھے دو دن سے ہلکا بخار اور گلے میں خراش ہے...'
                  : 'Example: I have had a mild fever and body aches since yesterday evening...'
              }
            />
          </div>

          {/* 3. Duration & Severity */}
          <div className="grid sm:grid-cols-2 gap-5">
            <div>
              <p className="label">
                <Clock className="w-4 h-4 text-teal-600" />
                {isUrdu ? '3. یہ علامات کب سے ہیں؟' : '3. How long have you had these symptoms?'}
              </p>
              <div className="flex flex-wrap gap-2 mt-2">
                {DURATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDuration(opt.id)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                      duration === opt.id
                        ? 'border-teal-600 bg-teal-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300'
                    }`}
                  >
                    {isUrdu ? opt.ur : opt.en}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="label">
                <Activity className="w-4 h-4 text-teal-600" />
                {isUrdu ? '4. تکلیف کی شدت کتنی ہے؟' : '4. How severe does it feel?'}
              </p>
              <div className="flex flex-wrap gap-2 mt-2">
                {SEVERITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSeverity(opt.id)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                      severity === opt.id
                        ? 'border-teal-600 bg-teal-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300'
                    }`}
                  >
                    {isUrdu ? opt.ur : opt.en}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 5. Emergency Warning Signs Check */}
          <div className="rounded-xl border border-red-200 bg-red-50/60 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-red-900 mb-2">
              <Siren className="w-4 h-4 text-red-600" />
              {isUrdu
                ? '5. کیا ان میں سے کوئی ہنگامی علامت موجود ہے؟ (اگر ہو تو منتخب کریں)'
                : '5. Are any of these serious warning signs present? (Check if applicable)'}
            </p>
            <div className="grid sm:grid-cols-2 gap-2">
              {RED_FLAG_OPTIONS.map((opt) => {
                const checked = redFlags.includes(opt.id);
                return (
                  <label
                    key={opt.id}
                    className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'border-red-400 bg-red-100 text-red-950 font-medium'
                        : 'border-red-100 bg-white text-slate-700 hover:border-red-300'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleItem(redFlags, setRedFlags, opt.id)}
                      className="rounded border-red-300 text-red-600 focus:ring-red-500"
                    />
                    <span>{isUrdu ? opt.ur : opt.en}</span>
                  </label>
                );
              })}
            </div>

            {redFlags.length > 0 && (
              <div className="mt-3 rounded-lg bg-red-600 px-4 py-3 text-xs text-white flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  {isUrdu
                    ? 'سنگین علامت منتخب کی گئی ہے: براہ کرم فوراً 911 / 1122 پر کال کریں یا قریبی ایمرجنسی جائیں۔'
                    : 'Serious warning sign selected: Call 911 or go to the nearest emergency room right away.'}
                </span>
                <button
                  type="button"
                  onClick={onGoHome}
                  className="rounded-lg bg-white px-3 py-1 font-semibold text-red-700 hover:bg-red-50"
                >
                  {isUrdu ? 'ایمرجنسی الرٹ' : 'Open Emergency Alert'}
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <button type="submit" disabled={loading} className="btn-primary w-full sm:w-auto justify-center">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {loading
                ? (isUrdu ? 'جائزہ لیا جا رہا ہے…' : 'Reviewing symptoms…')
                : (isUrdu ? 'رہنمائی حاصل کریں' : 'Get next-step guidance')}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-6" dir={isUrdu ? 'rtl' : 'ltr'}>
          {/* Urgency & Guidance Card */}
          <div className={`card border-2 ${urgencyBadge(assessment.urgencyLevel).cls}`}>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${urgencyBadge(assessment.urgencyLevel).badge}`}>
                {assessment.urgencyLevel === 'emergency' ? <Siren className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                {urgencyBadge(assessment.urgencyLevel).label}
              </span>
              <button type="button" onClick={resetAssessment} className="btn-ghost text-xs">
                <RotateCcw className="w-3.5 h-3.5" />
                {isUrdu ? 'نیا جائزہ شروع کریں' : 'Start new assessment'}
              </button>
            </div>

            <p className="text-sm font-medium text-slate-900 mb-2">{assessment.summary}</p>
            <p className="text-sm leading-6 text-slate-700 whitespace-pre-line">{assessment.answer}</p>

            {assessment.guidanceSteps.length > 0 && (
              <div className="mt-5 rounded-xl bg-white/80 border border-slate-200 p-4">
                <p className="text-sm font-semibold text-slate-900 mb-2.5">
                  {isUrdu ? 'مناسب اگلے اقدامات' : 'Suggested next steps'}
                </p>
                <ul className="space-y-2">
                  {assessment.guidanceSteps.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-700">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-teal-100 text-xs font-semibold text-teal-800">
                        {idx + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button type="button" onClick={onBookVisit} className="btn-primary text-sm">
                <CalendarPlus className="w-4 h-4" />
                {isUrdu ? 'نرس کا وزٹ بک کریں' : 'Book a nurse visit'}
                <ArrowRight className="w-4 h-4" />
              </button>
              <span className="text-xs text-slate-500">
                {isUrdu ? `تجویز کردہ خدمت: ${assessment.recommendedService}` : `Suggested option: ${assessment.recommendedService}`}
              </span>
            </div>
          </div>

          {/* Emergency Escalation Card (always visible) */}
          <div className="card border-2 border-red-200 bg-red-50">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white">
                <Siren className="w-5 h-5" />
              </span>
              <div className="flex-1">
                <h2 className="text-base font-semibold text-red-900">
                  {isUrdu ? 'ایمرجنسی کی صورت میں فوری ہدایات' : 'When to seek emergency care immediately'}
                </h2>
                <p className="mt-1 text-sm text-red-800 leading-6">
                  {assessment.emergencyEscalation}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={onGoHome} className="btn-danger text-xs">
                    <Siren className="w-3.5 h-3.5" />
                    {isUrdu ? 'نرس کو ایمرجنسی الرٹ بھیجیں' : 'Send CareSync Emergency Alert'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Follow-up Questions */}
          <div className="card space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {isUrdu ? 'مزید سوال پوچھیں' : 'Ask a follow-up question'}
              </h3>
              <p className="text-xs text-slate-500">
                {isUrdu
                  ? 'آپ اردو یا انگریزی میں اپنا سوال نیچے لکھ سکتے ہیں۔'
                  : 'Ask any follow-up questions about next steps in English or Urdu.'}
              </p>
            </div>

            {assessment.clarifyingQuestions.length > 0 && thread.length === 0 && (
              <div className="flex flex-wrap gap-2">
                {assessment.clarifyingQuestions.map((q, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => sendFollowUp(q)}
                    disabled={followUpLoading}
                    className="rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100 text-start"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}

            {thread.length > 0 && (
              <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                {thread.map((turn, idx) => (
                  <div
                    key={idx}
                    className={`rounded-xl px-4 py-3 text-sm leading-6 ${
                      turn.role === 'user'
                        ? 'bg-teal-600 text-white ms-8'
                        : 'bg-slate-50 border border-slate-200 text-slate-800 me-8'
                    }`}
                  >
                    <p className="text-[11px] font-semibold uppercase tracking-wide opacity-75 mb-1">
                      {turn.role === 'user'
                        ? (isUrdu ? 'آپ' : 'You')
                        : (isUrdu ? 'کیئرسنک رہنمائی' : 'CareSync Guidance')}
                    </p>
                    <p className="whitespace-pre-line">{turn.text}</p>
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendFollowUp();
              }}
              className="flex gap-2"
            >
              <input
                value={followUpInput}
                onChange={(e) => setFollowUpInput(e.target.value)}
                dir={isUrdu ? 'rtl' : 'ltr'}
                className="input flex-1"
                placeholder={
                  isUrdu
                    ? 'اپنا سوال یہاں لکھیں…'
                    : 'Type your follow-up question…'
                }
              />
              <button type="submit" disabled={followUpLoading || !followUpInput.trim()} className="btn-primary shrink-0">
                {followUpLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span className="hidden sm:inline">{isUrdu ? 'بھیجیں' : 'Ask'}</span>
              </button>
            </form>

            <p className="text-xs text-slate-400 pt-1 border-t border-slate-100">
              {assessment.disclaimer}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
