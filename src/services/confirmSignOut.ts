import { betterAuthEnabled } from './authMode';

export function confirmSignOut(allAccounts = false) {
  return window.confirm(allAccounts && betterAuthEnabled
    ? 'Sign out of all accounts in this browser? You’ll need to sign in again for each account.'
    : 'Sign out of this account?');
}
