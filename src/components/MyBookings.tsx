import { useEffect, useState } from 'react';
import {
  Pill, CalendarCheck, MapPin, Clock, Info, Loader2, Stethoscope,
  UtensilsCrossed, ShieldAlert, CalendarClock, X, Ban, Mail, CheckCircle2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatDate, formatTime, todayStr } from '@/lib/format';
import {
  formatAppointmentRef,
  getNotificationsForBooking,
  triggerAppointmentEmails,
} from '@/lib/careSyncBridge';
import type { BookingRequest, DietPlanItem, Medication, Nurse, Service } from '@/lib/types';

interface BookingWithData {
  request: BookingRequest;
  meds: Medication[];
  diet: DietPlanItem[];
}

export default function MyBookings({
  userId,
  userEmail,
  nurses = [],
}: {
  userId: string;
  userEmail?: string;
  nurses?: Nurse[];
}) {
  const [items, setItems] = useState<BookingWithData[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // reschedule modal
  const [rescheduling, setRescheduling] = useState<BookingRequest | null>(null);
  const [rsDate, setRsDate] = useState(todayStr());
  const [rsTime, setRsTime] = useState('10:00');
  const [rsSaving, setRsSaving] = useState(false);

  // cancel confirmation
  const [cancelling, setCancelling] = useState<BookingRequest | null>(null);
  const [cancelSaving, setCancelSaving] = useState(false);

  async function load() {
    const [svcRes, reqRes] = await Promise.all([
      supabase.from('services').select('*').order('name'),
      supabase.from('booking_requests').select('*')
        .eq('patient_user_id', userId)
        .in('status', ['booked', 'pending'])
        .order('scheduled_start', { ascending: true }),
    ]);
    setServices((svcRes.data ?? []) as Service[]);
    const reqs = (reqRes.data ?? []) as BookingRequest[];
    if (reqRes.error) { setError('Could not load your bookings. Please refresh.'); setLoading(false); return; }

    const withData = await Promise.all(
      reqs.map(async (r) => {
        const [medsRes, dietRes] = await Promise.all([
          supabase.from('medications').select('*').eq('booking_request_id', r.id).order('created_at'),
          supabase.from('diet_plan_items').select('*').eq('booking_request_id', r.id).order('created_at'),
        ]);
        return {
          request: r,
          meds: (medsRes.data ?? []) as Medication[],
          diet: (dietRes.data ?? []) as DietPlanItem[],
        };
      }),
    );
    setItems(withData);
    setLoading(false);
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [userId]);

  async function cancelBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelling) return;
    const target = cancelling;
    setCancelSaving(true);
    const { data, error: err } = await supabase.rpc('patient_cancel_booking', {
      p_request_id: target.id,
    });
    setCancelSaving(false);
    setCancelling(null);
    if (err) { setActionMsg('Could not cancel the visit. Please try again.'); return; }
    const res = Array.isArray(data) && data.length ? data[0] : null;
    if (res?.status === 'ok') {
      const assignedNurse = nurses.find((n) => n.id === target.assigned_nurse_id);
      await triggerAppointmentEmails({
        idempotencyKey: `${target.id}:cancelled:${Date.now()}`,
        bookingRequestId: target.id,
        eventType: 'cancelled',
        patientName: target.patient_name,
        patientEmail: userEmail || target.patient_email || null,
        nurseName: assignedNurse?.full_name ?? 'Assigned Nurse',
        nurseEmail: assignedNurse?.email ?? null,
        serviceName: serviceName(target.service_id),
        visitDate: formatDate(target.scheduled_start ?? target.preferred_date),
        visitTime: target.scheduled_start
          ? `${formatTime(target.scheduled_start)}–${formatTime(target.scheduled_end ?? target.scheduled_start)}`
          : `${target.preferred_start.slice(0, 5)}–${target.preferred_end.slice(0, 5)}`,
        locationAddress: target.address ?? target.location,
        reason: 'Cancelled by patient.',
      });
      setActionMsg('Your visit has been cancelled and notification emails were sent.');
      await load();
    } else {
      setActionMsg(res?.message ?? 'Could not cancel the visit. Please try again.');
    }
  }

  async function reschedule(e: React.FormEvent) {
    e.preventDefault();
    if (!rescheduling) return;
    const target = rescheduling;
    setRsSaving(true);
    const { data, error: err } = await supabase.rpc('patient_reschedule_booking', {
      p_request_id: target.id, p_new_date: rsDate, p_new_start: rsTime,
    });
    setRsSaving(false);
    if (err) { setActionMsg('Could not reschedule. Please try again.'); setRescheduling(null); return; }
    const res = Array.isArray(data) && data.length ? data[0] : null;
    setRescheduling(null);
    if (res?.status === 'ok') {
      const assignedNurse = nurses.find((n) => n.id === target.assigned_nurse_id);
      await triggerAppointmentEmails({
        idempotencyKey: `${target.id}:rescheduled:${rsDate}:${rsTime}`,
        bookingRequestId: target.id,
        eventType: 'rescheduled',
        patientName: target.patient_name,
        patientEmail: userEmail || target.patient_email || null,
        nurseName: assignedNurse?.full_name ?? 'Assigned Nurse',
        nurseEmail: assignedNurse?.email ?? null,
        serviceName: serviceName(target.service_id),
        visitDate: formatDate(rsDate),
        visitTime: rsTime,
        locationAddress: target.address ?? target.location,
        reason: 'Rescheduled by patient.',
      });
      setActionMsg(`Visit moved to ${formatDate(rsDate)} at ${rsTime}. Updated notifications were sent.`);
      await load();
    } else {
      setActionMsg(res?.message ?? 'That time is not available. Please pick another.');
    }
  }

  const serviceName = (id: string) => services.find((s) => s.id === id)?.name ?? 'Service';

  if (loading) {
    return <div className="flex items-center justify-center py-20 text-slate-500"><Loader2 className="w-6 h-6 animate-spin" /></div>;
  }

  if (items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto">
        <div className="card text-center py-14">
          <CalendarCheck className="w-10 h-10 text-slate-300 mx-auto mb-4" />
          <h2 className="text-lg font-semibold text-slate-900 mb-1">No upcoming visits</h2>
          <p className="text-sm text-slate-500">Book a visit and it will show up here with your medications and diet plan.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <h2 className="text-xl font-semibold text-slate-900">Your visits</h2>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">{error}</div>
      )}
      {actionMsg && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-teal-50 border border-teal-200 px-4 py-3 text-sm text-teal-800">
          {actionMsg}
          <button onClick={() => setActionMsg(null)} className="text-xs underline shrink-0">Dismiss</button>
        </div>
      )}

      {items.map(({ request, meds, diet }) => {
        const includes = diet.filter((d) => d.category === 'include');
        const avoids = diet.filter((d) => d.category === 'avoid');
        const emailCount = getNotificationsForBooking(request.id).length;
        return (
          <div key={request.id} className="card">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h3 className="font-semibold text-slate-900 flex items-center gap-2">
                  <Stethoscope className="w-4 h-4 text-teal-600" /> {serviceName(request.service_id)}
                  <span className="text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-full px-2 py-0.5">
                    {formatAppointmentRef(request.id)}
                  </span>
                </h3>
                <p className="text-sm text-slate-500 flex items-center gap-1.5 mt-1">
                  <CalendarCheck className="w-4 h-4" />
                  {request.scheduled_start
                    ? `${formatDate(request.scheduled_start)} at ${formatTime(request.scheduled_start)}`
                    : `Preferred: ${formatDate(request.preferred_date)}`}
                </p>
                {(request.address || request.location) && (
                  <p className="text-sm text-slate-500 flex items-center gap-1.5 mt-0.5">
                    <MapPin className="w-4 h-4" /> {request.address ?? request.location}
                  </p>
                )}
                <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                  <span className="capitalize">Status: {request.status === 'booked' ? 'Confirmed' : request.status}</span>
                  {emailCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-teal-700">
                      <Mail className="w-3.5 h-3.5" />
                      <CheckCircle2 className="w-3 h-3" /> {emailCount} email notification{emailCount === 1 ? '' : 's'}
                    </span>
                  )}
                </div>
              </div>
              {request.status === 'booked' && (
                <div className="flex flex-col items-end gap-2 shrink-0">
                  <button
                    onClick={() => {
                      setRescheduling(request);
                      setRsDate((request.scheduled_start ?? request.preferred_date).slice(0, 10));
                      setRsTime(request.scheduled_start ? request.scheduled_start.slice(11, 16) : '10:00');
                    }}
                    className="btn-secondary text-sm">
                    <CalendarClock className="w-4 h-4" /> Reschedule
                  </button>
                  <button
                    onClick={() => setCancelling(request)}
                    className="btn-ghost text-sm text-red-600 hover:text-red-700">
                    <Ban className="w-4 h-4" /> Cancel visit
                  </button>
                </div>
              )}
            </div>

            <h4 className="flex items-center gap-1.5 text-sm font-medium text-slate-700 mb-2">
              <Pill className="w-4 h-4 text-teal-600" /> Medications
            </h4>
            {meds.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-slate-500 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
                <Info className="w-4 h-4 shrink-0" />
                Your doctor hasn't added any medications yet.
              </p>
            ) : (
              <div className="rounded-xl border border-teal-100 overflow-hidden mb-5">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-teal-50 text-teal-900 text-left">
                      <th className="px-4 py-2.5 font-medium">Medicine</th>
                      <th className="px-4 py-2.5 font-medium">How many</th>
                      <th className="px-4 py-2.5 font-medium">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {meds.map((m) => (
                      <tr key={m.id} className="bg-white">
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{m.medicine_name}</p>
                          {m.instructions && (
                            <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                              <Info className="w-3 h-3" /> {m.instructions}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-700">{m.dosage}</td>
                        <td className="px-4 py-3 text-slate-700">
                          <span className="flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-slate-400" /> {m.intake_time}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <h4 className="flex items-center gap-1.5 text-sm font-medium text-slate-700 mb-2">
              <UtensilsCrossed className="w-4 h-4 text-teal-600" /> Diet plan
            </h4>
            {diet.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-slate-500 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
                <Info className="w-4 h-4 shrink-0" />
                Your doctor hasn't added a diet plan yet.
              </p>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-teal-100 bg-teal-50/40 p-4">
                  <p className="text-sm font-medium text-teal-900 mb-2">Foods to eat</p>
                  {includes.length === 0 ? (
                    <p className="text-sm text-teal-700/70">None added yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {includes.map((d) => (
                        <li key={d.id} className="text-sm text-slate-700">
                          <span className="font-medium text-slate-900">{d.food_name}</span>
                          {d.meal_time && <span className="text-slate-500"> · {d.meal_time}</span>}
                          {d.reason && <span className="block text-xs text-slate-500">{d.reason}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="rounded-xl border border-red-100 bg-red-50/40 p-4">
                  <p className="flex items-center gap-1.5 text-sm font-medium text-red-900 mb-2">
                    <ShieldAlert className="w-4 h-4" /> Foods to avoid
                  </p>
                  {avoids.length === 0 ? (
                    <p className="text-sm text-red-700/70">None added yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {avoids.map((d) => (
                        <li key={d.id} className="text-sm text-slate-700">
                          <span className="font-medium text-slate-900">{d.food_name}</span>
                          {d.meal_time && <span className="text-slate-500"> · {d.meal_time}</span>}
                          {d.reason && <span className="block text-xs text-slate-500">{d.reason}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}

      {cancelling && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          onClick={() => setCancelling(null)}>
          <div className="w-full max-w-md card" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-slate-900">Cancel this visit?</h3>
              <button onClick={() => setCancelling(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-500 mb-6">
              {serviceName(cancelling.service_id)} ·{' '}
              {cancelling.scheduled_start
                ? `${formatDate(cancelling.scheduled_start)} at ${formatTime(cancelling.scheduled_start)}`
                : formatDate(cancelling.preferred_date)}
              . The time slot will be released for other patients.
            </p>
            <form onSubmit={cancelBooking}>
              <div className="flex gap-3">
                <button type="button" onClick={() => setCancelling(null)} className="btn-ghost">Keep visit</button>
                <button type="submit" disabled={cancelSaving} className="btn-danger flex-1 justify-center">
                  {cancelSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                  {cancelSaving ? 'Cancelling…' : 'Yes, cancel visit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {rescheduling && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          onClick={() => setRescheduling(null)}>
          <div className="w-full max-w-md card" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-slate-900">Reschedule visit</h3>
              <button onClick={() => setRescheduling(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-500 mb-4">
              Pick a new date and time. We'll check your nurse is actually free before moving it.
            </p>
            <form onSubmit={reschedule}>
              <div className="grid grid-cols-2 gap-4 mb-6">
                <label className="block">
                  <span className="label">New date</span>
                  <input type="date" required min={todayStr()} value={rsDate}
                    onChange={(e) => setRsDate(e.target.value)} className="input" />
                </label>
                <label className="block">
                  <span className="label">New time</span>
                  <input type="time" required value={rsTime}
                    onChange={(e) => setRsTime(e.target.value)} className="input" />
                </label>
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => setRescheduling(null)} className="btn-ghost">Cancel</button>
                <button type="submit" disabled={rsSaving} className="btn-primary flex-1 justify-center">
                  {rsSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                  {rsSaving ? 'Checking…' : 'Move visit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
