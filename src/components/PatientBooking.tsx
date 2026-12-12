import { useEffect, useState } from 'react';
import {
  CalendarDays, Clock, Loader2, MapPin, Search, Stethoscope,
  Users, CheckCircle2, AlertTriangle, ArrowRight, Sparkles,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatDate, formatTime, todayStr } from '@/lib/format';
import { triggerAppointmentEmails } from '@/lib/careSyncBridge';
import BookingDetail from '@/components/BookingDetail';
import type {
  Alternative, AvailabilityCounts, BookingPrefill, BookingRequest, BookingResult,
  EmailNotificationRecord, Nurse, Service, Slot,
} from '@/lib/types';

type Step = 'search' | 'results' | 'details' | 'done';

interface PatientForm {
  name: string;
  phone: string;
  notes: string;
}

const initialCounts: AvailabilityCounts = {
  available_count: 0, busy_count: 0, off_duty_count: 0, total_count: 0,
};

export default function PatientBooking({
  nurses,
  userEmail,
  prefill,
  onClearPrefill,
}: {
  nurses: Nurse[];
  userEmail: string;
  prefill?: BookingPrefill | null;
  onClearPrefill?: () => void;
}) {
  const [services, setServices] = useState<Service[]>([]);
  const [step, setStep] = useState<Step>('search');

  // search form
  const [serviceId, setServiceId] = useState('');
  const [address, setAddress] = useState('');
  const [date, setDate] = useState(todayStr());
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('12:00');

  // results
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [counts, setCounts] = useState<AvailabilityCounts>(initialCounts);
  const [selected, setSelected] = useState<Slot | null>(null);
  const [alternatives, setAlternatives] = useState<Alternative[]>([]);
  const [showAlts, setShowAlts] = useState(false);

  // booking
  const [form, setForm] = useState<PatientForm>({ name: '', phone: '', notes: '' });
  const [submitting, setSubmitting] = useState(false);
  const [, setResult] = useState<BookingResult | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<BookingRequest | null>(null);
  const [emailNotifications, setEmailNotifications] = useState<EmailNotificationRecord[]>([]);

  useEffect(() => {
    supabase.from('services').select('*').eq('active', true).order('name')
      .then(({ data }) => setServices(data ?? []));
  }, []);

  useEffect(() => {
    if (!prefill || services.length === 0) return;
    if (prefill.serviceName) {
      const target = services.find(
        (s) => s.name.toLowerCase() === prefill.serviceName?.toLowerCase(),
      );
      if (target) setServiceId(target.id);
    }
    if (prefill.preferredDate && /^\d{4}-\d{2}-\d{2}$/.test(prefill.preferredDate) && prefill.preferredDate >= todayStr()) {
      setDate(prefill.preferredDate);
    }
    if (prefill.notes) {
      setForm((prev) => ({ ...prev, notes: prev.notes || prefill.notes || '' }));
    }
    onClearPrefill?.();
  }, [prefill, services, onClearPrefill]);

  const selectedService = services.find((s) => s.id === serviceId);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!serviceId || !address.trim()) return;
    setLoading(true);
    setError(null);
    setShowAlts(false);
    setAlternatives([]);
    setSelected(null);

    const [slotRes, countRes] = await Promise.all([
      supabase.rpc('find_available_slots', {
        p_service_id: serviceId, p_location: '',
        p_date: date, p_start: start, p_end: end,
      }),
      supabase.rpc('count_nurse_availability', {
        p_service_id: serviceId, p_location: '',
        p_date: date, p_start: start, p_end: end,
      }),
    ]);

    if (slotRes.error || countRes.error) {
      setError('Something went wrong while checking availability. Please try again.');
      setLoading(false);
      return;
    }

    setSlots((slotRes.data ?? []) as Slot[]);
    setCounts(countRes.data?.[0] ?? initialCounts);
    setLoading(false);
    setStep('results');
  }

  async function loadAlternatives() {
    setShowAlts(true);
    const { data, error: err } = await supabase.rpc('suggest_alternatives', {
      p_service_id: serviceId, p_location: '',
      p_date: date, p_start: start, p_end: end,
    });
    if (err) { setError('Could not load alternative times.'); return; }
    setAlternatives((data ?? []) as Alternative[]);
  }

  // Clicking a suggested time: load that day's real slots and jump back to the slot picker.
  async function loadSlotsFor(a: Alternative) {
    setLoading(true);
    setError(null);
    setSelected(null);
    const newEnd = (a.suggest_end.slice(0, 5) > a.suggest_start.slice(0, 5))
      ? a.suggest_end.slice(0, 5)
      : '18:00';
    const [slotRes, countRes] = await Promise.all([
      supabase.rpc('find_available_slots', {
        p_service_id: serviceId, p_location: '',
        p_date: a.suggest_date, p_start: a.suggest_start.slice(0, 5), p_end: newEnd,
      }),
      supabase.rpc('count_nurse_availability', {
        p_service_id: serviceId, p_location: '',
        p_date: a.suggest_date, p_start: a.suggest_start.slice(0, 5), p_end: newEnd,
      }),
    ]);
    if (slotRes.error || countRes.error) {
      setError('Something went wrong while checking availability. Please try again.');
      setLoading(false);
      return;
    }
    setSlots((slotRes.data ?? []) as Slot[]);
    setCounts(countRes.data?.[0] ?? initialCounts);
    setLoading(false);
    setStep('results');
  }

  async function handleBook(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !selectedService) return;
    setSubmitting(true);
    setError(null);

    const slotDate = selected.slot_start.slice(0, 10);
    const { data, error: err } = await supabase.rpc('create_booking_with_hold', {
      p_service_id: serviceId,
      p_location: '',
      p_date: slotDate,
      p_start: start,
      p_end: end,
      p_patient_name: form.name.trim(),
      p_patient_phone: form.phone.trim() || null,
      p_notes: form.notes.trim() || null,
      p_nurse_id: selected.nurse_id,
      p_slot_start: selected.slot_start,
      p_address: address.trim(),
      p_patient_email: userEmail || null,
    });

    setSubmitting(false);
    if (err) {
      setError('Booking failed. Please try again.');
      return;
    }
    const res = (data?.[0] ?? { status: 'error', booking_request_id: null, message: 'Unexpected response' }) as BookingResult;
    setResult(res);
    if (res.status === 'booked' && res.booking_request_id) {
      const { data: req } = await supabase.from('booking_requests').select('*').eq('id', res.booking_request_id).maybeSingle();
      if (req) setConfirmedBooking(req as BookingRequest);

      const assignedNurse = nurses.find((n) => n.id === selected.nurse_id);
      const notifyRes = await triggerAppointmentEmails({
        idempotencyKey: `${res.booking_request_id}:booking_created`,
        bookingRequestId: res.booking_request_id,
        eventType: 'booking_created',
        patientName: form.name.trim(),
        patientEmail: userEmail || null,
        nurseName: selected.nurse_name,
        nurseEmail: assignedNurse?.email ?? null,
        serviceName: selectedService.name,
        visitDate: formatDate(selected.slot_start),
        visitTime: `${formatTime(selected.slot_start)}–${formatTime(selected.slot_end)}`,
        locationAddress: address.trim(),
        instructions: form.notes.trim() || null,
        statusLabel: 'Confirmed',
      });
      setEmailNotifications(notifyRes.results);
      setStep('done');
    } else {
      // slot was taken while the patient was entering details
      setSelected(null);
      setStep('results');
      setShowAlts(false);
      await handleSearchResfresh();
    }
  }

  async function handleSearchResfresh() {
    const [slotRes, countRes] = await Promise.all([
      supabase.rpc('find_available_slots', {
        p_service_id: serviceId, p_location: '',
        p_date: date, p_start: start, p_end: end,
      }),
      supabase.rpc('count_nurse_availability', {
        p_service_id: serviceId, p_location: '',
        p_date: date, p_start: start, p_end: end,
      }),
    ]);
    if (!slotRes.error) setSlots((slotRes.data ?? []) as Slot[]);
    if (!countRes.error) setCounts(countRes.data?.[0] ?? initialCounts);
    const { data } = await supabase.rpc('suggest_alternatives', {
      p_service_id: serviceId, p_location: '',
      p_date: date, p_start: start, p_end: end,
    });
    setAlternatives((data ?? []) as Alternative[]);
    setShowAlts(true);
  }

  function reset() {
    setStep('search');
    setSlots([]);
    setSelected(null);
    setResult(null);
    setConfirmedBooking(null);
    setEmailNotifications([]);
    setForm({ name: '', phone: '', notes: '' });
    setShowAlts(false);
    setAlternatives([]);
  }

  return (
    <div className="max-w-3xl mx-auto">
      {/* Stepper */}
      <ol className="flex items-center gap-2 mb-8 text-sm">
        {(['search', 'results', 'details', 'done'] as Step[]).map((s, i) => {
          const active = step === s;
          const done = ['search', 'results', 'details', 'done'].indexOf(step) > i;
          return (
            <li key={s} className="flex items-center gap-2 flex-1 last:flex-none">
              <span className={`w-7 h-7 rounded-full flex items-center justify-center font-semibold transition-colors ${
                active ? 'bg-teal-600 text-white' : done ? 'bg-teal-100 text-teal-700' : 'bg-slate-100 text-slate-400'
              }`}>
                {done ? '✓' : i + 1}
              </span>
              <span className={`hidden sm:block capitalize ${active ? 'text-slate-900 font-medium' : 'text-slate-400'}`}>
                {s === 'search' ? 'Request' : s === 'results' ? 'Slots' : s === 'details' ? 'Details' : 'Confirmed'}
              </span>
              {i < 3 && <span className="flex-1 h-px bg-slate-200" />}
            </li>
          );
        })}
      </ol>

      {error && (
        <div className="mb-6 flex items-start gap-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
          <AlertTriangle className="w-5 h-5 shrink-0 text-red-500" />
          {error}
        </div>
      )}

      {step === 'search' && (
        <form onSubmit={handleSearch} className="card">
          <h2 className="text-xl font-semibold text-slate-900 mb-1">What do you need?</h2>
          <p className="text-sm text-slate-500 mb-6">Tell us the care you need and when — we'll find nurses who are actually free.</p>

          <label className="block mb-4">
            <span className="label"><Stethoscope className="w-4 h-4" /> Service</span>
            <select required value={serviceId} onChange={(e) => setServiceId(e.target.value)} className="input">
              <option value="" disabled>Choose a service</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>{s.name} · {s.duration_minutes} min</option>
              ))}
            </select>
            {selectedService?.description && (
              <span className="mt-1.5 block text-xs text-slate-500">{selectedService.description}</span>
            )}
          </label>

          <div className="mb-4">
            <span className="label"><MapPin className="w-4 h-4" /> Your address</span>
            <input required value={address} onChange={(e) => setAddress(e.target.value)}
              className="input" placeholder="e.g. 12 Rosewood Lane, near City Hospital" />
            <span className="mt-1.5 block text-xs text-slate-500">
              We'll match you with the first available qualified nurse — no area restrictions.
            </span>
          </div>

          <div className="grid sm:grid-cols-3 gap-4 mb-6">
            <label className="block">
              <span className="label"><CalendarDays className="w-4 h-4" /> Preferred date</span>
              <input type="date" required min={todayStr()} value={date}
                onChange={(e) => setDate(e.target.value)} className="input" />
            </label>
            <label className="block">
              <span className="label"><Clock className="w-4 h-4" /> From</span>
              <input type="time" required value={start} onChange={(e) => setStart(e.target.value)} className="input" />
            </label>
            <label className="block">
              <span className="label"><Clock className="w-4 h-4" /> Until</span>
              <input type="time" required value={end} onChange={(e) => setEnd(e.target.value)} className="input" />
            </label>
          </div>

          <button type="submit" disabled={loading} className="btn-primary w-full sm:w-auto">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Check availability
          </button>
        </form>
      )}

      {step === 'results' && (
        <div className="space-y-6">
          {/* availability summary */}
          <div className="card">
            <div className="flex items-center justify-between gap-4 flex-wrap mb-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  {selectedService?.name}
                </h2>
                <p className="text-sm text-slate-500">{formatDate(date)}, {start}–{end}</p>
              </div>
              <button onClick={reset} className="btn-ghost text-sm">New search</button>
            </div>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-teal-50 border border-teal-100 px-3 py-4">
                <p className="text-2xl font-bold text-teal-700">{counts.available_count}</p>
                <p className="text-xs font-medium text-teal-800 uppercase tracking-wide">Available</p>
              </div>
              <div className="rounded-xl bg-amber-50 border border-amber-100 px-3 py-4">
                <p className="text-2xl font-bold text-amber-700">{counts.busy_count}</p>
                <p className="text-xs font-medium text-amber-800 uppercase tracking-wide">Busy</p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3 py-4">
                <p className="text-2xl font-bold text-slate-500">{counts.off_duty_count}</p>
                <p className="text-xs font-medium text-slate-600 uppercase tracking-wide">Off duty</p>
              </div>
            </div>
          </div>

          {/* slots */}
          <div className="card">
            <h3 className="flex items-center gap-2 font-semibold text-slate-900 mb-4">
              <Clock className="w-5 h-5 text-teal-600" /> Available time slots
            </h3>
            {slots.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-slate-600 mb-4">No open slots in that window. Here are the next best times:</p>
                {!showAlts && (
                  <button onClick={loadAlternatives} className="btn-secondary">
                    <Sparkles className="w-4 h-4" /> Suggest alternatives
                  </button>
                )}
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-3">
                {slots.map((s) => {
                  const isSel = selected?.nurse_id === s.nurse_id && selected?.slot_start === s.slot_start;
                  return (
                    <button key={`${s.nurse_id}-${s.slot_start}`} type="button"
                      onClick={() => setSelected(isSel ? null : s)}
                      className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition-all ${
                        isSel ? 'border-teal-600 bg-teal-50 ring-2 ring-teal-600/20' : 'border-slate-200 hover:border-teal-400 hover:bg-teal-50/40'
                      }`}>
                      <span>
                        <span className="block font-medium text-slate-900">
                          {formatTime(s.slot_start)} – {formatTime(s.slot_end)}
                        </span>
                        <span className="block text-sm text-slate-500">{s.nurse_name}</span>
                      </span>
                      {isSel
                        ? <CheckCircle2 className="w-5 h-5 text-teal-600" />
                        : <ArrowRight className="w-5 h-5 text-slate-300" />}
                    </button>
                  );
                })}
              </div>
            )}

            {showAlts && alternatives.length > 0 && (
              <div className="mt-6 rounded-xl bg-sky-50 border border-sky-100 p-4">
                <p className="text-sm font-medium text-sky-900 mb-1">Suggested alternative times</p>
                <p className="text-xs text-sky-700/80 mb-3">Pick a time — you'll see the exact slots and nurses free then.</p>
                <div className="space-y-2">
                  {alternatives.map((a, i) => (
                    <button key={i} type="button"
                      onClick={() => { setDate(a.suggest_date); setStart(a.suggest_start.slice(0, 5)); setEnd(a.suggest_end.slice(0, 5)); setShowAlts(false); loadSlotsFor(a); }}
                      className="flex w-full items-center justify-between gap-3 rounded-lg bg-white border border-sky-200 px-4 py-2.5 text-sm hover:border-sky-400 transition-colors">
                      <span className="text-left">
                        <span className="block text-slate-800">{formatDate(a.suggest_date)} · {a.suggest_start.slice(0, 5)}–{a.suggest_end.slice(0, 5)}</span>
                        {a.available_nurses && a.available_nurses.length > 0 && (
                          <span className="block text-xs text-slate-500 mt-0.5">Free: {a.available_nurses.join(', ')}{a.nurse_count > 3 ? ` +${a.nurse_count - 3} more` : ''}</span>
                        )}
                      </span>
                      <span className="text-sky-700 font-medium shrink-0">{a.nurse_count} free</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {selected && (
              <button
                onClick={() => { setStep('details'); setError(null); }}
                className="btn-primary w-full mt-6 justify-center">
                Continue with {formatTime(selected.slot_start)} · {selected.nurse_name}
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {step === 'details' && selected && (
        <form onSubmit={handleBook} className="card">
          <h2 className="text-xl font-semibold text-slate-900 mb-1">Your details</h2>
          <p className="text-sm text-slate-500 mb-6">
            {selectedService?.name} · {formatDate(selected.slot_start)} · {formatTime(selected.slot_start)}–{formatTime(selected.slot_end)} with {selected.nurse_name}
          </p>

          <label className="block mb-4">
            <span className="label"><Users className="w-4 h-4" /> Patient name</span>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="input" placeholder="Full name" />
          </label>
          <label className="block mb-4">
            <span className="label">Phone</span>
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="input" placeholder="Phone number (optional)" />
          </label>
          <label className="block mb-6">
            <span className="label">Notes</span>
            <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="input min-h-24" placeholder="Anything the nurse should know (optional)" />
          </label>

          <p className="flex items-start gap-2 text-xs text-slate-500 mb-6">
            <Clock className="w-4 h-4 shrink-0 text-slate-400" />
            We hold this slot for a short while while you complete the booking, and re-verify it's still free before confirming.
          </p>

          <div className="flex gap-3">
            <button type="button" onClick={() => setStep('results')} className="btn-ghost">Back</button>
            <button type="submit" disabled={submitting} className="btn-primary flex-1 justify-center">
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              {submitting ? 'Confirming…' : 'Confirm booking'}
            </button>
          </div>
        </form>
      )}

      {step === 'done' && confirmedBooking && (
        <BookingDetail
          request={confirmedBooking}
          service={selectedService ?? null}
          nurseName={selected?.nurse_name ?? 'Your nurse'}
          nurseEmail={nurses.find((n) => n.id === selected?.nurse_id)?.email ?? null}
          userEmail={userEmail}
          notifications={emailNotifications}
          onDone={reset}
        />
      )}
    </div>
  );
}
