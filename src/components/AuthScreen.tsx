import { useState } from 'react';
import { HeartPulse, Loader2, LogIn, Mail, UserPlus, AlertTriangle } from 'lucide-react';
import { supabase } from '@/lib/supabase';

export default function AuthScreen() {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInfo(null);

    try {
      const { error: err } = mode === 'signin'
        ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
        : await supabase.auth.signUp({ email: email.trim(), password });

      setLoading(false);
      if (err) {
        if (err.message.includes('already registered')) {
          setError('That email already has an account. Try signing in instead.');
        } else if (err.message.includes('weak_password') || err.message.toLowerCase().includes('weak')) {
          setError('That password is too easy to guess. Please use at least 8 characters with a mix of letters and numbers.');
        } else if (err.message.includes('Password should be')) {
          setError(err.message.replace('Password should be', 'Password should be'));
        } else if (err.message.includes('Invalid login')) {
          setError('Wrong email or password. Please try again.');
        } else {
          setError(err.message || 'Something went wrong. Please try again.');
        }
        return;
      }
      if (mode === 'signup') {
        setInfo('Account created — you are signed in.');
      }
    } catch {
      setLoading(false);
      setError('Could not connect to sign in. Please try again.');
    }
  }

  return (
    <div className="min-h-screen relative flex items-center justify-center px-4 overflow-hidden">
      <img src="https://images.pexels.com/photos/7345460/pexels-photo-7345460.jpeg?auto=compress&cs=tinysrgb&w=1600"
        alt="" aria-hidden
        className="absolute inset-0 w-full h-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-br from-slate-900/80 via-teal-900/70 to-slate-900/85" />
      <RoboDoctor />
      <div className="relative w-full max-w-md py-10">
        <div className="text-center mb-8">
          <span className="inline-flex w-14 h-14 rounded-2xl bg-teal-600 items-center justify-center mb-4 shadow-lg">
            <HeartPulse className="w-8 h-8 text-white" />
          </span>
          <h1 className="text-2xl font-semibold text-white drop-shadow">Welcome to CareSync</h1>
          <p className="text-sm text-teal-100/90 mt-1">Sign in to see your bookings and medications</p>
        </div>

        <div className="card shadow-2xl">
          <div className="flex rounded-xl bg-slate-100 p-1 mb-6">
            <button type="button" onClick={() => { setMode('signin'); setError(null); }}
              className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-medium transition-all ${
                mode === 'signin' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}>
              <LogIn className="w-4 h-4" /> Sign in
            </button>
            <button type="button" onClick={() => { setMode('signup'); setError(null); }}
              className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-medium transition-all ${
                mode === 'signup' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
              }`}>
              <UserPlus className="w-4 h-4" /> Create account
            </button>
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> {error}
            </div>
          )}
          {info && (
            <div className="mb-4 rounded-xl bg-teal-50 border border-teal-200 px-4 py-3 text-sm text-teal-800">{info}</div>
          )}

          <form onSubmit={handleSubmit}>
            <label className="block mb-4">
              <span className="label"><Mail className="w-4 h-4" /> Email</span>
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
                className="input" placeholder="you@example.com" autoComplete="email" />
            </label>
            <label className="block mb-6">
              <span className="label">Password</span>
              <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)}
                className="input" placeholder={mode === 'signup' ? 'At least 8 characters, with letters and numbers' : 'Your password'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
            </label>
            <button type="submit" disabled={loading} className="btn-primary w-full justify-center">
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {mode === 'signin' ? 'Sign in' : 'Create account'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

function RoboDoctor() {
  return (
    <div className="pointer-events-none absolute z-10 bottom-4 right-3 flex justify-end sm:bottom-auto sm:right-[4%] sm:top-1/2 sm:-translate-y-1/2 md:right-[10%] lg:right-[16%]">
      <div className="robo-doctor relative w-40 sm:w-56 md:w-64">
        <img src="/image.png" alt="Friendly CareSync robo doctor waving hello" className="robo-doctor-image w-full drop-shadow-2xl" />
        <span className="robo-wave-ring absolute left-[17%] top-[38%] h-8 w-8 rounded-full border-2 border-teal-200/80" aria-hidden="true" />
        <span className="robo-wave-mark absolute left-[11%] top-[31%] text-2xl font-bold text-teal-100" aria-hidden="true">Hi</span>
        <p className="mt-1 text-center text-xs font-medium text-teal-100 drop-shadow sm:text-left">
          Hi! Robo-Care is ready to help.
        </p>
      </div>
    </div>
  );
}
