import { setCookieSignOutBarrier } from '../../services/authMode';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { AuthLayout } from '../../mainComponents/auth/AuthLayout';
import { authClient, authRequest, authReturnTo } from '../../services/authClient';

type Mode='login'|'signup'|'verify-email'|'forgot-password'|'reset-password'|'mfa'|'consent';
const titles:Record<Mode,string>={login:'Welcome back',signup:'Create your account','verify-email':'Check your inbox','forgot-password':'Reset your password','reset-password':'Choose a new password',mfa:'Verify your sign-in',consent:'Review your account terms'};

function googleSignInError(code: string | null) {
 if (code === 'google_migration_not_allowed') return 'This Google identity is not approved for migration. Contact EzBoss support to verify your existing account.';
 if (code === 'account_not_linked') return 'An EzBoss sign-in already uses this email. Sign in with that method and link Google in account security.';
 if (code === 'signup_disabled') return 'Google sign-in requires an existing EzBoss account linked to this Google account. Use your usual sign-in method.';
 if (code === 'SOCIAL_MFA_CONTINUATION_REQUIRED') return 'Use your EzBoss password and authenticator to sign in.';
 if (code === 'access_denied') return 'Google sign-in was cancelled or access was denied.';
 return 'Google sign-in could not finish. Try again or use your usual sign-in method.';
}
export function GoogleSignInComplete() {
 const [error,setError]=useState('');
 const next=authReturnTo();
 useEffect(()=>{
  let active=true;
  async function complete(){
   try {
    const current=await authRequest('/get-session');
    if(!current?.session?.id || !current?.user?.id)throw new Error('Google sign-in did not establish an EzBoss session. Please sign in again.');
    const config=await authRequest('/ezboss/config');
    if(!config || !('termsVersion' in config))throw new Error('Unable to load your account terms. Please try again.');
    if(config.googleMigrationEnabled===true){
     const headers={'X-EzBoss-Identity':current.user.id,'X-EzBoss-Session':current.session.id,'X-EzBoss-CSRF':'1'};
     const account=await fetch('/api/account/me',{headers,credentials:'same-origin',cache:'no-store'});
     // Existing memberships (including accounts that require a company selection)
     // follow normal workspace discovery. Only a pending identity needs migration.
     if(account.ok && (await account.json()).pendingIdentity===true){
      if(!active)return;
      const migration=await fetch('/api/account/google-migration',{method:'POST',headers,credentials:'same-origin'});
      if(!migration.ok)throw new Error('EzBoss could not match this Google sign-in to your existing workspace. Contact support to verify the migration mapping.');
     }else if(!account.ok && account.status!==409 && account.status!==403){
      throw new Error('Unable to check your existing workspace. Please try signing in again.');
     }
    }
    let destination=next;
    if(config.termsVersion){
     const status=await authRequest('/ezboss/status',{});
     if(typeof status?.legalAccepted!=='boolean')throw new Error('Unable to verify your account terms. Please try again.');
     if(!status.legalAccepted)destination='/auth/consent?returnTo='+encodeURIComponent(next);
    }
    if(!active)return;
    setCookieSignOutBarrier(false);
    window.location.replace(destination);
   }catch(failure){if(active)setError(failure instanceof Error?failure.message:'Google sign-in could not finish.');}
  }
  void complete();
  return()=>{active=false;};
 },[next]);
 return <main className="ez-auth-main"><section className="ez-auth-card-content">
  <h1>Completing Google sign-in</h1>
  {error&&<><p role="alert">{error}</p><Link to={'/login?returnTo='+encodeURIComponent(next)}>Back to sign in</Link></>}
 </section></main>;
}
export default function IdentityPage({mode}:{mode:Mode}) {
 const passwordId = useId();
 const location=useLocation();
 const [email,setEmail]=useState(''),[name,setName]=useState(''),[password,setPassword]=useState(''),[confirmation,setConfirmation]=useState(''),[code,setCode]=useState('');
 const [show,setShow]=useState(false),[accepted,setAccepted]=useState(false),[backup,setBackup]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const [config,setConfig]=useState<any>(null),[resendAfter,setResendAfter]=useState(0);
 const [retryCount,setRetryCount]=useState(0);
 const [configError,setConfigError]=useState(''),[configRequestId,setConfigRequestId]=useState('');
 const [configLoading,setConfigLoading]=useState(true);
 const [resetToken]=useState(()=>new URLSearchParams(window.location.search).get('token')||'');
 const errorRef=useRef<HTMLParagraphElement>(null),submitting=useRef(false);
 const next=authReturnTo();const suffix=`?returnTo=${encodeURIComponent(next)}`;
 const callbackParams = new URLSearchParams(location.search);
 const callbackError = mode === 'login' && callbackParams.get('googleSignInFailed') === '1'
   ? googleSignInError(callbackParams.get('error')) : '';
 useEffect(()=>{
  let active=true;
  setConfigLoading(true);setConfigError('');setConfigRequestId('');
  authRequest('/ezboss/config').then(value=>{if(active)setConfig(value);}).catch((failure:unknown)=>{
   if(!active)return;
   setConfigError(failure instanceof Error ? failure.message : 'Authentication configuration is temporarily unavailable.');
   const requestId=(failure as {requestId?:unknown})?.requestId;
   if(typeof requestId==='string')setConfigRequestId(requestId);
  }).finally(()=>{if(active)setConfigLoading(false);});
  return()=>{active=false;};
 },[retryCount]);
 const retryConfig=()=>{setError('');setRetryCount(count=>count+1);};
 const configFailure=configError && <div className="ez-identity-form">
  <p role="alert">{configError}</p>
  {configRequestId&&<p>Request ID {configRequestId}</p>}
  <button type="button" className="ez-auth-primary" disabled={configLoading} onClick={retryConfig}>Retry authentication configuration</button>
 </div>;
 useEffect(()=>{if(mode==='reset-password' && resetToken)window.history.replaceState({},'',window.location.pathname+suffix);},[mode,resetToken,suffix]);
 useEffect(()=>{if(error)errorRef.current?.focus();},[error]);
 useEffect(()=>{if(!resendAfter)return;const timer=setTimeout(()=>setResendAfter(0),Math.max(0,resendAfter-Date.now()));return()=>clearTimeout(timer);},[resendAfter]);
 async function finish(){const current=await authRequest('/get-session');if(!current?.session?.id)throw new Error('Sign in again to continue.');setCookieSignOutBarrier(false);await authClient.getSession();if(mode!=='consent' && config?.termsVersion){const status=await authRequest('/ezboss/status',{});if(!status.legalAccepted){window.location.assign('/auth/consent'+suffix);return;}}window.location.replace(next);}
 async function submit(event:FormEvent){
  event.preventDefault();if(submitting.current)return;submitting.current=true;setBusy(true);setError('');setMessage('');
  try{
   if((mode==='signup'||mode==='reset-password') && (password!==confirmation || password.length<12 || password.length>128))throw new Error('Use 12–128 characters and make both passwords match.');
   if(mode==='login'){
    const result=await authRequest('/sign-in/email',{email,password});setPassword('');
    if(result.twoFactorRedirect)window.location.assign('/mfa'+suffix);else await finish();
   }else if(mode==='signup'){
    if(!accepted || !config?.termsVersion || !config?.privacyVersion)throw new Error('Review and accept the published terms and privacy policy.');
    await authRequest('/sign-up/email',{name,email,password,acceptedTermsVersion:config.termsVersion,acceptedPrivacyVersion:config.privacyVersion,callbackURL:window.location.origin+'/verify-email'+suffix});
    setPassword('');setConfirmation('');window.location.assign('/verify-email'+suffix);
   }else if(mode==='verify-email'){
    await authRequest('/send-verification-email',{email,callbackURL:window.location.origin+'/verify-email'+suffix});setResendAfter(Date.now()+60000);setMessage('If verification is needed, an email will arrive shortly. Check your inbox and spam folder.');
   }else if(mode==='forgot-password'){
    await authRequest('/request-password-reset',{email,redirectTo:window.location.origin+'/reset-password'+suffix});setMessage('If this address can be used for recovery, an email will arrive shortly.');
   }else if(mode==='reset-password'){
    if(!resetToken)throw new Error('This recovery link is missing or expired. Request a new link.');
    await authRequest('/reset-password',{token:resetToken,newPassword:password});setPassword('');setConfirmation('');setMessage('Password updated. You can now sign in.');
   }else if(mode==='consent'){
    if(!accepted)throw new Error('Review and accept the current documents.');
    await authRequest('/ezboss/consent',{termsVersion:config.termsVersion,privacyVersion:config.privacyVersion});await finish();
   }else{
    await authRequest(backup?'/two-factor/verify-backup-code':'/two-factor/verify-totp',{code,trustDevice:false});setCode('');await finish();
   }
  }catch(failure){setPassword('');setConfirmation('');setCode('');setError(failure instanceof Error?failure.message:'Unable to complete authentication.');}
  finally{submitting.current=false;setBusy(false);}
 }
 const needsEmail=['login','signup','verify-email','forgot-password'].includes(mode);
 const needsPassword=['login','signup','reset-password'].includes(mode);
 async function alternative(action:()=>Promise<unknown>){if(submitting.current)return;submitting.current=true;setBusy(true);setError('');try{const result:any=await action();if(result?.error)throw new Error('Sign-in could not finish. Please try again.');if(result?.data?.redirect!==true)await finish();}catch{setError('Sign-in was cancelled or could not finish. Please try again.');}finally{submitting.current=false;setBusy(false);}}
 return <AuthLayout title={titles[mode]} subtitle={mode==='signup'?'Create your identity first. Company setup comes later.':mode==='mfa'?'Enter a current authenticator code or use a recovery code.':'Use your EzBoss account to continue.'}>
  {configFailure}
  <form onSubmit={submit} className="ez-identity-form" aria-busy={busy} key={location.pathname}>
   {(error || callbackError)&&<p role="alert" tabIndex={-1} ref={errorRef}>{error || callbackError}</p>}{message&&<p role="status">{message}</p>}
   {mode==='signup'&&<label>Full name<input name="name" autoComplete="name" required maxLength={160} value={name} onChange={e=>setName(e.target.value)} /></label>}
   {needsEmail&&<label>Email<input type="email" name="email" autoComplete="username" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} /></label>}
   {needsPassword && <>
    <div className="ez-identity-password-field">
     <label htmlFor={passwordId}>Password</label>
     <div className={mode === 'login' ? 'ez-identity-password' : undefined}>
      <input id={passwordId} type={show ? 'text' : 'password'} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'login' ? 1 : 12} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} />
      {mode === 'login' && (
       <button
        className="ez-identity-password-toggle"
        type="button"
        aria-label={show ? 'Hide password' : 'Show password'}
        onClick={() => setShow(visible => !visible)}
       >
        {show ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
       </button>
      )}
     </div>
    </div>
    {mode !== 'login' && <button className="ez-identity-link" type="button" aria-pressed={show} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'} password</button>}
   </>}
   {(mode==='signup'||mode==='reset-password')&&<><p className="ez-auth-help">Use 12–128 characters. Password managers and paste are supported.</p><label>Confirm password<input type={show?'text':'password'} autoComplete="new-password" required value={confirmation} onChange={e=>setConfirmation(e.target.value)} /></label></>}
   {mode==='mfa'&&<><label>{backup?'Recovery code':'Authenticator code'}<input autoComplete="one-time-code" inputMode={backup?'text':'numeric'} required maxLength={128} value={code} onChange={e=>setCode(e.target.value)} /></label><button type="button" className="ez-identity-link" onClick={()=>{setBackup(!backup);setCode('');}}>{backup?'Use authenticator code':'Use a recovery code'}</button></>}
   {(mode==='signup'||mode==='consent')&&(config?.termsURL&&config?.privacyURL?<label className="ez-identity-check"><input type="checkbox" required checked={accepted} onChange={e=>setAccepted(e.target.checked)} /><span>I accept the <a href={config.termsURL} target="_blank" rel="noreferrer">terms</a> and <a href={config.privacyURL} target="_blank" rel="noreferrer">privacy policy</a>.</span></label>:<p role="status">{configLoading ? 'Loading account configuration…' : configError ? 'Retry loading the account configuration to continue.' : mode==='consent' ? 'Account terms are not configured. Contact EzBoss support to continue.' : 'Account creation will be available once the legal documents are published.'}</p>)}
   <button className="ez-auth-primary" type="submit" disabled={busy||!!resendAfter||((mode==='signup'||mode==='consent')&&!config?.termsVersion)}>{busy?'Please wait…':mode==='login'?'Sign in':mode==='signup'?'Create account':mode==='mfa'?'Verify':mode==='consent'?'Accept and continue':mode==='verify-email'?'Resend verification':mode==='forgot-password'?'Send recovery link':'Update password'}</button>
  </form>
  {mode === 'login' && (
   <div className="ez-identity-actions">
    {config?.providers?.includes('google') && (import.meta.env.DEV && import.meta.env.EZBOSS_LOCAL_GOOGLE_ID ? (
     <LocalGoogleLogin onCredential={(token, nonce) => void alternative(() =>
       authRequest('/sign-in/social', { provider: 'google', idToken: { token, nonce } })
     )} />
    ) : (
     <button type="button" className="ez-google-sign-in" disabled={busy} onClick={() => void alternative(() => authClient.signIn.social({
      provider: 'google',
      requestSignUp: config.googleMigrationEnabled === true,
      callbackURL: window.location.origin + '/auth/google/complete' + suffix,
      errorCallbackURL: window.location.origin + '/login' + suffix + '&googleSignInFailed=1',
     }))}>
      <img src="/brands/google/google-g.png" alt="" width="20" height="20" />
      Continue with Google
     </button>
    ))}
    <Link to={'/forgot-password' + suffix}>Forgot password?</Link>
   </div>
  )}
  <div className="ez-auth-alternate">{mode!=='login'&&<Link to={'/landing/login'+suffix}>Sign in</Link>}{mode!=='signup'&&<Link to={'/landing/signup'+suffix}>Create account</Link>}</div>
 </AuthLayout>;
}

