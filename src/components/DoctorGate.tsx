import { useState } from 'react';
import { ShieldCheck, Loader2, KeyRound, ArrowLeft } from 'lucide-react';
import { supabase } from '@/lib/supabase';

export default function DoctorGate({ onDoctor, onBack }: { onDoctor: () => void; onBack: () => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    setError(null);
    const { data, error: rpcErr } = await supabase.rpc('claim_role_with_code', { p_code: code.trim() });
    setBusy(false);
    if (rpcErr) { setError('Could not verify the code. Please try again.'); return; }
    if (data === 'doctor') { onDoctor(); return; }
    setError(data === 'error: invalid access code'
      ? 'That access code is not valid. Please check with your clinic administrator.'
      : 'Could not verify the code. Please try again.');
  }

  return (
    <div className="max-w-md mx-auto">
      <div className="card">
        <div className="flex items-center gap-3 mb-1">
          <span className="w-10 h-10 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-teal-600" />
          </span>
          <h2 className="text-lg font-semibold text-slate-900">Doctor access required</h2>
        </div>
        <p className="text-sm text-slate-500 mb-6">
          The admin portal is restricted to doctors. Enter the clinic access code once to unlock it on this account.
        </p>

        {error && (
          <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-800">{error}</div>
        )}

        <form onSubmit={submit} className="space-y-4">
          <label className="block">
            <span className="label">Access code</span>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="input pl-9"
                placeholder="Enter clinic access code"
                autoComplete="off"
              />
            </div>
          </label>
          <div className="flex items-center gap-2">
            <button type="submit" disabled={busy} className="btn-primary flex-1 justify-center">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              Unlock admin portal
            </button>
            <button type="button" onClick={onBack} className="btn-secondary">
              <ArrowLeft className="w-4 h-4" /> Back
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
