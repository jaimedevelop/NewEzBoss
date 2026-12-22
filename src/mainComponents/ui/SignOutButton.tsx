import { confirmSignOut } from '../../services/confirmSignOut';
import { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, LogOut } from 'lucide-react';
import { authRequest } from '../../services/authClient';
import { betterAuthEnabled, setCookieSignOutBarrier } from '../../services/authMode';
import { clearAccountBrowserData } from '../../services/security/browserStorage';

export async function removeBrowserAccount(id?: string) {
  const result = await authRequest('/browser-accounts', { action: 'remove', id });
  if (!result?.success) throw new Error('Account removal failed');
  if (result.activeRemoved) {
    clearAccountBrowserData();
    setCookieSignOutBarrier(result.signedOut);
    window.location.replace(result.signedOut ? '/landing' : '/');
  }
}

interface Props {
  onSignOut: () => void;
  signingOut: boolean;
  popup?: boolean;
}

export default function SignOutButton({ onSignOut, signingOut, popup }: Props) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const options = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const disabled = pending || signingOut;

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!options.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  async function signOutOne() {
    if (!betterAuthEnabled) return onSignOut();
    setPending(true);
    try {
      await removeBrowserAccount();
    } catch {
      setPending(false);
      window.alert('Could not sign out of this account. Please try again.');
    }
  }

  return (
    <div className={`relative flex text-sm font-medium ${popup
      ? 'border-t border-slate-600 text-red-300'
      : 'mt-2 rounded-lg border-2 border-red-600 text-red-400'}`}>
      <button type="button" disabled={disabled} onClick={() => {
        if (confirmSignOut()) void signOutOne();
      }}
        className="flex flex-1 items-center gap-2 rounded-lg p-3 hover:bg-slate-700 disabled:opacity-50">
        <LogOut size={popup ? 16 : 20} />{disabled ? 'Signing out…' : 'Sign Out'}
      </button>
      {betterAuthEnabled && <div ref={options} className="flex"
        onPointerEnter={event => { if (event.pointerType === 'mouse' && !disabled) setOpen(true); }}
        onPointerLeave={event => { if (event.pointerType === 'mouse') setOpen(false); }}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
        onKeyDown={event => {
          if (event.key === 'Escape' && open) {
            event.stopPropagation();
            setOpen(false);
            trigger.current?.focus();
          }
        }}>
        <button type="button" ref={trigger} disabled={disabled} aria-label="More account actions"
          aria-expanded={open} onClick={() => setOpen(true)}
          className="rounded-lg px-3 hover:bg-slate-700">
          <MoreHorizontal size={20} />
        </button>
        {open && <div className="absolute inset-x-0 bottom-full z-40 rounded-lg border border-slate-600 bg-slate-800 p-1 text-red-300 shadow-xl">
          <button type="button" disabled={disabled} className="w-full rounded-md p-2 text-left hover:bg-slate-700"
            onClick={() => {
              setOpen(false);
              if (confirmSignOut(true)) onSignOut();
            }}>Sign out of all accounts</button>
          <button type="button" disabled={disabled} className="w-full rounded-md p-2 text-left hover:bg-slate-700"
            onClick={() => {
              setOpen(false);
              if (window.confirm('Remove the current account from this browser and sign out of it?')) void signOutOne();
            }}>Remove Account</button>
        </div>}
      </div>}
    </div>
  );
}