type GoogleIdentity = {
  initialize(options: {client_id: string; nonce: string; callback: (data: {credential: string}) => void}): void;
  renderButton(element: HTMLElement, options: Record<string, string>): void;
};

function LocalGoogleLogin({onCredential}: {onCredential: (token: string, nonce: string) => void}) {
  const container = useRef<HTMLDivElement>(null);
  const latest = useRef(onCredential);
  latest.current = onCredential;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const target = container.current!;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onerror = () => setFailed(true);
    script.onload = () => {
      const identity = (window as Window & {google?: {accounts: {id: GoogleIdentity}}}).google?.accounts.id;
      if (!identity) return setFailed(true);
      const nonce = crypto.randomUUID();
      identity.initialize({
        client_id: import.meta.env.EZBOSS_LOCAL_GOOGLE_ID,
        nonce,
        callback: ({credential}) => {
          if (target.isConnected) latest.current(credential, nonce);
        },
      });
      identity.renderButton(target, {type: 'standard', size: 'large', text: 'continue_with'});
    };
    document.head.appendChild(script);
    return () => {
      script.onload = script.onerror = null;
      script.remove();
      target.replaceChildren();
    };
  }, []);
  return failed ? <p role="alert">Google sign-in could not load. Check your connection or use email.</p>
    : <div ref={container} className="flex justify-center" />;
}
