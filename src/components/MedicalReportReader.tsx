import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, Bell, BellOff, Calendar, CalendarPlus, Check, CheckCircle2,
  ClipboardCheck, Copy, Edit3, FileImage, FileSearch, FileText, FlaskConical,
  HelpCircle, Loader2, Lock, MessageSquareHeart, Pill, Plus, Save, ShieldAlert,
  ShieldCheck, Sparkles, Stethoscope, Trash2, UploadCloud, X,
} from 'lucide-react';
import {
  deleteMedicalDocument,
  getPatientMedicalDocuments,
  upsertMedicalDocument,
} from '@/lib/careSyncBridge';
import type {
  BookingPrefill,
  ExtractedMedicine,
  SharedMedicalDocument,
} from '@/lib/types';

interface MedicalReportReaderProps {
  userId: string;
  userEmail: string;
  onBookVisit: (prefill?: BookingPrefill) => void;
  onOpenChat: () => void;
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set(['pdf', 'jpg', 'jpeg', 'png']);

function resolveMimeType(file: File): string | null {
  const mime = file.type.toLowerCase();
  if (mime === 'application/pdf' || mime === 'image/jpeg' || mime === 'image/png') {
    return mime;
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  return null;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

export default function MedicalReportReader({
  userId,
  userEmail,
  onBookVisit,
  onOpenChat,
}: MedicalReportReaderProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedMime, setSelectedMime] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<SharedMedicalDocument[]>(() =>
    getPatientMedicalDocuments(userId),
  );
  const [result, setResult] = useState<SharedMedicalDocument | null>(() =>
    getPatientMedicalDocuments(userId)[0] ?? null,
  );

  const [showOcrText, setShowOcrText] = useState(false);
  const [copiedOcr, setCopiedOcr] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draftSummary, setDraftSummary] = useState('');
  const [draftMedicines, setDraftMedicines] = useState<ExtractedMedicine[]>([]);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const docs = getPatientMedicalDocuments(userId);
    setHistory(docs);
    setResult(docs[0] ?? null);
    setEditing(false);
  }, [userId]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function persistDoc(doc: SharedMedicalDocument) {
    upsertMedicalDocument(doc);
    const updated = getPatientMedicalDocuments(userId);
    setHistory(updated);
    setResult(doc);
  }

  function handleFileSelected(file: File | undefined | null) {
    setError(null);
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const mime = resolveMimeType(file);
    if (!mime || (ext && !ALLOWED_EXTENSIONS.has(ext))) {
      setError('Unsupported file format. Please upload a PDF, JPG, JPEG, or PNG medical document.');
      return;
    }

    if (file.size === 0) {
      setError('The selected file appears to be empty.');
      return;
    }

    if (file.size > MAX_FILE_BYTES) {
      setError(`File is too large (${formatBytes(file.size)}). Maximum allowed size is 10 MB.`);
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);

    setSelectedFile(file);
    setSelectedMime(mime);
    if (mime.startsWith('image/')) {
      setPreviewUrl(URL.createObjectURL(file));
    } else {
      setPreviewUrl(null);
    }
  }

