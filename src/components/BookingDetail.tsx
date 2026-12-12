import { useState } from 'react';
import {
  CheckCircle2, Stethoscope, CalendarCheck, MapPin, User, Info, Loader2, Ban, X,
  Mail, Hash, ChevronDown, ChevronUp, AlertTriangle,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatDate, formatTime } from '@/lib/format';
import { formatAppointmentRef, triggerAppointmentEmails } from '@/lib/careSyncBridge';
import type { BookingRequest, EmailNotificationRecord, Service } from '@/lib/types';

export default function BookingDetail({
  request,
  service,
  nurseName,
  nurseEmail,
  userEmail,
  notifications = [],
  onDone,
}: {
  request: BookingRequest;
  service: Service | null;
  nurseName: string;
  nurseEmail?: string | null;
  userEmail?: string;
  notifications?: EmailNotificationRecord[];
  onDone: () => void;
}) {
  const when = request.scheduled_start
    ? `${formatDate(request.scheduled_start)} · ${formatTime(request.scheduled_start)}–${formatTime(request.scheduled_end ?? request.scheduled_start)}`
    : `${formatDate(request.preferred_date)} · ${request.preferred_start.slice(0, 5)}–${request.preferred_end.slice(0, 5)}`;

  const appointmentRef = formatAppointmentRef(request.id);
  const [cancelSaving, setCancelSaving] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [expandedNotifId, setExpandedNotifId] = useState<string | null>(null);

  async function cancelBooking() {
    setCancelSaving(true);
    const { data, error } = await supabase.rpc('patient_cancel_booking', { p_request_id: request.id });
    setCancelSaving(false);
    setConfirmCancel(false);
    const res = Array.isArray(data) && data.length ? data[0] : null;
    if (error || res?.status !== 'ok') return;

    await triggerAppointmentEmails({
      idempotencyKey: `${request.id}:cancelled:${Date.now()}`,
      bookingRequestId: request.id,
      eventType: 'cancelled',
      patientName: request.patient_name,
      patientEmail: userEmail || request.patient_email || null,
      nurseName,
      nurseEmail: nurseEmail || null,
      serviceName: service?.name ?? 'Home visit',
      visitDate: formatDate(request.scheduled_start ?? request.preferred_date),
      visitTime: request.scheduled_start
        ? `${formatTime(request.scheduled_start)}–${formatTime(request.scheduled_end ?? request.scheduled_start)}`
        : `${request.preferred_start.slice(0, 5)}–${request.preferred_end.slice(0, 5)}`,
      locationAddress: request.address ?? request.location,
      reason: 'Cancelled by patient from confirmation screen.',
    });

    onDone();
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="card text-center py-10">
        <div className="w-16 h-16 rounded-full bg-teal-100 flex items-center justify-center mx-auto mb-5">
          <CheckCircle2 className="w-9 h-9 text-teal-600" />
        </div>
        <h2 className="text-2xl font-semibold text-slate-900 mb-1">Booking confirmed</h2>
        <p className="text-sm text-slate-500 mb-8">
          Reference <span className="font-semibold text-teal-800">{appointmentRef}</span> &middot; Automated email notifications were processed for you and your nurse.
        </p>

        <div className="text-left rounded-xl border border-slate-200 divide-y divide-slate-100">
          <div className="flex items-center gap-3 px-4 py-3">
            <Hash className="w-4 h-4 text-teal-600 shrink-0" />
            <div>
              <p className="text-xs text-slate-400 uppercase tracking-wide">Appointment Reference</p>
              <p className="font-medium text-slate-900">{appointmentRef}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 px-4 py-3">
            <Stethoscope className="w-4 h-4 text-teal-600 shrink-0" />
            <div>
              <p className="text-xs text-slate-400 uppercase tracking-wide">Service</p>
              <p className="font-medium text-slate-900">{service?.name ?? 'Home visit'}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 px-4 py-3">
            <CalendarCheck className="w-4 h-4 text-teal-600 shrink-0" />
            <div>
              <p className="text-xs text-slate-400 uppercase tracking-wide">When</p>
              <p className="font-medium text-slate-900">{when}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 px-4 py-3">
            <User className="w-4 h-4 text-teal-600 shrink-0" />
            <div>
              <p className="text-xs text-slate-400 uppercase tracking-wide">Nurse</p>
              <p className="font-medium text-slate-900">{nurseName}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 px-4 py-3">
            <MapPin className="w-4 h-4 text-teal-600 shrink-0" />
            <div>
              <p className="text-xs text-slate-400 uppercase tracking-wide">Address</p>
              <p className="font-medium text-slate-900">{request.address ?? '—'}</p>
            </div>
          </div>
          {request.notes && (
            <div className="flex items-center gap-3 px-4 py-3">
              <Info className="w-4 h-4 text-teal-600 shrink-0" />
              <div>
                <p className="text-xs text-slate-400 uppercase tracking-wide">Notes</p>
                <p className="font-medium text-slate-900">{request.notes}</p>
              </div>
            </div>
          )}
        </div>

        {/* Email Notification Status */}
        {notifications.length > 0 && (
          <div className="mt-6 text-left rounded-xl border border-teal-100 bg-teal-50/50 p-4 space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-teal-900 flex items-center gap-1.5">
              <Mail className="w-4 h-4 text-teal-600" /> Email Notification Status
            </p>
            {notifications.map((n) => {
              const isOpen = expandedNotifId === n.id;
              return (
                <div key={n.id} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-slate-900 capitalize">{n.recipientRole} Email</span>{' '}
                      <span className="text-slate-500">({n.recipientEmail})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {n.status === 'failed' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 border border-red-200 px-2.5 py-0.5 font-medium text-red-700">
                          <AlertTriangle className="w-3 h-3" /> Failed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 border border-teal-200 px-2.5 py-0.5 font-medium text-teal-800">
                          <CheckCircle2 className="w-3 h-3" />
                          {n.status === 'sent' ? 'Sent via SMTP' : 'Sent (Preview Outbox)'}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedNotifId(isOpen ? null : n.id)}
                        className="text-teal-700 hover:underline inline-flex items-center gap-0.5"
                      >
                        {isOpen ? 'Hide' : 'Preview'}
                        {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                  {isOpen && (
                    <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-slate-50 border border-slate-200 p-3 text-[11px] leading-5 text-slate-700 font-sans">
                      Subject: {n.subject}
                      {'\n\n'}
                      {n.bodyText}
                    </pre>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 justify-center mt-8">
          <button onClick={onDone} className="btn-primary justify-center">
            View my bookings
          </button>
          <button onClick={() => setConfirmCancel(true)} className="btn-ghost justify-center text-red-600 hover:text-red-700">
            <Ban className="w-4 h-4" />
            Cancel this booking
          </button>
        </div>

        {confirmCancel && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
            onClick={() => !cancelSaving && setConfirmCancel(false)}>
            <div className="w-full max-w-md card" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-slate-900">Cancel this visit?</h3>
                <button onClick={() => setConfirmCancel(false)} className="text-slate-400 hover:text-slate-600">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-sm text-slate-500 mb-6">
                {service?.name ?? 'This visit'} · {when}. The time slot will be released and both you and your nurse will receive a cancellation notice.
              </p>
              <div className="flex gap-3">
                <button type="button" onClick={() => setConfirmCancel(false)} className="btn-ghost">Keep visit</button>
                <button type="button" onClick={cancelBooking} disabled={cancelSaving} className="btn-danger flex-1 justify-center">
                  {cancelSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                  {cancelSaving ? 'Cancelling…' : 'Yes, cancel visit'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
