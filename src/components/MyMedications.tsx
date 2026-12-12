import { useEffect, useState } from 'react';
import { Pill, Search, Loader2, AlertTriangle, Clock, Info, CalendarCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatDate, formatTime } from '@/lib/format';
import type { BookingRequest, Medication, Service } from '@/lib/types';

export default function MyMedications() {
  const [name, setName] = useState('');
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const [results, setResults] = useState<{ request: BookingRequest; meds: Medication[] }[]>([]);
  const [services, setServices] = useState<Service[]>([]);

  useEffect(() => {
    supabase.from('services').select('*').then(({ data }) => setServices((data ?? []) as Service[]));
  }, []);

  const serviceName = (id: string) => services.find((s) => s.id === id)?.name ?? 'Service';

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    const q = name.trim();
    if (!q) return;
    setSearching(true);
    setError(null);
    setResults([]);

    const { data: reqs, error: err } = await supabase
      .from('booking_requests')
      .select('*')
      .ilike('patient_name', `%${q}`)
      .in('status', ['booked'])
      .order('created_at', { ascending: false });

    if (err) {
      setSearching(false);
      setError('Something went wrong. Please try again.');
      return;
    }

    const matches = (reqs ?? []) as BookingRequest[];
    const withMeds = await Promise.all(
      matches.map(async (r) => {
        const { data: meds } = await supabase.from('medications').select('*')
          .eq('booking_request_id', r.id).order('created_at');
        return { request: r, meds: (meds ?? []) as Medication[] };
      }),
    );
    setResults(withMeds);
    setSearched(true);
    setSearching(false);
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <form onSubmit={handleLookup} className="card">
        <h2 className="flex items-center gap-2 text-xl font-semibold text-slate-900 mb-1">
          <Pill className="w-5 h-5 text-teal-600" /> My Medications
        </h2>
        <p className="text-sm text-slate-500 mb-5">
          Enter your full name exactly as you used when booking to see the medicines your doctor prescribed.
        </p>
        <div className="flex gap-3">
          <input value={name} onChange={(e) => setName(e.target.value)} className="input flex-1"
            placeholder="Your name, e.g. Jane Doe" />
          <button type="submit" disabled={searching} className="btn-primary">
            {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Find
          </button>
        </div>
      </form>

      {error && (
        <div className="flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}

      {searched && results.length === 0 && (
        <div className="card text-center py-10">
          <p className="text-slate-600">
            No booked visits found for “{name.trim()}”. Check the spelling, or book a visit first.
          </p>
        </div>
      )}

      {results.map(({ request, meds }) => (
        <div key={request.id} className="card">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <h3 className="font-semibold text-slate-900">{request.patient_name}</h3>
              <p className="text-sm text-slate-500 flex items-center gap-1.5 mt-1">
                <CalendarCheck className="w-4 h-4" />
                {serviceName(request.service_id)} ·{' '}
                {request.scheduled_start
                  ? `${formatDate(request.scheduled_start)} at ${formatTime(request.scheduled_start)}`
                  : formatDate(request.preferred_date)}
              </p>
              {request.address && (
                <p className="text-xs text-slate-400 mt-0.5">Visit address: {request.address}</p>
              )}
            </div>
          </div>

          {meds.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-slate-500 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
              <Info className="w-4 h-4 shrink-0" />
              Your doctor hasn't added any medications yet.
            </p>
          ) : (
            <div className="rounded-xl border border-teal-100 overflow-hidden">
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
        </div>
      ))}
    </div>
  );
}