  function clearSelectedFile() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setSelectedMime(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function analyzeDocument() {
    if (!selectedFile || !selectedMime || analyzing) return;
    setAnalyzing(true);
    setError(null);
    setSavedFeedback(null);

    try {
      const dataBase64 = await fileToBase64(selectedFile);
      const resp = await fetch('/api/read-medical-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: selectedFile.name,
          mimeType: selectedMime,
          dataBase64,
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as Partial<SharedMedicalDocument> & {
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Could not analyze the uploaded document.');
      }

      const rawMeds = Array.isArray(data.medicines) ? data.medicines : [];
      const analyzed: SharedMedicalDocument = {
        id: `doc-${Date.now()}`,
        patientUserId: userId,
        patientEmail: userEmail,
        fileName: data.fileName || selectedFile.name,
        mimeType: data.mimeType || selectedMime,
        analyzedAt: data.analyzedAt || new Date().toISOString(),
        documentType: data.documentType || 'Medical Document',
        documentDate: data.documentDate || 'Not specified',
        doctorName: data.doctorName || 'Not specified',
        facilityName: data.facilityName || 'Not specified',
        followUpDate: typeof data.followUpDate === 'string' ? data.followUpDate : '',
        followUpNote: data.followUpNote || 'Not specified',
        suggestedService: typeof data.suggestedService === 'string' ? data.suggestedService : '',
        visitBrief: typeof data.visitBrief === 'string' ? data.visitBrief : '',
        extractedText: data.extractedText || '',
        plainSummary: data.plainSummary || '',
        terminologyExplained: Array.isArray(data.terminologyExplained) ? data.terminologyExplained : [],
        medicines: rawMeds.map((m) => ({
          ...m,
          reminderEnabled: false,
          reminderTime: '08:00',
        })),
        testsAndFindings: Array.isArray(data.testsAndFindings) ? data.testsAndFindings : [],
        doctorInstructions: Array.isArray(data.doctorInstructions) ? data.doctorInstructions : [],
        uncertainItems: Array.isArray(data.uncertainItems) ? data.uncertainItems : [],
        safetyNote:
          data.safetyNote ||
          'Always verify medication names, dosages, and uncertain items against the original prescription with your doctor or pharmacist.',
        shareWithAssignedNurse: false,
      };

      persistDoc(analyzed);
      setShowOcrText(false);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong while reading the document.');
    } finally {
      setAnalyzing(false);
    }
  }

  async function copyExtractedText() {
    if (!result?.extractedText) return;
    try {
      await navigator.clipboard.writeText(result.extractedText);
      setCopiedOcr(true);
      setTimeout(() => setCopiedOcr(false), 2000);
    } catch {
      // Clipboard unavailable in restricted context
    }
  }

  function removeHistoryItem(id: string) {
    const remaining = deleteMedicalDocument(userId, id);
    setHistory(remaining);
    if (result?.id === id) {
      setResult(remaining[0] ?? null);
      setEditing(false);
    }
  }

  function startEditing() {
    if (!result) return;
    setDraftSummary(result.plainSummary);
    setDraftMedicines(result.medicines.map((m) => ({ ...m })));
    setEditing(true);
    setSavedFeedback(null);
  }

  function saveEdits() {
    if (!result) return;
    const cleanedMeds = draftMedicines
      .map((m) => ({
        ...m,
        name: m.name.trim(),
        dosage: m.dosage.trim() || 'Not specified',
        frequency: m.frequency.trim() || 'Not specified',
        duration: m.duration.trim() || 'Not specified',
        instructions: m.instructions.trim() || 'Follow prescription label',
      }))
      .filter((m) => m.name.length > 0);

    const updated: SharedMedicalDocument = {
      ...result,
      plainSummary: draftSummary.trim() || result.plainSummary,
      medicines: cleanedMeds,
    };
    persistDoc(updated);
    setEditing(false);
    setSavedFeedback('Your review and corrections have been saved.');
  }

  function toggleMedicineReminder(index: number) {
    if (!result) return;
    const nextMeds = result.medicines.map((m, idx) =>
      idx === index
        ? {
            ...m,
            reminderEnabled: !m.reminderEnabled,
            reminderTime: m.reminderTime || '08:00',
          }
        : m,
    );
    persistDoc({ ...result, medicines: nextMeds });
  }

  function updateMedicineReminderTime(index: number, time: string) {
    if (!result) return;
    const nextMeds = result.medicines.map((m, idx) =>
      idx === index ? { ...m, reminderTime: time, reminderEnabled: true } : m,
    );
    persistDoc({ ...result, medicines: nextMeds });
  }

  function toggleShareConsent() {
    if (!result) return;
    const next = { ...result, shareWithAssignedNurse: !result.shareWithAssignedNurse };
    persistDoc(next);
    setSavedFeedback(
      next.shareWithAssignedNurse
        ? 'Your assigned care team can now view this document securely inside the CareSync dashboard.'
        : 'Document access revoked — it remains private to your account.',
    );
  }

  const activeReminderCount = result?.medicines.filter((m) => m.reminderEnabled).length ?? 0;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header Card */}
      <div className="card">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-sm">
              <FileSearch className="w-6 h-6" />
            </span>
            <div>
              <p className="eyebrow">OCR, Reminders &amp; Care Booking</p>
              <h1 className="text-2xl font-semibold text-slate-900 leading-tight">
                AI Prescription &amp; Medical Report Reader
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Upload a prescription or medical report (PDF, JPG, JPEG, or PNG) to extract OCR text, review &amp; correct medicines, organize daily reminders, detect follow-up dates, and book a homecare nurse visit.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button type="button" onClick={onOpenChat} className="btn-ghost text-xs">
              <MessageSquareHeart className="w-3.5 h-3.5" /> Ask Care Chat
            </button>
            <button
              type="button"
              onClick={() =>
                onBookVisit(
                  result
                    ? {
                        serviceName: result.suggestedService || undefined,
                        preferredDate: result.followUpDate || undefined,
                        notes: result.visitBrief || undefined,
                      }
                    : undefined,
                )
              }
              className="btn-primary text-xs"
            >
              <CalendarPlus className="w-3.5 h-3.5" /> Book Homecare Visit
            </button>
          </div>
        </div>
      </div>

      {/* Upload Dropzone Card */}
      <div className="card space-y-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setDragActive(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            handleFileSelected(e.dataTransfer.files?.[0]);
          }}
          className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition-colors ${
            dragActive
              ? 'border-teal-500 bg-teal-50/70'
              : 'border-slate-300 bg-slate-50/60 hover:border-teal-400'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            onChange={(e) => handleFileSelected(e.target.files?.[0])}
            className="hidden"
          />
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-100 text-teal-700">
            <UploadCloud className="w-6 h-6" />
          </div>
          <p className="mt-3 text-base font-semibold text-slate-900">
            Drag and drop your prescription or medical report here
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Supports scanned documents &amp; photos in PDF, JPG, JPEG, or PNG format (up to 10 MB)
          </p>
          <div className="mt-4">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={analyzing}
              className="btn-secondary"
            >
              <FileImage className="w-4 h-4" /> Choose file from device
            </button>
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <AlertTriangle className="w-5 h-5 shrink-0 text-red-500 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {savedFeedback && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-800">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" />
              {savedFeedback}
            </span>
            <button
              type="button"
              onClick={() => setSavedFeedback(null)}
              className="text-xs underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {selectedFile && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-3.5 min-w-0">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Selected medical document preview"
                  className="h-16 w-16 shrink-0 rounded-xl object-cover border border-slate-200"
                />
              ) : (
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700 border border-teal-100">
                  <FileText className="w-7 h-7" />
                </span>
              )}
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 truncate">{selectedFile.name}</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedMime === 'application/pdf' ? 'PDF Document' : 'Image Document'} &middot; {formatBytes(selectedFile.size)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={clearSelectedFile}
                disabled={analyzing}
                className="btn-ghost text-xs"
              >
                <X className="w-4 h-4" /> Remove
              </button>
              <button
                type="button"
                onClick={analyzeDocument}
                disabled={analyzing}
                className="btn-primary"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Extracting &amp; Summarizing…
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" /> Read &amp; Summarize
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {history.length > 0 && (
          <div className="pt-2 border-t border-slate-100">
            <p className="text-xs font-medium text-slate-500 mb-2">Your saved medical documents</p>
            <div className="flex flex-wrap gap-2">
              {history.map((item) => {
                const active = result?.id === item.id;
                return (
                  <div
                    key={item.id}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs transition-colors ${
                      active
                        ? 'border-teal-400 bg-teal-50 text-teal-900 font-medium'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-teal-300'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setResult(item);
                        setShowOcrText(false);
                        setEditing(false);
                        setSavedFeedback(null);
                      }}
                      className="truncate max-w-[180px]"
                    >
                      {item.fileName}
                    </button>
                    {item.shareWithAssignedNurse && (
                      <span title="Shared with assigned care team">
                        <ShieldCheck className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeHistoryItem(item.id)}
                      aria-label={`Remove ${item.fileName}`}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Analysis Output */}
      {result && (
        <div className="space-y-6">
          {/* Follow-Up & Care Booking Banner */}
          <div className="card border-teal-200 bg-gradient-to-br from-white to-teal-50/60">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="eyebrow">Connected Care Workflow</p>
                <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <CalendarPlus className="w-5 h-5 text-teal-600" />
                  {result.suggestedService
                    ? `Recommended Homecare Service: ${result.suggestedService}`
                    : 'Ready to Schedule a Home Nurse Visit?'}
                </h2>
                <p className="text-sm text-slate-600">
                  {result.followUpDate
                    ? `Follow-up date identified: ${result.followUpDate}`
                    : result.followUpNote && result.followUpNote !== 'Not specified'
                      ? `Follow-up note: ${result.followUpNote}`
                      : 'Book a qualified nurse visit and automatically notify both you and your assigned nurse.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onBookVisit({
                    serviceName: result.suggestedService || undefined,
                    preferredDate: result.followUpDate || undefined,
                    notes: result.visitBrief || undefined,
                  })
                }
                className="btn-primary shrink-0"
              >
                <CalendarPlus className="w-4 h-4" />
                Book Homecare Visit
              </button>
            </div>

            {/* Privacy Consent Toggle */}
            <div className="mt-4 pt-4 border-t border-teal-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-slate-600">
                <Lock className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-slate-900">Document Privacy:</strong> Prescriptions and reports are never attached to nurse notification emails. You control whether your assigned nurse can view this summary inside the authenticated CareSync dashboard.
                </span>
              </div>
              <button
                type="button"
                onClick={toggleShareConsent}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors shrink-0 ${
                  result.shareWithAssignedNurse
                    ? 'border-teal-500 bg-teal-600 text-white hover:bg-teal-700'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-teal-400'
                }`}
              >
                {result.shareWithAssignedNurse ? (
                  <>
                    <ShieldCheck className="w-4 h-4" /> Shared with Care Team
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" /> Private (Share with Nurse)
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Document Overview & Plain Summary */}
          <div className="card space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 border border-teal-200">
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                  {result.documentType}
                </span>
                <h2 className="mt-2 text-lg font-semibold text-slate-900">{result.fileName}</h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!editing ? (
                  <button
                    type="button"
                    onClick={startEditing}
                    className="btn-secondary text-xs"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Review &amp; Correct
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="btn-ghost text-xs"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={saveEdits}
                      className="btn-primary text-xs"
                    >
                      <Save className="w-3.5 h-3.5" /> Save Corrections
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setShowOcrText((v) => !v)}
                  className="btn-ghost text-xs border border-slate-200"
                >
                  <FileText className="w-4 h-4" />
                  {showOcrText ? 'Hide OCR Text' : 'View OCR Text'}
                </button>
              </div>
            </div>

            {/* Metadata strip */}
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
                <p className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-teal-600" /> Document Date
                </p>
                <p className="mt-1 text-sm font-medium text-slate-900">{result.documentDate}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
                <p className="text-xs text-slate-500 flex items-center gap-1.5">
                  <Stethoscope className="w-3.5 h-3.5 text-teal-600" /> Doctor / Clinician
                </p>
                <p className="mt-1 text-sm font-medium text-slate-900">{result.doctorName}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
                <p className="text-xs text-slate-500 flex items-center gap-1.5">
                  <FileSearch className="w-3.5 h-3.5 text-teal-600" /> Clinic / Laboratory
                </p>
                <p className="mt-1 text-sm font-medium text-slate-900">{result.facilityName}</p>
              </div>
            </div>

            {/* Plain-Language Summary */}
            <div className="rounded-2xl border border-teal-100 bg-teal-50/50 p-4 sm:p-5">
              <h3 className="text-sm font-semibold text-teal-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-teal-600" /> Plain-Language AI Summary
              </h3>
              {editing ? (
                <textarea
                  value={draftSummary}
                  onChange={(e) => setDraftSummary(e.target.value)}
                  rows={4}
                  className="input mt-2 bg-white"
                />
              ) : (
                <p className="mt-2 text-sm leading-6 text-slate-700 whitespace-pre-line">
                  {result.plainSummary || 'No summary could be generated from this document.'}
                </p>
              )}
            </div>

            {/* Extracted OCR Text Viewer */}
            {showOcrText && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-teal-600" /> Extracted OCR Text
                  </h3>
                  <button
                    type="button"
                    onClick={copyExtractedText}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    {copiedOcr ? <Check className="w-3.5 h-3.5 text-teal-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedOcr ? 'Copied' : 'Copy text'}
                  </button>
                </div>
                <pre className="max-h-72 overflow-auto rounded-xl border border-slate-200 bg-white p-3.5 text-xs leading-5 text-slate-700 whitespace-pre-wrap font-mono">
                  {result.extractedText || 'No readable text was detected in this document.'}
                </pre>
              </div>
            )}
          </div>

          {/* Uncertain / Unreadable Items Warning */}
          {result.uncertainItems.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
              <h3 className="text-sm font-semibold text-amber-900 flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-amber-600 shrink-0" />
                Uncertain or Unclear Details (Not Guessed)
              </h3>
              <p className="mt-1 text-xs text-amber-800">
                The following parts of your document were blurry, handwritten, or partially cut off. Please confirm them directly on the original paper or with your doctor or pharmacist:
              </p>
              <ul className="mt-2.5 list-disc ps-5 space-y-1 text-sm text-amber-900">
                {result.uncertainItems.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Structured Medicine Table & Reminders */}
          <div className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                  <Pill className="w-5 h-5 text-teal-600" /> Extracted Medicines (
                  {editing ? draftMedicines.length : result.medicines.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Review extracted dosages, make corrections if needed, and organize daily medicine reminders.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!editing && activeReminderCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 border border-teal-200 px-3 py-1 text-xs font-medium text-teal-800">
                    <Bell className="w-3.5 h-3.5 text-teal-600" />
                    {activeReminderCount} reminder{activeReminderCount === 1 ? '' : 's'} active
                  </span>
                )}
                {editing && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraftMedicines((prev) => [
                        ...prev,
                        {
                          name: '',
                          dosage: '',
                          frequency: '',
                          duration: '',
                          instructions: '',
                          clarity: 'clear',
                          reminderEnabled: false,
                          reminderTime: '08:00',
                        },
                      ])
                    }
                    className="btn-secondary text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add medicine
                  </button>
                )}
              </div>
            </div>

            {(editing ? draftMedicines : result.medicines).length === 0 ? (
              <p className="text-sm text-slate-500 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                No prescription medicines were detected in this document.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Medicine Name</th>
                      <th className="px-4 py-3">Dosage</th>
                      <th className="px-4 py-3">Frequency</th>
                      <th className="px-4 py-3">Duration</th>
                      <th className="px-4 py-3">Instructions</th>
                      <th className="px-4 py-3">{editing ? 'Actions' : 'Reminder'}</th>
                      <th className="px-4 py-3">Clarity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {editing
                      ? draftMedicines.map((med, idx) => (
                          <tr key={idx} className="align-top">
                            <td className="px-3 py-2.5">
                              <input
                                value={med.name}
                                onChange={(e) =>
                                  setDraftMedicines((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, name: e.target.value } : row)),
                                  )
                                }
                                placeholder="Medicine name"
                                className="input !py-1.5 text-xs min-w-[130px]"
                              />
                            </td>
                            <td className="px-3 py-2.5">
                              <input
                                value={med.dosage}
                                onChange={(e) =>
                                  setDraftMedicines((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, dosage: e.target.value } : row)),
                                  )
                                }
                                placeholder="e.g. 500 mg"
                                className="input !py-1.5 text-xs min-w-[95px]"
                              />
                            </td>
                            <td className="px-3 py-2.5">
                              <input
                                value={med.frequency}
                                onChange={(e) =>
                                  setDraftMedicines((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, frequency: e.target.value } : row)),
                                  )
                                }
                                placeholder="e.g. Twice daily"
                                className="input !py-1.5 text-xs min-w-[110px]"
                              />
                            </td>
                            <td className="px-3 py-2.5">
                              <input
                                value={med.duration}
                                onChange={(e) =>
                                  setDraftMedicines((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, duration: e.target.value } : row)),
                                  )
                                }
                                placeholder="e.g. 7 days"
                                className="input !py-1.5 text-xs min-w-[90px]"
                              />
                            </td>
                            <td className="px-3 py-2.5">
                              <input
                                value={med.instructions}
                                onChange={(e) =>
                                  setDraftMedicines((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, instructions: e.target.value } : row)),
                                  )
                                }
                                placeholder="After meals"
                                className="input !py-1.5 text-xs min-w-[140px]"
                              />
                            </td>
                            <td className="px-3 py-2.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftMedicines((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="btn-ghost !px-2 !py-1 text-xs text-red-600"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                            <td className="px-3 py-2.5">
                              <select
                                value={med.clarity}
                                onChange={(e) =>
                                  setDraftMedicines((prev) =>
                                    prev.map((row, i) =>
                                      i === idx
                                        ? { ...row, clarity: e.target.value as 'clear' | 'uncertain' }
                                        : row,
                                    ),
                                  )
                                }
                                className="input !py-1.5 text-xs"
                              >
                                <option value="clear">Clear</option>
                                <option value="uncertain">Verify</option>
                              </select>
                            </td>
                          </tr>
                        ))
                      : result.medicines.map((med, idx) => (
                          <tr key={idx} className="align-top">
                            <td className="px-4 py-3 font-semibold text-slate-900">{med.name}</td>
                            <td className="px-4 py-3 text-slate-700">{med.dosage}</td>
                            <td className="px-4 py-3 text-slate-700">{med.frequency}</td>
                            <td className="px-4 py-3 text-slate-700">{med.duration}</td>
                            <td className="px-4 py-3 text-slate-600">
                              <span>{med.instructions}</span>
                              {med.uncertaintyNote && (
                                <span className="mt-1 block text-xs text-amber-700">
                                  Note: {med.uncertaintyNote}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => toggleMedicineReminder(idx)}
                                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                                    med.reminderEnabled
                                      ? 'border-teal-400 bg-teal-50 text-teal-800'
                                      : 'border-slate-200 bg-white text-slate-600 hover:border-teal-300'
                                  }`}
                                >
                                  {med.reminderEnabled ? (
                                    <Bell className="w-3.5 h-3.5 text-teal-600" />
                                  ) : (
                                    <BellOff className="w-3.5 h-3.5 text-slate-400" />
                                  )}
                                  {med.reminderEnabled ? 'On' : 'Set'}
                                </button>
                                {med.reminderEnabled && (
                                  <input
                                    type="time"
                                    value={med.reminderTime || '08:00'}
                                    onChange={(e) => updateMedicineReminderTime(idx, e.target.value)}
                                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800"
                                  />
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              {med.clarity === 'uncertain' ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                                  <HelpCircle className="w-3 h-3" /> Verify
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-xs font-medium text-teal-800">
                                  <CheckCircle2 className="w-3 h-3" /> Clear
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Tests & Findings + Doctor Instructions */}
          {(result.testsAndFindings.length > 0 || result.doctorInstructions.length > 0) && (
            <div className="grid gap-6 lg:grid-cols-2">
              {result.testsAndFindings.length > 0 && (
                <div className="card space-y-3">
                  <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                    <FlaskConical className="w-5 h-5 text-teal-600" /> Lab Tests &amp; Findings
                  </h3>
                  <div className="space-y-3">
                    {result.testsAndFindings.map((test, idx) => (
                      <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-semibold text-sm text-slate-900">{test.testName}</span>
                          <span className="text-sm font-medium text-teal-800">{test.result}</span>
                        </div>
                        {(test.referenceRange || test.date) && (
                          <p className="mt-1 text-xs text-slate-500">
                            {test.referenceRange ? `Reference: ${test.referenceRange}` : ''}
                            {test.referenceRange && test.date ? ' · ' : ''}
                            {test.date ? `Date: ${test.date}` : ''}
                          </p>
                        )}
                        <p className="mt-1.5 text-xs leading-5 text-slate-600">{test.plainNote}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {result.doctorInstructions.length > 0 && (
                <div className="card space-y-3">
                  <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                    <ClipboardCheck className="w-5 h-5 text-teal-600" /> Doctor Instructions
                  </h3>
                  <ul className="space-y-2">
                    {result.doctorInstructions.map((instr, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-700"
                      >
                        <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                        <span>{instr}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Medical Terms Explained */}
          {result.terminologyExplained.length > 0 && (
            <div className="card space-y-3">
              <h3 className="text-base font-semibold text-slate-900 flex items-center gap-2">
                <FileSearch className="w-5 h-5 text-teal-600" /> Medical Terms in Plain Language
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {result.terminologyExplained.map((item, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                    <p className="text-sm font-semibold text-slate-900">{item.term}</p>
                    <p className="mt-1 text-xs leading-5 text-slate-600">{item.explanation}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Safety Disclaimer */}
          <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 text-xs text-slate-600">
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="leading-5">{result.safetyNote}</p>
          </div>
        </div>
      )}
    </div>
  );
}
