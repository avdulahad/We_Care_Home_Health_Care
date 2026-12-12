import { useEffect, useState } from 'react';
import {
  HeartPulse, LayoutDashboard, CalendarPlus, CalendarCheck, LogOut, Loader2, ShieldCheck, Home, Info, Moon, Sun,
  Stethoscope, X, Phone, Mail, MessageCircle, Activity, MessageSquareHeart, FileSearch,
} from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import HomePage from '@/components/HomePage';
import AboutPage from '@/components/AboutPage';
import PatientBooking from '@/components/PatientBooking';
import AdminDashboard from '@/components/AdminDashboard';
import MyBookings from '@/components/MyBookings';
import AuthScreen from '@/components/AuthScreen';
import DoctorGate from '@/components/DoctorGate';
import SymptomAssessment from '@/components/SymptomAssessment';
import CareChatAssistant from '@/components/CareChatAssistant';
import MedicalReportReader from '@/components/MedicalReportReader';
import { supabase } from '@/lib/supabase';
import type { BookingPrefill, Nurse } from '@/lib/types';

type Tab = 'home' | 'patient' | 'symptoms' | 'chat' | 'records' | 'mybookings' | 'admin' | 'about';

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [tab, setTab] = useState<Tab>('home');
  const [nurses, setNurses] = useState<Nurse[]>([]);
  const [isDoctor, setIsDoctor] = useState(false);
  const [showDoctorGate, setShowDoctorGate] = useState(false);
  const [showContact, setShowContact] = useState(false);
  const [bookingPrefill, setBookingPrefill] = useState<BookingPrefill | null>(null);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('caresync-theme') === 'dark');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    supabase.from('nurses').select('*').eq('active', true).order('full_name')
      .then(({ data }) => setNurses(data ?? []));
  }, [session]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('caresync-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    if (!session) { setIsDoctor(false); return; }
    (async () => {
      const { data } = await supabase.rpc('get_my_role');
      setIsDoctor(data === 'doctor');
    })();
  }, [session]);

  async function signOut() {
    await supabase.auth.signOut();
    setTab('home');
    setShowDoctorGate(false);
  }

  function openAdmin() {
    if (isDoctor) { setTab('admin'); return; }
    setShowDoctorGate(true);
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#eefafa] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
      </div>
    );
  }

  if (!session) {
    return <AuthScreen />;
  }

  const email = session.user.email ?? 'Patient';

  return (
    <div className="min-h-screen bg-[#eefafa] text-slate-900 transition-colors dark:bg-deep-teal-950 dark:text-teal-50">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-teal-900 dark:bg-deep-teal-950/90">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-teal-600 flex items-center justify-center">
              <HeartPulse className="w-5 h-5 text-white" />
            </span>
            <div>
              <p className="font-semibold leading-tight dark:text-white">CareSync</p>
              <p className="text-xs text-slate-500 leading-tight truncate max-w-40 dark:text-teal-200">{email}</p>
            </div>
          </div>
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <nav className="flex max-w-[calc(100vw-150px)] overflow-x-auto rounded-xl bg-slate-100 p-1 dark:bg-deep-teal-900">
              <button
                onClick={() => { setTab('home'); setShowDoctorGate(false); }}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all ${
                  tab === 'home' && !showDoctorGate ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}>
                <Home className="w-4 h-4" /> Home
              </button>
              <button
                onClick={() => { setTab('patient'); setShowDoctorGate(false); }}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all ${
                  tab === 'patient' && !showDoctorGate ? 'bg-white text-slate-900 shadow-sm dark:bg-teal-800 dark:text-white' : 'text-slate-500 hover:text-slate-700 dark:text-teal-200 dark:hover:text-white'
                }`}>
                <CalendarPlus className="w-4 h-4" /> Book a visit
              </button>
              <button
                onClick={() => { setTab('symptoms'); setShowDoctorGate(false); }}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all ${
                  tab === 'symptoms' && !showDoctorGate ? 'bg-white text-slate-900 shadow-sm dark:bg-teal-800 dark:text-white' : 'text-slate-500 hover:text-slate-700 dark:text-teal-200 dark:hover:text-white'
                }`}>
                <Activity className="w-4 h-4" /> Symptom Check
              </button>
              <button
                onClick={() => { setTab('chat'); setShowDoctorGate(false); }}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all ${
                  tab === 'chat' && !showDoctorGate ? 'bg-white text-slate-900 shadow-sm dark:bg-teal-800 dark:text-white' : 'text-slate-500 hover:text-slate-700 dark:text-teal-200 dark:hover:text-white'
                }`}>
                <MessageSquareHeart className="w-4 h-4" /> Care Chat
              </button>
              <button
                onClick={() => { setTab('records'); setShowDoctorGate(false); }}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all ${
                  tab === 'records' && !showDoctorGate ? 'bg-white text-slate-900 shadow-sm dark:bg-teal-800 dark:text-white' : 'text-slate-500 hover:text-slate-700 dark:text-teal-200 dark:hover:text-white'
                }`}>
                <FileSearch className="w-4 h-4" /> Report Reader
              </button>
              <button
                onClick={() => { setTab('mybookings'); setShowDoctorGate(false); }}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all ${
                  tab === 'mybookings' && !showDoctorGate ? 'bg-white text-slate-900 shadow-sm dark:bg-teal-800 dark:text-white' : 'text-slate-500 hover:text-slate-700 dark:text-teal-200 dark:hover:text-white'
                }`}>
                <CalendarCheck className="w-4 h-4" /> My Bookings
              </button>
              <button
                onClick={openAdmin}
                className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all ${
                  tab === 'admin' || showDoctorGate ? 'bg-white text-slate-900 shadow-sm dark:bg-teal-800 dark:text-white' : 'text-slate-500 hover:text-slate-700 dark:text-teal-200 dark:hover:text-white'
                }`}>
                <LayoutDashboard className="w-4 h-4" /> Admin
                {isDoctor && <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />}
              </button>
              <button
                onClick={() => { setTab('about'); setShowDoctorGate(false); }}
                className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all ${
                  tab === 'about' && !showDoctorGate ? 'bg-white text-slate-900 shadow-sm dark:bg-teal-800 dark:text-white' : 'text-slate-500 hover:text-slate-700 dark:text-teal-200 dark:hover:text-white'
                }`}>
                <Info className="w-4 h-4" /> About
              </button>
            </nav>
            <button onClick={() => setDarkMode((value) => !value)} title={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-teal-700 dark:border-teal-800 dark:text-teal-200 dark:hover:bg-teal-900 dark:hover:text-white">
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button onClick={signOut} title="Sign out"
              className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors dark:text-teal-200 dark:hover:bg-teal-900 dark:hover:text-white">
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8 sm:py-10">
        {showDoctorGate ? (
          <DoctorGate
            onDoctor={() => { setIsDoctor(true); setShowDoctorGate(false); setTab('admin'); }}
            onBack={() => setShowDoctorGate(false)}
          />
        ) : (
          <>
            {tab === 'home' && (
              <HomePage
                onNavigate={(t) => {
                  if (t === 'admin' && !isDoctor) { setShowDoctorGate(true); return; }
                  setTab(t);
                }}
              />
            )}
            {tab === 'patient' && (
              <PatientBooking
                nurses={nurses}
                userEmail={email}
                prefill={bookingPrefill}
                onClearPrefill={() => setBookingPrefill(null)}
              />
            )}
            {tab === 'symptoms' && (
              <SymptomAssessment
                onBookVisit={() => setTab('patient')}
                onGoHome={() => setTab('home')}
              />
            )}
            {tab === 'chat' && (
              <CareChatAssistant
                userId={session.user.id}
                nurses={nurses}
                onBookVisit={() => setTab('patient')}
                onOpenSymptoms={() => setTab('symptoms')}
                onContactDoctor={() => setShowContact(true)}
              />
            )}
            {tab === 'records' && (
              <MedicalReportReader
                userId={session.user.id}
                userEmail={email}
                onBookVisit={(prefill) => {
                  if (prefill) setBookingPrefill(prefill);
                  setTab('patient');
                }}
                onOpenChat={() => setTab('chat')}
              />
            )}
            {tab === 'mybookings' && <MyBookings userId={session.user.id} userEmail={email} nurses={nurses} />}
            {tab === 'about' && <AboutPage />}
            {tab === 'admin' && isDoctor && <AdminDashboard nurses={nurses} />}
          </>
        )}
      </main>

      <div className="fixed bottom-5 right-5 z-40 flex items-center gap-2.5">
        {tab !== 'chat' && (
          <button
            onClick={() => { setTab('chat'); setShowDoctorGate(false); }}
            title="Open CareSync AI Assistant"
            className="flex items-center gap-2 rounded-2xl border border-teal-200 bg-white px-4 py-3 text-sm font-semibold text-teal-800 shadow-lg transition-all hover:-translate-y-0.5 hover:bg-teal-50 dark:border-teal-700 dark:bg-deep-teal-900 dark:text-teal-100 dark:hover:bg-teal-800"
          >
            <MessageSquareHeart className="w-5 h-5 text-teal-600 dark:text-teal-300" />
            <span className="hidden sm:inline">Care Chat</span>
          </button>
        )}
        <button
          onClick={() => setShowContact(true)}
          title="Contact the doctor"
          className="flex items-center gap-2 rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-teal-600/30 transition-all hover:-translate-y-0.5 hover:bg-teal-700 hover:shadow-xl hover:shadow-teal-600/40"
        >
          <Stethoscope className="w-5 h-5" />
          <span className="hidden sm:inline">Contact the doctor</span>
        </button>
      </div>

      {showContact && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-4 sm:items-center"
          onClick={() => setShowContact(false)}
        >
          <div className="w-full max-w-sm card" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                <Stethoscope className="w-5 h-5 text-teal-600" /> Contact the doctor
              </h3>
              <button onClick={() => setShowContact(false)} className="text-slate-400 hover:text-slate-600" aria-label="Close">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-slate-500 mb-4">
              Reach your care doctor directly for anything urgent that can't wait for your next visit.
            </p>
            <div className="space-y-2">
              <a href="tel:+15550142088" className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium text-slate-800 transition-colors hover:border-teal-300 hover:bg-teal-50">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-100 text-teal-700"><Phone className="w-4 h-4" /></span>
                <span>Call the clinic<span className="block text-xs font-normal text-slate-500">+1 (555) 014-2088</span></span>
              </a>
              <a href="mailto:doctor@caresync.health" className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium text-slate-800 transition-colors hover:border-teal-300 hover:bg-teal-50">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-100 text-teal-700"><Mail className="w-4 h-4" /></span>
                <span>Email the doctor<span className="block text-xs font-normal text-slate-500">doctor@caresync.health</span></span>
              </a>
              <a href="https://wa.me/15550142088" target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm font-medium text-slate-800 transition-colors hover:border-teal-300 hover:bg-teal-50">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-100 text-teal-700"><MessageCircle className="w-4 h-4" /></span>
                <span>Message on WhatsApp<span className="block text-xs font-normal text-slate-500">Replies within the hour</span></span>
              </a>
            </div>
            <p className="mt-4 text-xs text-slate-400">
              For life-threatening emergencies, call 911 or use the Emergency button on the home page.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
