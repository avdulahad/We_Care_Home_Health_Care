import { useCallback, useEffect, useState } from 'react';
import {
  HeartPulse, CalendarPlus, CalendarCheck, LayoutDashboard, Megaphone, Siren, ChevronLeft, ChevronRight,
  Loader2, CheckCircle2, AlertTriangle, Info, UsersRound, Building2, HeartHandshake, BookOpen, Activity,
  MessageSquareHeart, FileSearch,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';

const SLIDES = [
  {
    src: 'https://images.pexels.com/photos/7551683/pexels-photo-7551683.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
    caption: 'Care that comes to your door',
  },
  {
    src: 'https://images.pexels.com/photos/7345465/pexels-photo-7345465.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
    caption: 'Qualified nurses, checked availability',
  },
  {
    src: 'https://images.pexels.com/photos/7551611/pexels-photo-7551611.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
    caption: 'Help with recovery, right at home',
  },
  {
    src: 'https://images.pexels.com/photos/8413336/pexels-photo-8413336.jpeg?auto=compress&cs=tinysrgb&h=650&w=940',
    caption: 'A familiar face you can trust',
  },
];

function AnimatedMetricValue({ target, suffix }: { target: number; suffix: string }) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    let frame = 0;
    const started = performance.now();
    const animate = (now: number) => {
      const progress = Math.min((now - started) / 900, 1);
      setValue(Math.round(target * (1 - Math.pow(1 - progress, 3))));
      if (progress < 1) frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [target]);

  return <>{value}{suffix}</>;
}

