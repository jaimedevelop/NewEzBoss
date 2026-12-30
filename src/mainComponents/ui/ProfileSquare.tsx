import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftRight, Check, X, User, Pencil } from 'lucide-react';
import { BugReportButton } from '../../components/reports/BugReport';
import { useAuthContext } from '../../contexts/AuthContext';

import SignOutButton, { removeBrowserAccount } from './SignOutButton';
import { authRequest } from '../../services/authClient';
import { betterAuthEnabled, setCookieSignOutBarrier } from '../../services/authMode';
import { clearAccountBrowserData } from '../../services/security/browserStorage';

type Account = { id: string; email: string; image?: string | null };
const avatarKey = (id: string) => 'ezboss:account-avatar:' + id.replace(/\|/g, '_');

function savedAvatar(id: string) {
  try { return sessionStorage.getItem(avatarKey(id)); } catch { return null; }
}

function AccountLabel({ email, image }: Pick<Account, 'email' | 'image'>) {
  const text = useRef<HTMLSpanElement>(null);
  const [failed, setFailed] = useState<string>();

  useEffect(() => {
    const line = text.current!;
    const viewport = line.parentElement!;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let motion: Animation | undefined;
    function measure() {
      motion?.cancel();
      const distance = line.scrollWidth - viewport.clientWidth;
      if (distance <= 0 || reduced.matches) return;
      const duration = Math.max(3000, distance * 55) + 3000;
      const pause = 1500 / duration;
      motion = line.animate([
        { transform: 'translateX(0)', offset: pause },
        { transform: `translateX(-${distance}px)`, offset: 1 - pause },
        { transform: `translateX(-${distance}px)`, offset: 1 },
      ], { duration, iterations: Infinity, direction: 'alternate', easing: 'linear' });
    }
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(line);
    reduced.addEventListener('change', measure);
    return () => {
      observer.disconnect();
      reduced.removeEventListener('change', measure);
      motion?.cancel();
    };
  }, [email]);

  return (
    <>
      <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-600 text-xs font-semibold">
        {image && image !== failed
          ? <img src={image} alt="" referrerPolicy="no-referrer" onError={() => setFailed(image)} className="h-full w-full object-cover" />
          : email.charAt(0).toUpperCase()}
      </span>
      <span title={email} className="min-w-0 flex-1 overflow-hidden motion-reduce:overflow-x-auto">
        <span ref={text} className="block w-max whitespace-nowrap">{email}</span>
      </span>
    </>
  );
}

interface Props {
  sidebarOpen?: boolean;
  children?: ReactNode;
  onSignOut: () => void;
  signingOut: boolean;
}

// The incoming layer waits for the outgoing layer to finish fading.
const fadeIn = 'opacity-100 motion-safe:delay-75 motion-safe:ease-out';
const fadeOut = 'pointer-events-none opacity-0 motion-safe:ease-in';

const visibleLayer = `visible ${fadeIn}`;
const hiddenLayer = `invisible ${fadeOut}`;

const action = 'flex flex-col items-center justify-center gap-2 pt-5 text-sm font-semibold text-white motion-safe:transition-colors motion-safe:duration-150 hover:bg-slate-700 focus-visible:bg-slate-700 focus-visible:outline-orange-400 disabled:opacity-50';

