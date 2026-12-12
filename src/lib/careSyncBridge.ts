import type {
  EmailEventType,
  EmailNotificationRecord,
  SharedMedicalDocument,
} from '@/lib/types';

const NOTIF_STORAGE_KEY = 'caresync-email-notifications-v1';
const DOCS_STORAGE_KEY = 'caresync-medical-documents-v1';

export function formatAppointmentRef(bookingRequestId: string): string {
  return `CS-${bookingRequestId.slice(0, 8).toUpperCase()}`;
}

export function getStoredNotifications(): EmailNotificationRecord[] {
  try {
    const raw = localStorage.getItem(NOTIF_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as EmailNotificationRecord[]) : [];
  } catch {
    return [];
  }
}

export function getNotificationsForBooking(bookingRequestId: string): EmailNotificationRecord[] {
  return getStoredNotifications().filter((n) => n.bookingRequestId === bookingRequestId);
}

function appendStoredNotifications(items: EmailNotificationRecord[]) {
  if (items.length === 0) return;
  try {
    const existing = getStoredNotifications();
    const seenIds = new Set(existing.map((e) => e.id));
    const merged = [...items.filter((i) => !seenIds.has(i.id)), ...existing].slice(0, 120);
    localStorage.setItem(NOTIF_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors
  }
}

export async function triggerAppointmentEmails(params: {
  idempotencyKey: string;
  bookingRequestId: string;
  eventType: EmailEventType;
  patientName: string;
  patientEmail?: string | null;
  nurseName: string;
  nurseEmail?: string | null;
  serviceName: string;
  visitDate: string;
  visitTime: string;
  locationAddress: string;
  instructions?: string | null;
  statusLabel?: string;
  reason?: string | null;
}): Promise<{ duplicate: boolean; results: EmailNotificationRecord[]; error?: string }> {
  const appointmentRef = formatAppointmentRef(params.bookingRequestId);
  try {
    const resp = await fetch('/api/notifications/appointment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...params,
        appointmentRef,
      }),
    });

    const data = (await resp.json().catch(() => ({}))) as {
      duplicate?: boolean;
      results?: EmailNotificationRecord[];
      error?: string;
    };

    if (!resp.ok) {
      return {
        duplicate: false,
        results: [],
        error: data.error || 'Could not reach email notification service.',
      };
    }

    const results = Array.isArray(data.results) ? data.results : [];
    if (!data.duplicate && results.length > 0) {
      appendStoredNotifications(results);
    }
    return {
      duplicate: Boolean(data.duplicate),
      results,
    };
  } catch (err) {
    return {
      duplicate: false,
      results: [],
      error: err instanceof Error ? err.message : 'Email notification request failed.',
    };
  }
}

export function getAllMedicalDocuments(): SharedMedicalDocument[] {
  try {
    const raw = localStorage.getItem(DOCS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SharedMedicalDocument[]) : [];
  } catch {
    return [];
  }
}

export function getPatientMedicalDocuments(userId: string): SharedMedicalDocument[] {
  return getAllMedicalDocuments().filter((doc) => doc.patientUserId === userId);
}

export function getConsentedMedicalDocuments(): SharedMedicalDocument[] {
  return getAllMedicalDocuments().filter((doc) => doc.shareWithAssignedNurse);
}

export function upsertMedicalDocument(doc: SharedMedicalDocument): void {
  try {
    const all = getAllMedicalDocuments();
    const idx = all.findIndex((item) => item.id === doc.id);
    const next = idx >= 0
      ? all.map((item) => (item.id === doc.id ? doc : item))
      : [doc, ...all];
    localStorage.setItem(DOCS_STORAGE_KEY, JSON.stringify(next.slice(0, 30)));
  } catch {
    // Ignore storage quota errors
  }
}

export function deleteMedicalDocument(userId: string, docId: string): SharedMedicalDocument[] {
  const next = getAllMedicalDocuments().filter(
    (doc) => !(doc.id === docId && doc.patientUserId === userId),
  );
  try {
    localStorage.setItem(DOCS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next.filter((doc) => doc.patientUserId === userId);
}
