import { useEffect, useState } from 'react';
import { adminVerificationMessage, installAdminStepUpPresenter } from '../../services/security/adminStepUp';

import { betterAuthEnabled } from '../../services/authMode';

type Prompt = { action: (code?: string) => Promise<string>; resolve: (token: string) => void; reject: (error: Error) => void };
export function AdminStepUpDialog() {
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let current: Prompt | undefined;
    const uninstall = installAdminStepUpPresenter(action => new Promise((resolve, reject) => {
      setCode(''); setError('');
      current = { action, resolve, reject }; setPrompt(current);
    }));
    return () => { uninstall(); current?.reject(new Error('Verification was interrupted. The action was not retried.')); };
  }, []);
  if (!prompt) return null;
  const cancel = () => { prompt.reject(new Error('Verification cancelled. The action was not retried.')); setPrompt(null); };
  const verify = async (value?: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setCode('');
    try {
      prompt.resolve(await prompt.action(value));
      setPrompt(null);
    } catch (reason) {
      if (!betterAuthEnabled) {
        prompt.reject(new Error(adminVerificationMessage(reason)));
        setPrompt(null);
      } else if (value === undefined) {
        setError(adminVerificationMessage(reason));
      } else if ((reason as {status?: number})?.status === 403) {
        setError('Code rejected. Wait for a new EzBoss code or use your passkey.');
      } else {
        setError(reason instanceof Error ? reason.message : 'Verification failed. Please retry.');
      }
    } finally {
      setBusy(false);
    }
  };
  return <div role="dialog" aria-modal="true" aria-labelledby="admin-verification-title" className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4">
    <section className="max-h-full overflow-y-auto max-w-md rounded-xl bg-white p-6 shadow-xl">
      <h2 id="admin-verification-title" className="text-xl font-bold">Verify administrator access</h2>
      <p className="my-4">{betterAuthEnabled ? 'Choose a method to verify this session.' : 'Complete fresh phishing-resistant authentication to continue your pending action.'}</p>
      <button onClick={() => void verify()} disabled={busy} className="mr-3 min-h-11 rounded bg-orange-600 px-4 py-2 text-white">{betterAuthEnabled ? 'Use passkey' : 'Verify and continue'}</button>
      {betterAuthEnabled && <form className="my-4 space-y-3 border-t pt-4" onSubmit={event => {
        event.preventDefault();
        if (/^\d{6}$/.test(code)) void verify(code);
      }}>
        <label className="block">Or enter your authenticator app code
          <input className="mt-2 block w-full rounded border p-3 text-lg tracking-widest" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" disabled={busy} value={code} onChange={event => setCode(event.target.value.replace(/\D/g, ''))} />
        </label>
        <p className="text-sm">Use a fresh six-digit EzBoss code. You can enroll an authenticator in Settings → Security.</p>
        <button className="btn-primary min-h-11" disabled={busy || code.length !== 6}>Verify code</button>
      </form>}
      {busy && <p role="status">Verifying…</p>}
      {error && <p role="alert" className="my-3 text-red-700">{error}</p>}
      <button onClick={cancel} disabled={busy}>Cancel</button>
    </section>
  </div>;
}
