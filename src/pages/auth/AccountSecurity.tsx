import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { KeyRound, Smartphone, Monitor } from 'lucide-react';
import { setCookieSignOutBarrier } from '../../services/authMode';
import { authClient, authRequest } from '../../services/authClient';

type Setup = { totpURI: string; backupCodes: string[] };
type Method = { hasPassword: boolean; canAddPassword: boolean; googleConnected: boolean; email: string };
type Entry = { id: string; createdAt: string };
type Task = 'google' | 'setup' | 'verify' | 'send' | 'password' | 'passkey' | 'revoke';

function failure(task: Task, reason: unknown) {
  const {code, status} = (reason || {}) as {code?: string; status?: number};
  if (status === 429) return 'Too many attempts. Wait a few minutes before trying again.';
  if (task === 'passkey') {
    if (code === 'SESSION_NOT_FRESH') return 'Sign out and sign back in, then add your passkey within five minutes.';
    if (code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') return 'This passkey is already registered. Choose another passkey provider.';
    if (code === 'PASSKEY_BROWSER_UNAVAILABLE') return 'Open EzBoss over HTTPS in a browser that supports passkeys.';
    if (code === 'ERROR_CEREMONY_ABORTED') return 'Passkey setup stopped. Try again.';
    if (code === 'ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY' || code?.startsWith('ERROR_AUTHENTICATOR_')) {
      return 'Setup didn’t finish. Check your screen lock or Windows Hello PIN, then retry or choose another passkey provider.';
    }
  }
  if (status === 401) return 'Your session expired. Sign in again to continue.';
  if (code === 'INVALID_PASSWORD') return 'Incorrect EzBoss password. Check your password and try again.';
  if (code === 'TOTP_ALREADY_ENABLED') return 'An authenticator is already connected. Use its current EzBoss code.';
  if (code === 'MERGE_CODE_INVALID') return 'That email code is incorrect or expired. Try again or request another code.';
  if (code === 'TOTP_REPLAYED' || code === 'INVALID_CODE') return 'Wait for a new six-digit code in your authenticator and try again.';
  return {
    setup: 'Could not start setup. Check your connection and retry. If this continues, sign in again.',
    verify: 'Verification failed. Check the EzBoss code in your app and try again.',
    google: 'Could not open Google verification. Try again.',
    send: 'Could not send a code. Please try again.',
    password: 'Could not add a password. Request another email code and try again.',
    passkey: 'Could not add the passkey. Sign in again and retry. If this continues, contact support.',
    revoke: 'Could not revoke this session. Refresh and retry.',
  }[task];
}

export default function AccountSecurity() {
  const [loading,setLoading] = useState(true);
  const [method,setMethod] = useState<Method>();
  const [challenge,setChallenge] = useState('');
  const [password,setPassword] = useState('');
  const [code,setCode] = useState('');
  const [setup,setSetup] = useState<Setup>();
  const [qr,setQr] = useState('');
  const [enabled,setEnabled] = useState(false);
  const [current,setCurrent] = useState('');
  const [keys,setKeys] = useState<(Entry & {name?:string})[]>();
  const [sessions,setSessions] = useState<(Entry & {token:string})[]>();
  const [lastTask,setLastTask] = useState<Task>();
  const [busy,setBusy] = useState<Task>();
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');

  useEffect(() => {
    let live = true;
    const methods = authRequest('/ezboss/merge/status',{}).then(value => { if(live) setMethod(value); });
    const session = authRequest('/get-session').then(value => {
      if(live) {
        setCurrent(value?.session?.id);
        if(value?.user?.twoFactorEnabled) setEnabled(true);
      }
    });
    void Promise.allSettled([session,methods]).then(()=>{if(live) setLoading(false);});
    void authRequest('/passkey/list-user-passkeys').then(value => { if(live) setKeys(value); }).catch(()=>{});
    void authRequest('/list-sessions').then(value => { if(live) setSessions(value); }).catch(()=>{});
    return () => { live=false; };
  },[]);

  async function run(task:Task, operation:()=>Promise<void>) {
    if(busy) return;
    setLastTask(task);
    setBusy(task);
    setError('');
    setNotice('');
    try { await operation(); }
    catch(reason) {
      if((reason as {code?:string})?.code==='TOTP_ALREADY_ENABLED') setEnabled(true);
      if ((task==='send'||task==='password') && (reason as {code?:string})?.code==='MERGE_UNAVAILABLE') {
        setChallenge('');
        setMethod(await authRequest('/ezboss/merge/status',{}).catch(()=>undefined));
        setError('Your sign-in details changed or verification expired. Please try again.');
      } else setError(failure(task,reason));
    } finally {
      setBusy(undefined);
      setPassword('');
      setCode('');
    }
  }

  async function confirmGoogle() {
    const origin = window.location.origin;
    const suffix = '?returnTo=' + encodeURIComponent('/settings?tab=security');
    const result = await authClient.signIn.social({
      provider:'google', loginHint:method?.email,
      callbackURL:origin+'/auth/google/complete'+suffix,
      errorCallbackURL:origin+'/login'+suffix+'&googleSignInFailed=1',
    });
    if(result.error) throw new Error();
  }

  async function start() {
    const result:Setup = await authRequest('/two-factor/enable',{password,method:'totp'});
    if(!result?.totpURI || !Array.isArray(result.backupCodes)) throw new Error();
    setSetup(result);
    setQr(await QRCode.toDataURL(result.totpURI,{width:240,margin:3}).catch(()=>''));
  }

  const feedback = <>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
    {notice && <p role="status" className="rounded-lg bg-green-50 p-3 text-green-800">{notice}</p>}
  </>;
  const noPassword = method?.hasPassword === false;
  const task = setup ? 'verify' : noPassword ? challenge ? 'password' : 'send' : 'setup';
  const actions = {
    setup:start,
    verify:async()=>{
      await authRequest('/two-factor/verify-totp',{code});
      setEnabled(true);
      setQr('');
      setSessions(undefined);
    },
    send:async()=>{
      const result=await authRequest('/ezboss/merge/start',{kind:'password'});
      if(result.factor!=='email') throw new Error();
      setChallenge(result.id);
    },
    password:async()=>{
      await authRequest('/ezboss/merge/confirm',{kind:'password',id:challenge,code,newPassword:password});
      setMethod({...method!,hasPassword:true});
      setChallenge('');
      setNotice('Password added. Enter your new EzBoss password to start authenticator setup.');
    }
  };
  const labels={setup:'Set up authenticator',verify:'Verify authenticator',send:'Send email code',password:'Create EzBoss password'};
  const heading='flex items-center gap-2 text-base font-semibold text-slate-900';
  const panel='space-y-4 border-t border-slate-200 py-6';
  function addPasskey(thisDevice: boolean) {
    void run('passkey', async () => {
      if (!window.isSecureContext || !window.PublicKeyCredential || !navigator.credentials?.create) {
        throw {code: 'PASSKEY_BROWSER_UNAVAILABLE'};
      }
      const result = await authClient.passkey.addPasskey(thisDevice ? {authenticatorAttachment: 'platform'} : {});
      if (result.error) throw result.error;
      setNotice('Passkey added.');
      setKeys(await authRequest('/passkey/list-user-passkeys').catch(()=>undefined));
    });
  }

  const otherAction=lastTask==='passkey'||lastTask==='revoke';
  return <section className="rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-700 shadow-sm sm:px-6" aria-busy={!!busy}>
    <header className="py-5">
      <h2 className="text-xl font-semibold text-slate-900">Account security</h2>
      <p className="mt-1">Manage two-step verification, passkeys and signed-in devices.</p>
    </header>
    <div className={panel}>
      <h3 className={heading}><Smartphone size={20}/>Authenticator app</h3>
      <p>Use any authenticator app that generates six-digit time-based codes (TOTP). No Google account is required to use an authenticator.</p>
      {!otherAction && feedback}
      {loading ? <p role="status">Checking sign-in methods…</p> : enabled ? setup ? <>
        <p role="status" className="font-semibold text-green-800">Authenticator verified. Save your recovery codes now.</p>
        <p>Keep these codes private. Each works once. You won’t see them again after leaving this page.</p>
        <ul className="grid gap-2 rounded-lg bg-slate-50 p-4 sm:grid-cols-2">{setup.backupCodes.map(value=><li key={value}><code>{value}</code></li>)}</ul>
        <button className="btn-primary" onClick={()=>window.location.reload()}>I saved my recovery codes</button>
      </> : <p className="text-green-800">Connected. Use the current EzBoss code from your authenticator app.</p>
      : !method ? <p role="alert">Couldn’t check your sign-in methods. <button className="underline" onClick={()=>window.location.reload()}>Reload</button></p>
      : noPassword && !method.canAddPassword ? method.googleConnected ? <>
        <p className="break-words">Google is connected for {method.email}. Confirm this account with Google to add an EzBoss password. You’ll return here automatically.</p>
        <p>After setup, use your password and an authenticator code or a passkey. Google sign-in will be unavailable.</p>
        <button className="btn-primary" disabled={!!busy} onClick={()=>void run('google',confirmGoogle)}>Confirm with Google</button>
      </> : <p>This account has no EzBoss password. Contact account support to enable password sign-in before setup.</p>
      : <form className="max-w-lg space-y-4" onSubmit={event=>{event.preventDefault();void run(task,actions[task]);}}>
        {setup ? <>
          <p>{qr ? "Scan this QR code with your authenticator app" : "Use the manual setup key below"}, then enter the six-digit EzBoss code.</p>
          {qr && <img src={qr} width={240} height={240} alt="Private authenticator enrollment QR code"/>}
          <details open={!qr}><summary className="cursor-pointer font-medium text-orange-800">Manual setup</summary>
            <p>Enter this private setup key in your app and choose time-based codes.</p>
            <code className="block select-all break-all rounded bg-slate-100 p-3">{new URL(setup.totpURI).searchParams.get('secret')}</code>
          </details>
        </> : noPassword ? <p>{challenge?'Enter the code sent to your email within five minutes and choose a password of at least 12 characters.':'Google is connected. Create an EzBoss password first. We’ll email you a verification code. After setup, sign in with your password and an authenticator code or a passkey. Google sign-in will be unavailable.'}</p>
          : <p>Enter your EzBoss password to get a QR code. Once connected, sign in with your password and a code or use a passkey. {method.googleConnected && 'Google sign-in won’t be available.'}</p>}
        {(!setup && (!noPassword || challenge)) && <label className="block font-medium">{noPassword?'New EzBoss password':'Current password'}
          <input required minLength={noPassword?12:1} maxLength={128} className="security-input" type="password" autoComplete={noPassword?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)}/>
        </label>}
        {!setup && !noPassword && <a href="/forgot-password" className="block font-medium text-orange-800 underline">Forgot your password?</a>}
        {(setup || challenge) && <label className="block font-medium">{setup?'Authenticator code':'Email code'}
          <input required pattern="[0-9]{6}" maxLength={6} inputMode="numeric" autoComplete="one-time-code" className="security-input max-w-48 tracking-widest" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/>
        </label>}
        <div className="flex flex-wrap gap-3">
          <button className="btn-primary" disabled={!!busy}>{busy===task?'Working…':labels[task]}</button>
          {challenge && <button type="button" className="settings-secondary" disabled={!!busy} onClick={()=>void run('send',actions.send)}>Resend code</button>}
          {setup && <button type="button" className="settings-secondary" disabled={!!busy} onClick={()=>{setSetup(undefined);setQr('');setCode('');setError('');}}>Cancel</button>}
        </div>
      </form>}
    </div>
    {!setup && <>
      <div className={panel}>
        <h3 className={heading}><KeyRound size={20}/>Passkeys</h3>
        {lastTask==='passkey' && feedback}
        {keys?.map(key=><p key={key.id}>{key.name||'Passkey'} · Added {new Date(key.createdAt).toLocaleDateString()}</p>)}
        {keys===undefined && <p>Passkey list unavailable.</p>}
        <p>Add a passkey within five minutes of signing in. On Windows, you can use your Windows Hello PIN, face or fingerprint.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" disabled={!!busy} onClick={()=>addPasskey(true)}>Add a passkey on this device</button>
          <button type="button" className="settings-secondary" disabled={!!busy} onClick={()=>addPasskey(false)}>Choose a passkey provider</button>
        </div>
      </div>
      <div className={panel}>
        <h3 className={heading}><Monitor size={20}/>Sessions</h3>
        {lastTask==='revoke' && feedback}
        {sessions===undefined && <p>Session list unavailable. Refresh to retry.</p>}
        {sessions?.map(session=><div className="flex flex-wrap items-center justify-between gap-3" key={session.id}>
          <span>{session.id===current?'This session':'Signed in'} · {new Date(session.createdAt).toLocaleString()}</span>
          <button className="settings-danger" disabled={!!busy} onClick={()=>void run('revoke',async()=>{
            await authRequest('/revoke-session',{token:session.token});
            if(session.id===current){setCookieSignOutBarrier(true);window.location.replace('/landing/login');}
            else setSessions(list=>list?.filter(item=>item.id!==session.id));
          })}>Revoke session</button>
        </div>)}
        <p>Contact the account operator for factor removal or administrator recovery.</p>
      </div>
    </>}
  </section>;
}