export default function ProfileSquare({ sidebarOpen, onSignOut, signingOut, children }: Props) {
  const navigate = useNavigate();
  const { myPermissions, userProfile, currentUser, accountKind, canAccessPage } = useAuthContext();
  const fullName = [userProfile?.firstName, userProfile?.lastName].filter(Boolean).join(' ');
  const name = fullName || myPermissions?.displayName || currentUser?.displayName || '';
  const email = myPermissions?.email || currentUser?.email || '';
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [hover, setHover] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [open, setOpen] = useState(false);
  const split = hover || revealed || open;

  // Layout keys this component by user, so the list survives sidebar toggles only.
  const pending = useRef<Promise<Account[]> | null>(null);
  const loadedAt = useRef(0);

  useEffect(() => {
    if (!betterAuthEnabled || signingOut) return;
    if (open) setError('');
    if (Date.now() - loadedAt.current < 30_000) return;

    let cancelled = false;
    const request = pending.current ??= authRequest('/browser-accounts', { action: 'list' });
    request.then(list => {
      if (cancelled || pending.current !== request) return;
      pending.current = null;
      loadedAt.current = Date.now();
      setAccounts(list);
    }).catch(() => {
      if (cancelled || pending.current !== request) return;
      pending.current = null;
      setAccounts([]);
      if (open) setError('Could not load accounts. Reopen to retry.');
    });
    return () => { cancelled = true; };
  }, [open, signingOut]);

  async function changeAccount(id?: string) {
    setBusy(true);
    setError('');
    try {
      await authRequest('/browser-accounts', { action: id ? 'switch' : 'add', id });
      if (id) {
        clearAccountBrowserData();
        setCookieSignOutBarrier(false);
      }
      window.location.replace(id ? '/' : '/login');
    } catch (failure) {
      setBusy(false);
      setError((failure as { code?: string }).code === 'ACCOUNT_LIMIT'
        ? 'This browser already has 10 accounts.' : 'Could not change accounts. Try again.');
    }
  }

  async function removeAccount(account: Account) {
    if (!window.confirm(`Remove ${account.email} from this browser and sign out of it?`)) return;
    setBusy(true);
    setError('');
    try {
      await removeBrowserAccount(account.id);
      try { sessionStorage.removeItem(avatarKey(account.id)); } catch { /* Storage unavailable */ }
      pending.current = null;
      setAccounts(list => list.filter(item => item.id !== account.id));
    } catch {
      setError('Could not remove account. Try again.');
    } finally {
      setBusy(false);
    }
  }

  // Uploaded EzBoss photos live outside the identity provider.
  const photo = userProfile?.profilePictureUrl;
  const uid = currentUser?.uid;
  useEffect(() => {
    if (!betterAuthEnabled || !uid || !userProfile) return;
    try {
      if (photo) sessionStorage.setItem(avatarKey(uid), photo);
      else sessionStorage.removeItem(avatarKey(uid));
    } catch { /* Storage may be unavailable in private browsing. */ }
  }, [uid, photo, userProfile]);

  function dismiss() {
    setOpen(false);
    setRevealed(false);
    setHover(false);
  }

  useEffect(dismiss, [sidebarOpen]);

  useEffect(() => {
    if (!split) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) dismiss();
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [split]);

  return (
    <div className="relative">
      <div className="relative z-20"><BugReportButton /></div>
      <div ref={root} className="relative"
        onPointerEnter={event => { if (event.pointerType === 'mouse') setHover(true); }}
        onPointerLeave={() => setHover(false)}
        onFocus={event => { if (!trigger.current?.contains(event.target) && event.target.matches(':focus-visible')) setRevealed(true); }}
        onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) dismiss(); }}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            if (open) {
              setOpen(false);
              setRevealed(true);
              toggle.current?.focus();
            } else {
              trigger.current?.focus();
              dismiss();
            }
          }
        }}
      >
        <button ref={trigger} type="button" aria-label={`Profile actions for ${name || email}`}
          className={`flex w-full flex-col items-center gap-2 px-4 py-4 motion-safe:transition-opacity motion-safe:duration-75 ${split ? fadeOut : fadeIn}`}
          onClick={() => setRevealed(true)}>
          <span className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-slate-700">
            {userProfile?.profilePictureUrl
              ? <img src={userProfile.profilePictureUrl} alt="" className="h-full w-full object-cover" />
              : <User className="h-8 w-8 text-gray-400" />}
          </span>
          <span className="w-full text-center">
            <span className="block break-words text-sm font-bold text-white">{name}</span>
            <span className="block truncate text-xs text-gray-400">{email}</span>
          </span>
        </button>
        <div className={`absolute inset-0 grid grid-cols-2 divide-x divide-slate-600 motion-safe:transition-[opacity,visibility] motion-safe:duration-75 ${split ? visibleLayer : hiddenLayer}`}
          aria-hidden={!split}>
          <button type="button" className={action} tabIndex={split ? 0 : -1}
            disabled={accountKind !== 'employee' && !canAccessPage('settings')}
            onClick={() => {
              dismiss();
              navigate(accountKind === 'employee' ? '/my-profile' : '/settings');
            }}>
            <Pencil size={22} />Edit Profile
          </button>
          <button type="button" ref={toggle} className={action} tabIndex={split ? 0 : -1} aria-expanded={open}
            onClick={() => setOpen(!open)}>
            <ArrowLeftRight size={22} />Switch Account
          </button>
        </div>
        <div className={`absolute inset-x-2 top-full z-30 origin-top rounded-xl border border-slate-600 bg-slate-800 text-sm text-white shadow-xl transition duration-150 motion-reduce:transition-none ${open ? 'visible translate-y-1 opacity-100' : 'invisible -translate-y-2 opacity-0'}`}>
          <div className="max-h-[max(3rem,calc(100dvh-16rem))] overflow-y-auto p-1">
            {accounts.map((account, index) => (
              <div key={account.id} className="flex items-center">
                <button type="button" aria-current={index === 0} disabled={busy || signingOut}
                  className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-2 text-left hover:bg-slate-700"
                  onClick={() => index === 0 ? dismiss() : changeAccount(account.id)}>
                  <AccountLabel email={account.email}
                    image={(index === 0 ? photo : savedAvatar(account.id)) || account.image} />
                  {index === 0 && <Check size={16} className="shrink-0 text-orange-400" />}
                </button>
                <button type="button" aria-label={`Remove ${account.email} from this browser`}
                  disabled={busy || signingOut} onClick={() => removeAccount(account)}
                  className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-slate-700 hover:text-red-300">
                  <X size={16} />
                </button>
              </div>
            ))}
            {!accounts.length && !error && <div className="flex items-center gap-2 p-2">{betterAuthEnabled ? 'Loading accounts…' : <AccountLabel email={email || name} image={photo} />}</div>}
            {error && <div role="alert" className="p-2 text-red-300">{error}</div>}
            {betterAuthEnabled && <button type="button" disabled={busy || signingOut || !accounts.length}
              onClick={() => changeAccount()} className="w-full rounded-lg p-2 text-left text-orange-300 hover:bg-slate-700">
              + Add account
            </button>}
          </div>
          {open && <SignOutButton popup onSignOut={onSignOut} signingOut={busy || signingOut} />}
        </div>
      </div>
      {children && (
        <div aria-hidden={split}
          className={`grid motion-safe:transition-[grid-template-rows] motion-safe:duration-150 motion-safe:ease-in-out ${split ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'}`}>
          <div className={`min-h-0 flow-root motion-safe:transition-[opacity,visibility] motion-safe:duration-75 ${!split ? visibleLayer : hiddenLayer}`}>
            {children}
          </div>
        </div>
      )}
    </div>
  );
}
