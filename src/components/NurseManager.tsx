import { useEffect, useState } from 'react';
import {
  Users, Plus, Trash2, Loader2, AlertTriangle, X, Power, Clock, Stethoscope, GripVertical,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { Nurse, Service } from '@/lib/types';

interface ScheduleRow {
  weekday: number;
  start_time: string;
  end_time: string;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function NurseManager() {
  const [nurses, setNurses] = useState<Nurse[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [quals, setQuals] = useState<Record<string, string[]>>({});
  const [schedules, setSchedules] = useState<Record<string, ScheduleRow[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [showAdd, setShowAdd] = useState(false);
  const [draft, setDraft] = useState({ name: '', phone: '', email: '', travel: '15' });
  const [expanded, setExpanded] = useState<string | null>(null);
  const [newDay, setNewDay] = useState('1');
  const [newStart, setNewStart] = useState('09:00');
  const [newEnd, setNewEnd] = useState('17:00');

  // drag-to-reorder nurse list
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  function handleDrop(targetIndex: number) {
    if (dragIndex === null || dragIndex === targetIndex) { setDragIndex(null); setOverIndex(null); return; }
    setNurses((prev) => {
      const next = [...prev];
      const [moved] = next.splice(dragIndex, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
    setDragIndex(null);
    setOverIndex(null);
  }

  async function load() {
    const [nurseRes, svcRes, qualRes, schedRes] = await Promise.all([
      supabase.from('nurses').select('*').order('full_name'),
      supabase.from('services').select('*').order('name'),
      supabase.from('nurse_services').select('nurse_id, service_id'),
      supabase.from('nurse_schedules').select('nurse_id, weekday, start_time, end_time').order('weekday'),
    ]);
    setNurses((nurseRes.data ?? []) as Nurse[]);
    setServices((svcRes.data ?? []) as Service[]);
    const q: Record<string, string[]> = {};
    ((qualRes.data ?? []) as { nurse_id: string; service_id: string }[]).forEach((r) => {
      (q[r.nurse_id] ??= []).push(r.service_id);
    });
    setQuals(q);
    const s: Record<string, ScheduleRow[]> = {};
    ((schedRes.data ?? []) as (ScheduleRow & { nurse_id: string })[]).forEach((r) => {
      (s[r.nurse_id] ??= []).push({ weekday: r.weekday, start_time: r.start_time, end_time: r.end_time });
    });
    setSchedules(s);
    setLoading(false);
  }

  useEffect(() => { load(); }, []);

  async function addNurse(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.name.trim()) return;
    setBusy(true);
    setError(null);
    const { data, error: err } = await supabase
      .from('nurses')
      .insert({
        full_name: draft.name.trim(),
        phone: draft.phone.trim() || null,
        email: draft.email.trim() || null,
        location: 'Any',
        default_travel_minutes: parseInt(draft.travel, 10) || 15,
        active: true,
      })
      .select('id')
      .maybeSingle();
    setBusy(false);
    if (err || !data) { setError('Could not add the nurse. Please try again.'); return; }
    setDraft({ name: '', phone: '', email: '', travel: '15' });
    setShowAdd(false);
    await load();
    setExpanded(data.id);
  }

  async function toggleDuty(n: Nurse) {
    setError(null);
    const { data, error: err } = await supabase.rpc('admin_set_nurse_duty', {
      p_nurse_id: n.id, p_on_duty: !n.on_duty,
    });
    if (err || data?.[0]?.status !== 'ok') {
      setError(data?.[0]?.message === 'Doctors only'
        ? 'Only doctors can change duty status.'
        : 'Could not update duty status. Please try again.');
      return;
    }
    await load();
  }

  async function toggleActive(n: Nurse) {
    setError(null);
    const { error: err } = await supabase.from('nurses').update({ active: !n.active }).eq('id', n.id);
    if (err) { setError('Could not update the nurse. Please try again.'); return; }
    await load();
  }

  async function toggleQualification(nurseId: string, serviceId: string) {
    setError(null);
    const has = (quals[nurseId] ?? []).includes(serviceId);
    const err = has
      ? (await supabase.from('nurse_services').delete().eq('nurse_id', nurseId).eq('service_id', serviceId)).error
      : (await supabase.from('nurse_services').insert({ nurse_id: nurseId, service_id: serviceId })).error;
    if (err) { setError('Could not update qualifications. Please try again.'); return; }
    await load();
  }

  async function addSchedule(nurseId: string, e: React.FormEvent) {
    e.preventDefault();
    if (newStart >= newEnd) { setError('End time must be after start time.'); return; }
    setError(null);
    const { error: err } = await supabase.from('nurse_schedules').insert({
      nurse_id: nurseId, weekday: parseInt(newDay, 10),
      start_time: newStart, end_time: newEnd,
    });
    if (err) { setError('Could not add the working hours (maybe a duplicate). Please try again.'); return; }
    await load();
  }

  async function removeSchedule(nurseId: string, row: ScheduleRow) {
    setError(null);
    const { error: err } = await supabase.from('nurse_schedules')
      .delete()
      .eq('nurse_id', nurseId)
      .eq('weekday', row.weekday)
      .eq('start_time', row.start_time.slice(0, 8));
    if (err) { setError('Could not remove the working hours. Please try again.'); return; }
    await load();
  }

  if (loading) {
    return <div className="card flex items-center gap-2 text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</div>;
  }

  const activeCount = nurses.filter((n) => n.active).length;

  return (
    <div className="space-y-6">
      <div className="card">
        <div className="flex items-center justify-between gap-4 mb-1">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <Users className="w-5 h-5 text-teal-600" /> Nurse team
          </h2>
          {!showAdd && (
            <button onClick={() => setShowAdd(true)} className="btn-primary text-sm">
              <Plus className="w-4 h-4" /> Add nurse
            </button>
          )}
        </div>
        <p className="text-sm text-slate-500 mb-5">
          {activeCount} active of {nurses.length} total. Tap a nurse to manage their qualifications and weekly working hours.
        </p>

        {error && (
          <div className="mb-4 flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> {error}
          </div>
        )}

        {showAdd && (
          <form onSubmit={addNurse} className="rounded-xl border border-teal-200 bg-teal-50/40 p-4 mb-6">
            <div className="flex justify-end">
              <button type="button" onClick={() => setShowAdd(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid sm:grid-cols-2 gap-4 mb-4">
              <label className="block">
                <span className="label">Nurse name</span>
                <input required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="input" placeholder="e.g. Maria Lopez" />
              </label>
              <label className="block">
                <span className="label">Email</span>
                <input type="email" required value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  className="input" placeholder="nurse@example.com" />
                <span className="mt-1.5 block text-xs text-slate-500">Used to notify her about new visits.</span>
              </label>
              <label className="block">
                <span className="label">Phone (optional)</span>
                <input value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                  className="input" placeholder="e.g. 555-0123" />
              </label>
              <label className="block">
                <span className="label">Travel time (minutes)</span>
                <input type="number" min={0} max={120} value={draft.travel}
                  onChange={(e) => setDraft({ ...draft, travel: e.target.value })}
                  className="input" placeholder="15" />
              </label>
            </div>
            <button type="submit" disabled={busy} className="btn-primary text-sm">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              Save nurse
            </button>
          </form>
        )}

        <div className="space-y-2">
          {nurses.map((n, idx) => {
            const isOpen = expanded === n.id;
            const nurseQuals = quals[n.id] ?? [];
            const nurseSched = (schedules[n.id] ?? []).sort((a, b) => a.weekday - b.weekday);
            return (
              <div key={n.id}
                draggable
                onDragStart={() => setDragIndex(idx)}
                onDragOver={(e) => { e.preventDefault(); setOverIndex(idx); }}
                onDragLeave={() => setOverIndex((o) => (o === idx ? null : o))}
                onDrop={() => handleDrop(idx)}
                onDragEnd={() => { setDragIndex(null); setOverIndex(null); }}
                className={`rounded-xl border transition-colors ${
                  dragIndex === idx ? 'opacity-40' : overIndex === idx ? 'border-teal-500 ring-2 ring-teal-500/20' : ''
                } ${isOpen ? 'border-teal-300 bg-teal-50/30' : 'border-slate-200'}`}>
                <div className="flex items-center">
                  <span className="pl-3 pr-1 text-slate-300 cursor-grab active:cursor-grabbing touch-none" title="Drag to reorder">
                    <GripVertical className="w-4 h-4" />
                  </span>
                  <button type="button" onClick={() => setExpanded(isOpen ? null : n.id)}
                    className="flex flex-1 items-center justify-between gap-3 pr-4 py-3 text-left">
                    <div>
                      <p className={`font-medium ${n.active ? 'text-slate-900' : 'text-slate-400'}`}>
                        {n.full_name}
                        {!n.active && <span className="ml-2 text-xs font-normal uppercase tracking-wide">inactive</span>}
                        {n.active && !n.on_duty && <span className="ml-2 text-xs font-normal uppercase tracking-wide text-amber-600">off duty</span>}
                      </p>
                      <p className="text-xs text-slate-500">
                        {nurseQuals.length} service{nurseQuals.length !== 1 ? 's' : ''} · {nurseSched.length} shift{nurseSched.length !== 1 ? 's' : ''}/week
                      </p>
                    </div>
                    <span className="text-xs text-slate-400">{isOpen ? 'Close' : 'Manage'}</span>
                  </button>
                </div>

                {isOpen && (
                  <div className="border-t border-teal-100 px-4 py-4 space-y-5">
                    <div>
                      <p className="flex items-center gap-1.5 text-sm font-medium text-slate-700 mb-2">
                        <Power className="w-4 h-4 text-teal-600" /> Duty status
                      </p>
                      <div className="flex items-center gap-2">
                        <button type="button" onClick={() => !n.on_duty && toggleDuty(n)}
                          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                            n.on_duty ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-emerald-400'
                          }`}>
                          On duty
                        </button>
                        <button type="button" onClick={() => n.on_duty && toggleDuty(n)}
                          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                            !n.on_duty ? 'border-amber-600 bg-amber-600 text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-amber-400'
                          }`}>
                          Off duty
                        </button>
                      </div>
                      <p className="text-xs text-slate-500 mt-2">Off-duty nurses are hidden from patient slot search until switched back on duty.</p>
                    </div>

                    <div>
                      <p className="flex items-center gap-1.5 text-sm font-medium text-slate-700 mb-2">
                        <Stethoscope className="w-4 h-4 text-teal-600" /> Qualified services
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {services.map((s) => {
                          const on = nurseQuals.includes(s.id);
                          return (
                            <button key={s.id} type="button" onClick={() => toggleQualification(n.id, s.id)}
                              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                                on ? 'border-teal-600 bg-teal-600 text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-teal-400'
                              }`}>
                              {s.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <p className="flex items-center gap-1.5 text-sm font-medium text-slate-700 mb-2">
                        <Clock className="w-4 h-4 text-teal-600" /> Weekly working hours
                      </p>
                      {nurseSched.length === 0 ? (
                        <p className="text-sm text-slate-500 mb-2">No working hours set — the nurse won't appear in availability yet.</p>
                      ) : (
                        <ul className="space-y-1.5 mb-3">
                          {nurseSched.map((r, i) => (
                            <li key={i} className="flex items-center justify-between rounded-lg bg-white border border-slate-200 px-3 py-2 text-sm">
                              <span className="text-slate-800">
                                <span className="font-medium">{WEEKDAYS[r.weekday]}</span> · {r.start_time.slice(0, 5)}–{r.end_time.slice(0, 5)}
                              </span>
                              <button onClick={() => removeSchedule(n.id, r)} className="text-red-500 hover:text-red-700" title="Remove">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      <form onSubmit={(e) => addSchedule(n.id, e)} className="flex flex-wrap items-end gap-2">
                        <label className="block">
                          <span className="label !mb-1 text-xs">Day</span>
                          <select value={newDay} onChange={(e) => setNewDay(e.target.value)} className="input !w-auto text-sm">
                            {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                          </select>
                        </label>
                        <label className="block">
                          <span className="label !mb-1 text-xs">From</span>
                          <input type="time" value={newStart} onChange={(e) => setNewStart(e.target.value)} className="input !w-28 text-sm" />
                        </label>
                        <label className="block">
                          <span className="label !mb-1 text-xs">Until</span>
                          <input type="time" value={newEnd} onChange={(e) => setNewEnd(e.target.value)} className="input !w-28 text-sm" />
                        </label>
                        <button type="submit" className="btn-secondary text-sm h-10">
                          <Plus className="w-4 h-4" /> Add
                        </button>
                      </form>
                    </div>

                    <button onClick={() => toggleActive(n)} className="btn-ghost text-sm">
                      <Power className="w-4 h-4" />
                      {n.active ? 'Deactivate (remove from team)' : 'Reactivate'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
