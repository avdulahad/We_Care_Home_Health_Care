import { useEffect, useState } from 'react';
import {
  Pill, Plus, Trash2, Loader2, AlertTriangle, X, UtensilsCrossed, ShieldAlert,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { formatDate } from '@/lib/format';
import type { BookingRequest, DietPlanItem, Medication, Service } from '@/lib/types';

export default function MedicationManager() {
  const [booked, setBooked] = useState<BookingRequest[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [meds, setMeds] = useState<Medication[]>([]);
  const [diet, setDiet] = useState<DietPlanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState({ name: '', dosage: '', time: '', instructions: '' });

  useEffect(() => {
    Promise.all([
      supabase.from('booking_requests').select('*').eq('status', 'booked').order('created_at', { ascending: false }),
      supabase.from('services').select('*').order('name'),
    ]).then(([reqRes, svcRes]) => {
      const reqs = (reqRes.data ?? []) as BookingRequest[];
      setBooked(reqs);
      setServices((svcRes.data ?? []) as Service[]);
      if (reqs.length) setSelectedId(reqs[0].id);
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!selectedId) { setMeds([]); setDiet([]); return; }
    Promise.all([
      supabase.from('medications').select('*').eq('booking_request_id', selectedId).order('created_at'),
      supabase.from('diet_plan_items').select('*').eq('booking_request_id', selectedId).order('created_at'),
    ]).then(([medRes, dietRes]) => {
      setMeds((medRes.data ?? []) as Medication[]);
      setDiet((dietRes.data ?? []) as DietPlanItem[]);
    });
  }, [selectedId]);

  const selected = booked.find((b) => b.id === selectedId);
  const serviceName = (id: string | null) => services.find((s) => s.id === id)?.name ?? 'Service';

  async function addMed(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !draft.name.trim() || !draft.dosage.trim() || !draft.time.trim()) return;
    setSaving(true);
    setError(null);
    const { error: err } = await supabase.from('medications').insert({
      booking_request_id: selectedId,
      medicine_name: draft.name.trim(),
      dosage: draft.dosage.trim(),
      intake_time: draft.time.trim(),
      instructions: draft.instructions.trim() || null,
    });
    setSaving(false);
    if (err) { setError('Could not add the medication. Please try again.'); return; }
    setDraft({ name: '', dosage: '', time: '', instructions: '' });
    setShowForm(false);
    const { data } = await supabase.from('medications').select('*')
      .eq('booking_request_id', selectedId).order('created_at');
    setMeds((data ?? []) as Medication[]);
  }

  async function removeMed(id: string) {
    setError(null);
    const { error: err } = await supabase.from('medications').delete().eq('id', id);
    if (err) { setError('Could not remove the medication. Please try again.'); return; }
    setMeds(meds.filter((m) => m.id !== id));
  }

  const [showDietForm, setShowDietForm] = useState(false);
  const [dietCategory, setDietCategory] = useState<'include' | 'avoid'>('include');
  const [dietDraft, setDietDraft] = useState({ food: '', meal: '', reason: '' });

  async function addDiet(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !dietDraft.food.trim()) return;
    setSaving(true);
    setError(null);
    const { error: err } = await supabase.from('diet_plan_items').insert({
      booking_request_id: selectedId,
      category: dietCategory,
      food_name: dietDraft.food.trim(),
      meal_time: dietDraft.meal.trim() || null,
      reason: dietDraft.reason.trim() || null,
    });
    setSaving(false);
    if (err) { setError('Could not add the food item. Please try again.'); return; }
    setDietDraft({ food: '', meal: '', reason: '' });
    setShowDietForm(false);
    const { data } = await supabase.from('diet_plan_items').select('*')
      .eq('booking_request_id', selectedId).order('created_at');
    setDiet((data ?? []) as DietPlanItem[]);
  }

  async function removeDiet(id: string) {
    setError(null);
    const { error: err } = await supabase.from('diet_plan_items').delete().eq('id', id);
    if (err) { setError('Could not remove the food item. Please try again.'); return; }
    setDiet(diet.filter((d) => d.id !== id));
  }

  if (loading) {
    return <div className="card flex items-center gap-2 text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</div>;
  }

  return (
    <div className="space-y-6">
      <div className="card">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900 mb-1">
          <Pill className="w-5 h-5 text-teal-600" /> Medications
        </h2>
        <p className="text-sm text-slate-500 mb-5">
          Add or remove medicines for a patient's booked visit. The patient sees this list under “My Medications”.
        </p>

        <label className="block">
          <span className="label">Patient</span>
          <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className="input">
            {booked.length === 0 && <option value="">No booked patients yet</option>}
            {booked.map((b) => (
              <option key={b.id} value={b.id}>
                {b.patient_name} — {serviceName(b.service_id)} · {formatDate(b.scheduled_start ?? b.preferred_date)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {selected && (
        <div className="card">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h3 className="font-semibold text-slate-900">
              {meds.length} medication{meds.length !== 1 ? 's' : ''} for {selected.patient_name}
            </h3>
            {!showForm && (
              <button onClick={() => setShowForm(true)} className="btn-primary text-sm">
                <Plus className="w-4 h-4" /> Add medication
              </button>
            )}
          </div>

          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
              <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
            </div>
          )}

          {showForm && (
            <form onSubmit={addMed} className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 mb-6">
              <div className="flex justify-end">
                <button type="button" onClick={() => setShowForm(false)} className="text-slate-400 hover:text-slate-600">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid sm:grid-cols-3 gap-4 mb-4">
                <label className="block">
                  <span className="label">Medicine name</span>
                  <input required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    className="input" placeholder="e.g. Amoxicillin" />
                </label>
                <label className="block">
                  <span className="label">How many / dose</span>
                  <input required value={draft.dosage} onChange={(e) => setDraft({ ...draft, dosage: e.target.value })}
                    className="input" placeholder="e.g. 1 tablet" />
                </label>
                <label className="block">
                  <span className="label">Time to take</span>
                  <input required value={draft.time} onChange={(e) => setDraft({ ...draft, time: e.target.value })}
                    className="input" placeholder="e.g. 08:00 and 20:00" />
                </label>
              </div>
              <label className="block mb-4">
                <span className="label">Instructions (optional)</span>
                <input value={draft.instructions} onChange={(e) => setDraft({ ...draft, instructions: e.target.value })}
                  className="input" placeholder="e.g. take with food" />
              </label>
              <button type="submit" disabled={saving} className="btn-primary text-sm">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                Save medication
              </button>
            </form>
          )}

          {meds.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">No medications yet for this patient.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {meds.map((m) => (
                <li key={m.id} className="flex items-start justify-between gap-4 py-3">
                  <div>
                    <p className="font-medium text-slate-900">{m.medicine_name}</p>
                    <p className="text-sm text-slate-600">
                      {m.dosage} · take at {m.intake_time}
                    </p>
                    {m.instructions && <p className="text-sm text-slate-500 mt-0.5">{m.instructions}</p>}
                  </div>
                  <button onClick={() => removeMed(m.id)} className="btn-ghost !px-2.5 text-red-600 hover:bg-red-50 shrink-0"
                    title="Remove medication">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {selected && (
        <div className="card">
          <div className="flex items-center justify-between gap-4 mb-4">
            <h3 className="flex items-center gap-2 font-semibold text-slate-900">
              <UtensilsCrossed className="w-5 h-5 text-teal-600" /> Diet plan for {selected.patient_name}
            </h3>
            {!showDietForm && (
              <button onClick={() => setShowDietForm(true)} className="btn-primary text-sm">
                <Plus className="w-4 h-4" /> Add food item
              </button>
            )}
          </div>

          {showDietForm && (
            <form onSubmit={addDiet} className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 mb-6">
              <div className="flex justify-end">
                <button type="button" onClick={() => setShowDietForm(false)} className="text-slate-400 hover:text-slate-600">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex gap-2 mb-4">
                <button type="button"
                  onClick={() => setDietCategory('include')}
                  className={`flex-1 rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
                    dietCategory === 'include' ? 'border-teal-600 bg-teal-600 text-white' : 'border-slate-300 bg-white text-slate-600'
                  }`}>
                  Food to eat
                </button>
                <button type="button"
                  onClick={() => setDietCategory('avoid')}
                  className={`flex-1 rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
                    dietCategory === 'avoid' ? 'border-red-600 bg-red-600 text-white' : 'border-slate-300 bg-white text-slate-600'
                  }`}>
                  Food to avoid
                </button>
              </div>
              <div className="grid sm:grid-cols-2 gap-4 mb-4">
                <label className="block">
                  <span className="label">Food</span>
                  <input required value={dietDraft.food} onChange={(e) => setDietDraft({ ...dietDraft, food: e.target.value })}
                    className="input" placeholder="e.g. Oatmeal or Fried food" />
                </label>
                <label className="block">
                  <span className="label">Meal (optional)</span>
                  <input value={dietDraft.meal} onChange={(e) => setDietDraft({ ...dietDraft, meal: e.target.value })}
                    className="input" placeholder="e.g. breakfast, lunch, any time" />
                </label>
              </div>
              <label className="block mb-4">
                <span className="label">Reason / note (optional)</span>
                <input value={dietDraft.reason} onChange={(e) => setDietDraft({ ...dietDraft, reason: e.target.value })}
                  className="input" placeholder="e.g. high in sodium" />
              </label>
              <button type="submit" disabled={saving} className="btn-primary text-sm">
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                Save food item
              </button>
            </form>
          )}

          {diet.length === 0 ? (
            <p className="text-sm text-slate-500 py-4">No diet plan yet for this patient.</p>
          ) : (
            <div className="grid sm:grid-cols-2 gap-4">
              {(['include', 'avoid'] as const).map((cat) => {
                const rows = diet.filter((d) => d.category === cat);
                const isAvoid = cat === 'avoid';
                return (
                  <div key={cat} className={`rounded-xl border p-4 ${isAvoid ? 'border-red-100 bg-red-50/40' : 'border-teal-100 bg-teal-50/40'}`}>
                    <p className={`flex items-center gap-1.5 text-sm font-medium mb-2 ${isAvoid ? 'text-red-900' : 'text-teal-900'}`}>
                      {isAvoid && <ShieldAlert className="w-4 h-4" />}
                      {isAvoid ? 'Foods to avoid' : 'Foods to eat'}
                    </p>
                    {rows.length === 0 ? (
                      <p className="text-sm text-slate-500">None added yet.</p>
                    ) : (
                      <ul className="divide-y divide-slate-100">
                        {rows.map((d) => (
                          <li key={d.id} className="flex items-start justify-between gap-3 py-2">
                            <div>
                              <p className="font-medium text-slate-900 text-sm">{d.food_name}</p>
                              {d.meal_time && <p className="text-xs text-slate-500">{d.meal_time}</p>}
                              {d.reason && <p className="text-xs text-slate-500">{d.reason}</p>}
                            </div>
                            <button onClick={() => removeDiet(d.id)}
                              className="btn-ghost !px-2 text-red-600 hover:bg-red-50 shrink-0" title="Remove">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
