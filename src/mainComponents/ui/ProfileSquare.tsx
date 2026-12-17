import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftRight, Check, LogOut, User, Pencil } from 'lucide-react';
import { BugReportButton } from '../../components/reports/BugReport';
import { useAuthContext } from '../../contexts/AuthContext';

import { authRequest } from '../../services/authClient';
import { betterAuthEnabled, setCookieSignOutBarrier } from '../../services/authMode';
import { clearAccountBrowserData } from '../../services/security/browserStorage';

interface Props {
  onSignOut: () => void;
  signingOut: boolean;
}

const action = 'flex flex-col items-center justify-center gap-2 pt-5 text-sm font-semibold text-white hover:bg-slate-700 focus-visible:bg-slate-700 focus-visible:outline-orange-400 disabled:opacity-50';

export default function ProfileSquare({ onSignOut, signingOut }: Props) {
  const navigate = useNavigate();
  const { myPermissions, userProfile, currentUser, accountKind, canAccessPage } = useAuthContext();
  const fullName = [userProfile?.firstName, userProfile?.lastName].filter(Boolean).join(' ');
  const name = fullName || myPermissions?.displayName || currentUser?.displayName || '';
  const email = myPermissions?.email || currentUser?.email || '';
  const [accounts, setAccounts] = useState<{ id: string; email: string }[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [hover, setHover] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [open, setOpen] = useState(false);
  const split = hover || revealed || open;

  useEffect(() => {
    if (!open || !betterAuthEnabled) return;
    let cancelled = false;
    setError('');
    setAccounts([]);
    authRequest('/browser-accounts', { action: 'list' }).then(list => {
      if (!cancelled) setAccounts(list);
    }).catch(() => {
      if (!cancelled) setError('Could not load accounts. Reopen to retry.');
    });
    return () => { cancelled = true; };
  }, [open]);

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

  function dismiss() {
    setOpen(false);
    setRevealed(false);
    setHover(false);
  }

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
      <div ref={root}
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
          className={`flex w-full flex-col items-center gap-2 px-4 py-4 ${split ? 'pointer-events-none opacity-0' : ''}`}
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
        {split && (
          <div className="absolute inset-0 grid grid-cols-2 divide-x divide-slate-600">
            <button type="button" className={action}
              disabled={accountKind !== 'employee' && !canAccessPage('settings')}
              onClick={() => {
                dismiss();
                navigate(accountKind === 'employee' ? '/my-profile' : '/settings');
              }}>
              <Pencil size={22} />Edit Profile
            </button>
            <button type="button" ref={toggle} className={action} aria-expanded={open}
              onClick={() => setOpen(!open)}>
              <ArrowLeftRight size={22} />Switch Account
            </button>
          </div>
        )}
        <div className={`absolute inset-x-2 top-full z-30 origin-top rounded-xl border border-slate-600 bg-slate-800 text-sm text-white shadow-xl transition duration-150 motion-reduce:transition-none ${open ? 'visible translate-y-1 opacity-100' : 'invisible -translate-y-2 opacity-0'}`}>
          <div className="max-h-[max(3rem,calc(100dvh-16rem))] overflow-y-auto p-1">
            {accounts.map((account, index) => (
              <button type="button" key={account.id} aria-current={index === 0}
                disabled={busy || signingOut}
                className="flex w-full items-center justify-between gap-2 rounded-lg p-2 text-left hover:bg-slate-700"
                onClick={() => index === 0 ? dismiss() : changeAccount(account.id)}>
                <span className="min-w-0 break-words">{account.email}</span>
                {index === 0 && <Check size={16} className="shrink-0 text-orange-400" />}
              </button>
            ))}
            {!accounts.length && !error && <div className="break-words p-2">{betterAuthEnabled ? 'Loading accounts…' : email || name}</div>}
            {error && <div role="alert" className="p-2 text-red-300">{error}</div>}
            {betterAuthEnabled && <button type="button" disabled={busy || signingOut || !accounts.length}
              onClick={() => changeAccount()} className="w-full rounded-lg p-2 text-left text-orange-300 hover:bg-slate-700">
              + Add account
            </button>}
          </div>
          <button type="button" disabled={busy || signingOut} onClick={onSignOut}
            className="flex w-full items-center gap-2 border-t border-slate-600 p-3 text-red-300 hover:text-red-200">
            <LogOut size={16} />{signingOut ? 'Signing out…' : 'Sign out of all accounts'}
          </button>
        </div>
      </div>
    </div>
  );
}
