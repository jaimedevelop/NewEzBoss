export const continuationKey = 'ezboss.employee.continuation';

export async function invitationReturnTo(saved: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(saved));
  const resume = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  return '/employee-account?resume=' + resume;
}

export async function invitationEmail(next: string, signal: AbortSignal) {
  if (!/^\/employee-account\?resume=[a-f0-9]{64}$/.test(next)) return;
  const continuation = sessionStorage.getItem(continuationKey);
  if (!continuation || await invitationReturnTo(continuation) !== next) return;
  const response = await fetch(import.meta.env.VITE_API_URL + '/employee-account-invitations/continuation/preview', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ continuation }), signal,
  });
  if (!response.ok) return;
  const { email } = await response.json();
  if (typeof email === 'string') return email;
}