export default function HomePage({ onNavigate }: { onNavigate: (tab: 'patient' | 'symptoms' | 'chat' | 'records' | 'mybookings' | 'admin' | 'about') => void }) {
  const [slide, setSlide] = useState(0);
  const [showEmergency, setShowEmergency] = useState(false);
  const [emergencyMsg, setEmergencyMsg] = useState('');
  const [emergencyAddr, setEmergencyAddr] = useState('');
  const [sending, setSending] = useState(false);
  const [emergencyResult, setEmergencyResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [announcements, setAnnouncements] = useState<{ id: string; title: string; body: string }[]>([]);
  const [activeMetric, setActiveMetric] = useState(0);

  const next = useCallback(() => setSlide((s) => (s + 1) % SLIDES.length), []);
  const prev = useCallback(() => setSlide((s) => (s - 1 + SLIDES.length) % SLIDES.length), []);

  useEffect(() => {
    SLIDES.slice(1).forEach(({ src }) => {
      const image = new Image();
      image.decoding = 'async';
      image.src = src;
    });
  }, []);

  useEffect(() => {
    SLIDES.forEach(({ src }) => {
      const image = new Image();
      image.decoding = 'async';
      image.src = src;
    });
    const t = setInterval(next, 5000);
    return () => clearInterval(t);
  }, [next]);

  useEffect(() => {
    supabase.from('announcements').select('id, title, body').order('created_at', { ascending: false }).limit(3)
      .then(({ data }) => setAnnouncements((data ?? []) as { id: string; title: string; body: string }[]));
  }, []);

  async function sendEmergency() {
    setSending(true);
    setEmergencyResult(null);
    const { data, error } = await supabase.rpc('send_emergency_alert', {
      p_message: emergencyMsg.trim(), p_address: emergencyAddr.trim(),
    });
    setSending(false);
    if (error) { setEmergencyResult({ ok: false, text: 'Could not send the alert. Please try again or call your clinic.' }); return; }
    const res = Array.isArray(data) && data.length ? data[0] : null;
    if (res?.status === 'ok') {
      setEmergencyResult({ ok: true, text: res.nurse_name ? `Alert sent to your nurse, ${res.nurse_name}. She will reach out.` : res.message });
    } else {
      setEmergencyResult({ ok: false, text: res?.message ?? 'Could not send the alert. Please try again.' });
    }
  }

  const quickLinks = [
    { key: 'patient' as const, label: 'Book a visit', icon: CalendarPlus, cls: 'bg-teal-600 hover:bg-teal-700 text-white' },
    { key: 'symptoms' as const, label: 'Symptom Check', icon: Activity, cls: 'bg-white hover:bg-slate-50 text-slate-800 border border-slate-200' },
    { key: 'chat' as const, label: 'Care Chat', icon: MessageSquareHeart, cls: 'bg-white hover:bg-slate-50 text-slate-800 border border-slate-200' },
    { key: 'records' as const, label: 'Report Reader', icon: FileSearch, cls: 'bg-white hover:bg-slate-50 text-slate-800 border border-slate-200' },
    { key: 'mybookings' as const, label: 'My Bookings', icon: CalendarCheck, cls: 'bg-white hover:bg-slate-50 text-slate-800 border border-slate-200' },
    { key: 'admin' as const, label: 'Admin', icon: LayoutDashboard, cls: 'bg-white hover:bg-slate-50 text-slate-800 border border-slate-200' },
    { key: 'about' as const, label: 'Our mission', icon: HeartHandshake, cls: 'bg-white hover:bg-slate-50 text-slate-800 border border-slate-200' },
  ];

  const metrics = [
    { target: 8, suffix: '+', label: 'Nurses on the team', detail: 'Qualified people ready to bring care home.', icon: UsersRound },
    { target: 12, suffix: '', label: 'Partner institutions', detail: 'Care teams connected through one calmer workflow.', icon: Building2 },
    { target: 240, suffix: '+', label: 'Patients supported', detail: 'Visits coordinated with dignity and attention.', icon: HeartHandshake },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      {/* slider */}
      <section className="relative rounded-3xl overflow-hidden h-72 sm:h-96 group">
        {SLIDES.map((s, i) => (
          <img key={s.src} src={s.src} alt={s.caption} loading={i === 0 ? 'eager' : 'lazy'} decoding="async"
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-700 ${i === slide ? 'opacity-100' : 'opacity-0'}`} />
        ))}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-900/80 via-slate-900/20 to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-10 flex items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-4xl font-bold text-white leading-tight">
              <HeartPulse className="inline w-8 h-8 sm:w-10 sm:h-10 mr-2 -mt-1" />
              Home health care, made simple
            </h1>
            <p className="text-white/80 mt-2 text-sm sm:text-base">{SLIDES[slide].caption}</p>
          </div>
          <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
            <button onClick={prev} className="rounded-full bg-white/20 hover:bg-white/30 backdrop-blur p-2 text-white">
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button onClick={next} className="rounded-full bg-white/20 hover:bg-white/30 backdrop-blur p-2 text-white">
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="absolute top-4 right-4 flex gap-1.5">
          {SLIDES.map((_, i) => (
            <button key={i} onClick={() => setSlide(i)}
              className={`h-2 rounded-full transition-all ${i === slide ? 'w-6 bg-white' : 'w-2 bg-white/50'}`} />
          ))}
        </div>
      </section>

      {/* quick links */}
      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-7">

        {quickLinks.map(({ key, label, icon: Icon, cls }) => (
          <button key={key} onClick={() => onNavigate(key)}
            className={`flex items-center justify-center gap-1.5 rounded-2xl px-3 py-3.5 text-sm font-semibold shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md whitespace-nowrap ${cls}`}>
            <Icon className="w-4 h-4 shrink-0" /> {label}
          </button>
        ))}
      </section>

      {/* impact metrics */}
      <section className="grid gap-4 md:grid-cols-3">
        {metrics.map(({ target, suffix, label, detail, icon: Icon }, index) => (
          <button key={label} type="button" onClick={() => setActiveMetric(index)}
            className={`rounded-2xl border p-5 text-left transition-all hover:-translate-y-0.5 ${activeMetric === index ? 'border-teal-300 bg-teal-50 shadow-sm' : 'border-slate-200 bg-white hover:border-teal-200'}`}>
            <span className="flex items-center justify-between">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-deep-teal-100 text-deep-teal-800"><Icon className="h-5 w-5" /></span>
              <BookOpen className="h-4 w-4 text-teal-300" />
            </span>
            <span className="mt-5 block text-3xl font-semibold text-deep-teal-900"><AnimatedMetricValue target={target} suffix={suffix} /></span>
            <span className="mt-1 block text-sm font-semibold text-slate-900">{label}</span>
            {activeMetric === index && <span className="mt-2 block text-xs leading-5 text-slate-500">{detail}</span>}
          </button>
        ))}
      </section>

      {/* emergency + announcements */}
      <section className="grid gap-4 sm:grid-cols-2">
        <button onClick={() => { setShowEmergency(true); setEmergencyResult(null); }}
          className="flex items-center gap-4 rounded-2xl border-2 border-red-200 bg-red-50 px-6 py-5 text-left transition-all hover:-translate-y-0.5 hover:shadow-md">
          <span className="w-12 h-12 rounded-2xl bg-red-600 flex items-center justify-center shrink-0 animate-pulse">
            <Siren className="w-6 h-6 text-white" />
          </span>
          <span>
            <span className="block font-semibold text-red-900">Emergency</span>
            <span className="block text-sm text-red-700">Alert your nurse right away</span>
          </span>
        </button>

        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-5">
          <p className="flex items-center gap-2 font-semibold text-slate-900 mb-2">
            <Megaphone className="w-5 h-5 text-teal-600" /> Announcements
          </p>
          {announcements.length === 0 ? (
            <p className="text-sm text-slate-500 flex items-center gap-2">
              <Info className="w-4 h-4 shrink-0" /> No announcements right now.
            </p>
          ) : (
            <ul className="space-y-2">
              {announcements.map((a) => (
                <li key={a.id} className="text-sm">
                  <span className="font-medium text-slate-900">{a.title}</span>
                  <span className="block text-slate-500">{a.body}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* emergency popup */}
      {showEmergency && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => !sending && setShowEmergency(false)}>
          <div className="w-full max-w-md card" onClick={(e) => e.stopPropagation()}>
            {!emergencyResult ? (
              <>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                    <Siren className="w-5 h-5 text-red-600" /> Send emergency alert
                  </h3>
                  <button onClick={() => setShowEmergency(false)} className="text-slate-400 hover:text-slate-600">
                    <Info className="hidden" /><ChevronRight className="hidden" /><span aria-hidden>✕</span>
                  </button>
                </div>
                <p className="text-sm text-slate-500 mb-4">
                  We'll email your nurse immediately with your message. For life-threatening situations, always call 911 first.
                </p>
                <label className="block mb-4">
                  <span className="label">What's happening? (optional)</span>
                  <textarea value={emergencyMsg} onChange={(e) => setEmergencyMsg(e.target.value)}
                    className="input min-h-20" placeholder="e.g. I feel chest pain and dizzy" />
                </label>
                <label className="block mb-6">
                  <span className="label">Where are you? (optional)</span>
                  <input value={emergencyAddr} onChange={(e) => setEmergencyAddr(e.target.value)}
                    className="input" placeholder="Room or address" />
                </label>
                <div className="flex gap-3">
                  <button type="button" onClick={() => setShowEmergency(false)} className="btn-ghost">Close</button>
                  <button type="button" onClick={sendEmergency} disabled={sending} className="btn-danger flex-1 justify-center">
                    {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Siren className="w-4 h-4" />}
                    {sending ? 'Sending…' : 'Send alert'}
                  </button>
                </div>
              </>
            ) : (
              <div className="text-center py-6">
                {emergencyResult.ok
                  ? <CheckCircle2 className="w-12 h-12 text-teal-600 mx-auto mb-4" />
                  : <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-4" />}
                <p className="text-slate-800 mb-6">{emergencyResult.text}</p>
                <button onClick={() => setShowEmergency(false)} className="btn-primary mx-auto">Done</button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
